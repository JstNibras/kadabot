import { Router } from 'express';
import { config, PLANS } from '../config.js';
import { Shop, SHOP_SECRETS } from '../models.js';
import { subscriptionOk } from '../services/billing.js';

export const shop = Router();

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
