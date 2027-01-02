import { Router } from 'express';
import { z } from 'zod';
import { config, PLANS } from '../config.js';
import { Shop, Product, Order, Conversation, Message, UnknownPost, ORDER_STATUS, SHOP_SECRETS } from '../models.js';
import * as bot from '../services/bot.js';
import { planOf, subscriptionOk } from '../services/billing.js';
import { encrypt } from '../services/util.js';
import { OPEN } from '../services/orders.js';

export const shop = Router();
const id = z.string().regex(/^[a-f\d]{24}$/i, 'Not found');
const text = (max) => z.string().trim().max(max);
const bad = (res, status, error) => res.status(status).json({ error });
const mine = (req, extra = {}) => ({ _id: id.parse(req.params.id), shop: req.shop._id, ...extra });

function view(s) {
  const o = s.toObject();
  return {
    id: o._id, name: o.name, language: o.language, info: o.info || {}, faqs: o.faqs, shippingFee: o.shippingFee, lowStockAt: o.lowStockAt, botOn: o.botOn,
    payment: { mode: o.payment.mode, upiId: o.payment.upiId, razorpayKeyId: o.payment.razorpayKeyId, razorpayReady: Boolean(o.payment.razorpayKeySecret && o.payment.razorpayWebhookSecret) },
    instagram: o.instagram?.userId ? { username: o.instagram.username, error: o.instagram.error } : null,
    whatsapp: o.whatsapp?.phoneNumberId ? { number: o.whatsapp.displayNumber, error: o.whatsapp.error } : null,
    subscription: { ...o.subscription, ok: subscriptionOk(s) },
  };
}
shop.get('/me', async (req, res) => {
  const s = await Shop.findById(req.shop._id).select(SHOP_SECRETS);
  res.json({
    email: req.user.email, role: req.user.role, shop: view(s), plans: PLANS, demo: config.demo,
    setup: { instagramLogin: Boolean(config.meta.igAppId && config.meta.igAppSecret), razorpayWebhook: `${config.publicUrl}/webhooks/razorpay/${s._id}`, billing: Boolean(config.billing.keyId) },
  });
});

// ---------- Settings ----------
shop.patch('/settings', async (req, res) => {
  const d = z.object({
    name: text(80).min(2), language: z.enum(['manglish', 'ml', 'en', 'auto']), botOn: z.boolean(),
    info: z.object({ delivery: text(500), returns: text(500), location: text(500), hours: text(300) }).partial(),
    faqs: z.array(z.object({ q: text(200).min(2), a: text(600).min(1) })).max(50),
    shippingFee: z.number().int().min(0).max(100_000), lowStockAt: z.number().int().min(0).max(100),
  }).partial().parse(req.body);
  await Shop.updateOne({ _id: req.shop._id }, { $set: d });
  res.json({ ok: true });
});
shop.put('/payment', async (req, res) => {
  const d = z.object({
    mode: z.enum(['demo', 'manual_upi', 'razorpay']), upiId: text(100).regex(/^[\w.-]+@[\w.-]+$/, 'UPI ID looks wrong').or(z.literal('')).optional(),
    razorpayKeyId: text(60).optional(), razorpayKeySecret: text(100).optional(), razorpayWebhookSecret: text(100).optional(),
  }).parse(req.body);
  const s = await Shop.findById(req.shop._id).select(SHOP_SECRETS);
  if (d.mode === 'demo' && !config.demo) return bad(res, 400, 'Demo payments are only for testing');
  if (d.upiId !== undefined) s.payment.upiId = d.upiId;
  if (d.razorpayKeyId) s.payment.razorpayKeyId = d.razorpayKeyId;
  if (d.razorpayKeySecret) s.payment.razorpayKeySecret = encrypt(d.razorpayKeySecret);
  if (d.razorpayWebhookSecret) s.payment.razorpayWebhookSecret = encrypt(d.razorpayWebhookSecret);
  if (d.mode === 'manual_upi' && !s.payment.upiId) return bad(res, 400, 'Enter your UPI ID');
  if (d.mode === 'razorpay' && !(s.payment.razorpayKeyId && s.payment.razorpayKeySecret && s.payment.razorpayWebhookSecret)) return bad(res, 400, 'Enter all three Razorpay values');
  if (d.mode !== s.payment.mode && (await Order.exists({ shop: s._id, status: 'awaiting_payment' }))) return bad(res, 409, 'Some customers are paying right now. Try again in 20 minutes.');
  s.payment.mode = d.mode;
  await s.save();
  res.json({ ok: true });
});

// ---------- Products and stock ----------
const productBody = z.object({
  name: text(100).min(2, 'Enter a product name'), price: z.number().int().min(100, 'Enter a price of at least ₹1').max(100_000_000), description: text(1000).optional(),
  imageUrl: z.union([z.url({ protocol: /^https?$/ }), z.literal('')]).optional(), keywords: z.array(text(40).min(1)).max(20).default([]),
  optionName: text(20).min(1).default('Size'), igMediaIds: z.array(text(100).min(1)).max(50).default([]),
  variants: z.array(z.object({ id: id.optional(), label: text(20).min(1, 'Every size needs a name'), available: z.number().int().min(0).max(100_000).optional() })).min(1, 'Add at least one size').max(60)
    .refine((v) => new Set(v.map((x) => x.label.toLowerCase())).size === v.length, 'Two sizes have the same name'),
});
shop.get('/products', async (req, res) => res.json(await Product.find({ shop: req.shop._id, active: true }).sort('-createdAt')));
shop.post('/products', async (req, res) => {
  const d = productBody.parse(req.body);
  const max = planOf(req.shop).maxProducts;
  if ((await Product.countDocuments({ shop: req.shop._id, active: true })) >= max) return bad(res, 403, `Your plan allows ${max} products`);
  const p = await Product.create({ ...d, shop: req.shop._id, variants: d.variants.map((v) => ({ label: v.label, available: v.available || 0 })) });
  await UnknownPost.updateMany({ shop: req.shop._id, mediaId: { $in: d.igMediaIds } }, { resolved: true });
  res.status(201).json(p);
});
// Stock numbers of existing sizes are ignored here: they change only through /stock, so a slow edit cannot undo a sale.
shop.put('/products/:id', async (req, res) => {
  const d = productBody.parse(req.body);
  const p = await Product.findOne(mine(req, { active: true }));
  if (!p) return bad(res, 404, 'Product not found');
  const keep = new Set(d.variants.map((v) => v.id).filter(Boolean));
  const gone = p.variants.filter((v) => !keep.has(String(v._id)));
  if (gone.some((v) => v.reserved > 0)) return bad(res, 409, 'A size you removed is held for a customer right now');
  const { variants, ...rest } = d;
  await Product.updateOne({ _id: p._id }, { $set: rest });
  for (const v of variants.filter((x) => x.id)) await Product.updateOne({ _id: p._id, 'variants._id': v.id }, { $set: { 'variants.$.label': v.label } });
  if (gone.length) await Product.updateOne({ _id: p._id }, { $pull: { variants: { _id: { $in: gone.map((v) => v._id) }, reserved: 0 } } });
  const added = variants.filter((x) => !x.id).map((v) => ({ label: v.label, available: v.available || 0 }));
  if (added.length) await Product.updateOne({ _id: p._id }, { $push: { variants: { $each: added } } });
  await UnknownPost.updateMany({ shop: req.shop._id, mediaId: { $in: d.igMediaIds } }, { resolved: true });
  res.json(await Product.findById(p._id));
});
shop.post('/products/:id/stock', async (req, res) => {
  const { variantId, change } = z.object({ variantId: id, change: z.number().int().min(-100_000).max(100_000) }).parse(req.body);
  const p = await Product.findOneAndUpdate(mine(req, { variants: { $elemMatch: { _id: variantId, available: { $gte: -change } } } }), { $inc: { 'variants.$.available': change } }, { returnDocument: 'after' });
  if (!p) return bad(res, 409, 'Stock just changed, probably because of a new order. Check the new number.');
  const told = change > 0 ? await bot.notifyWaiting(req.shop._id, p._id) : 0;
  res.json({ product: await Product.findById(p._id), told });
});
shop.delete('/products/:id', async (req, res) => {
  const r = await Product.updateOne(mine(req), { active: false, igMediaIds: [] });
  r.matchedCount ? res.json({ ok: true }) : bad(res, 404, 'Product not found');
});
shop.get('/unknown-posts', async (req, res) => res.json(await UnknownPost.find({ shop: req.shop._id, resolved: false }).sort('-count').limit(30)));
shop.post('/unknown-posts/:id/link', async (req, res) => {
  const { productId } = z.object({ productId: id.nullable() }).parse(req.body);
  const post = await UnknownPost.findOne(mine(req));
  if (!post) return bad(res, 404, 'Post not found');
  if (productId) {
    const r = await Product.updateOne({ _id: productId, shop: req.shop._id, active: true }, { $addToSet: { igMediaIds: post.mediaId } });
    if (!r.matchedCount) return bad(res, 404, 'Product not found');
  }
  post.resolved = true;
  await post.save();
  res.json({ ok: true });
});

// ---------- Orders ----------
shop.get('/orders', async (req, res) => {
  const q = z.object({ status: z.enum([...ORDER_STATUS, 'open']).optional(), page: z.coerce.number().int().min(1).max(10_000).default(1) }).parse(req.query);
  const find = { shop: req.shop._id, ...(q.status && { status: q.status === 'open' ? { $in: OPEN } : q.status }) };
  const [list, total] = await Promise.all([Order.find(find).sort('-createdAt').skip((q.page - 1) * 30).limit(30), Order.countDocuments(find)]);
  res.json({ list, total, pages: Math.max(1, Math.ceil(total / 30)) });
});

shop.post('/orders/:id/confirm-payment', async (req, res) => {
  const o = await Order.findOne(mine(req, { status: 'payment_review' }));
  if (!o) return bad(res, 409, 'This order is no longer waiting for a payment check');
  const result = await bot.paymentArrived(o, { paymentId: `manual_${o._id}`, amount: o.total, provider: o.payment.provider });
  res.json({ result });
});
shop.post('/orders/:id/reject-payment', async (req, res) => {
  const o = await Order.findOne(mine(req, { status: 'payment_review' }));
  if (!o) return bad(res, 409, 'This order is no longer waiting for a payment check');
  await bot.paymentRejected(o);
  res.json({ ok: true });
});
const NEXT = { packed: ['paid'], shipped: ['paid', 'packed'], delivered: ['shipped'] };
shop.post('/orders/:id/move', async (req, res) => {
  const { status, tracking } = z.object({ status: z.enum(['packed', 'shipped', 'delivered']), tracking: text(200).optional() }).parse(req.body);
  const o = await Order.findOneAndUpdate(mine(req, { status: { $in: NEXT[status] } }), { status, ...(tracking && { tracking }) }, { returnDocument: 'after' });
  if (!o) return bad(res, 409, 'This order cannot move to that step');
  res.json((await bot.orderMoved(o)) || { sent: false });
});
shop.post('/orders/:id/cancel', async (req, res) => {
  const o = await Order.findOne(mine(req));
  if (!o) return bad(res, 404, 'Order not found');
  const r = await bot.cancelByOwner(o);
  if (r === 'paid') return bad(res, 409, 'The customer had just paid, so the order is now confirmed instead');
  if (r === 'too_late') return bad(res, 409, 'This order can no longer be cancelled');
  res.json(r || { sent: false });
});

// ---------- Try the bot ----------
shop.post('/sim', async (req, res) => {
  const d = z.object({ text: text(1000).default(''), payload: text(200).optional(), postId: text(100).optional() }).parse(req.body);
  const customerId = `sim_${req.user._id}`;
  await bot.handleIncoming({ shopId: req.shop._id, channel: 'sim', customerId, customerName: 'Test customer', text: d.text, payload: d.payload, post: d.postId && { mediaId: d.postId } });
  res.json({ ok: true });
});
shop.get('/sim', async (req, res) => {
  const conv = await Conversation.findOne({ shop: req.shop._id, channel: 'sim', customerId: `sim_${req.user._id}` });
  res.json({ chat: conv, messages: conv ? (await Message.find({ conversation: conv._id }).sort('-_id').limit(100)).reverse() : [] });
});
shop.delete('/sim', async (req, res) => {
  const conv = await Conversation.findOne({ shop: req.shop._id, channel: 'sim', customerId: `sim_${req.user._id}` });
  if (conv) await bot.clearTest(conv);
  res.json({ ok: true });
});
