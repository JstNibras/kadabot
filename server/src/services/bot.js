import { Shop, Conversation, Message, Product, Order, Event, UnknownPost } from '../models.js';
import { HOLD } from '../config.js';
import { words, detectLanguage, addressLines, rupees } from './replies.js';
import { ruleIntent, findProducts, findSimilar, findVariant, parseContact, tokens } from './rules.js';
import { send, optionLimit, sentParts } from './messenger.js';
import * as orders from './orders.js';
import * as payments from './payments.js';
import { subscriptionOk } from './billing.js';
import { withLock, minutes } from './util.js';

const opt = (title, payload) => ({ title, payload });

/** Everything a reply needs. Always built while holding the conversation lock. */
function context(shop, conv) {
  const w = words(conv.lang || (shop.language === 'auto' ? 'manglish' : shop.language));
  return {
    shop, conv, w,
    async say(text, options = [], extra = {}) {
      if (!conv.greeted) { text += `\n\n${w.intro({ shop: shop.name })}`; conv.greeted = true; }
      return send(conv, { text, options, listLabel: w.list, ...extra });
    },
    flag(reason) { conv.needsHuman = true; conv.needsReason = reason; },
    log: (type, data) => Event.create({ shop: shop._id, conversation: conv._id, type, ...data }),
  };
}

export async function handleIncoming(msg) {
  const { shopId, channel, customerId } = msg;
  const shop = await Shop.findById(shopId);
  if (!shop) return;
  const found = await Conversation.findOneAndUpdate(
    { shop: shopId, channel, customerId },
    { $setOnInsert: { shop: shopId, channel, customerId } },
    { upsert: true, returnDocument: 'after' },
  );
  return withLock(`conv:${found._id}`, async () => {
    const conv = await Conversation.findById(found._id);

    if (msg.echo) {
      // Echo = something sent from the shop's account. If the bot did not send it, the owner did: the bot steps back.
      if (sentParts.delete(msg.externalId) || (await Message.exists({ shop: shopId, externalId: msg.externalId }))) return;
      await Message.create({ shop: shopId, conversation: conv._id, from: 'human', text: msg.text, externalId: msg.externalId });
      Object.assign(conv, { mode: 'human', needsHuman: false, needsReason: '', lastMessageAt: new Date(), lastText: msg.text });
      return conv.save();
    }

    const shown = msg.text || (msg.post ? '[shared a post]' : msg.media ? `[${msg.media}]` : '');
    try {
      await Message.create({ shop: shopId, conversation: conv._id, from: 'customer', text: shown, externalId: msg.externalId, link: msg.post?.url });
    } catch (e) {
      if (e.code === 11000) return; // Meta delivers the same message again when it is unsure
      throw e;
    }
    conv.lastInboundAt = conv.lastMessageAt = new Date();
    conv.lastText = shown.slice(0, 120);
    if (msg.customerName) conv.customerName = msg.customerName;
    conv.lang = detectLanguage(shop.language, msg.payload ? '' : msg.text, conv.lang);
    await conv.save();

    const c = context(shop, conv);
    if (!shop.botOn || conv.mode === 'human' || !subscriptionOk(shop)) {
      c.flag('New message');
      return conv.save();
    }
    try {
      await reply(c, msg);
    } catch (e) {
      console.error('[bot]', e);
      c.flag('The bot had an error. Please answer this customer.');
    }
    await conv.save();
  });
}

async function reply(c, msg) {
  if (msg.payload) return onTap(c, msg.payload);
  if (msg.post) return onPost(c, msg.post, msg.text);
  if (msg.media && !msg.text) return onMedia(c);
  return onText(c, msg.text);
}

const activeOrder = (conv) => conv.order && Order.findOne({ _id: conv.order, shop: conv.shop, status: { $in: orders.OPEN } });
const orderData = (o) => ({ no: o.number, name: o.productName, label: o.variantLabel, total: rupees(o.total), address: addressLines(o.contact) });

// ---------- finding the product ----------

async function onPost(c, post, text) {
  const { shop, conv, w } = c;
  let product = post.mediaId && (await Product.findOne({ shop: shop._id, active: true, igMediaIds: post.mediaId }));
  if (!product && post.title) {
    const all = await Product.find({ shop: shop._id, active: true });
    // Only trust the caption when it contains one product's complete name.
    const byName = all.filter((p) => post.title.toLowerCase().includes(p.name.toLowerCase()));
    if (byName.length === 1) product = byName[0];
  }
  if (product) return showProduct(c, product, text);
  const mediaId = post.mediaId || post.url || 'unknown';
  await UnknownPost.updateOne({ shop: shop._id, mediaId }, { $set: { title: post.title, url: post.url }, $inc: { count: 1 }, $setOnInsert: { resolved: false } }, { upsert: true });
  c.flag('Customer shared a post that is not linked to a product');
  conv.step = 'idle';
  return c.say(w.unknownPost());
}

function variantOptions(c, product, list, offset = 0) {
  const max = optionLimit(c.conv.channel);
  const rest = list.slice(offset);
  const cut = rest.length > max ? rest.slice(0, max - 1) : rest;
  const options = cut.map((v) => opt(v.label, `V:${product._id}:${v._id}`));
  if (cut.length < rest.length) options.push(opt(c.w.btn.more, `M:${product._id}:${offset + cut.length}`));
  return { options, line: cut.map((v) => v.label).join('  ·  ') }; // also in text: Instagram on a computer hides buttons
}

async function showProduct(c, product, text = '', { priceAsked = false } = {}) {
  const { conv, w } = c;
  conv.product = product._id;
  conv.step = 'choose';
  await c.log('asked_product', { product: product._id });
  const inStock = product.variants.filter((v) => v.available > 0);
  const d = { name: product.name, price: rupees(product.price), option: product.optionName };

  const said = text ? findVariant(text, product) : {};
  if (said.exact) return chooseVariant(c, product, said.exact);
  if (!inStock.length) {
    await c.log('sold_out', { product: product._id, label: 'all' });
    return c.say(w.allSold(d), [opt(w.btn.human, 'HUMAN')]);
  }
  if (said.missing) {
    await c.log('sold_out', { product: product._id, label: said.missing });
    const v = variantOptions(c, product, inStock);
    return c.say(`${w.noSuchVariant({ label: said.missing })}\n${v.line}`, v.options);
  }
  if (product.variants.length === 1) return c.say(w.single(d), [opt(w.btn.order, `V:${product._id}:${inStock[0]._id}`)]);
  const some = said.some?.filter((v) => v.available > 0);
  const v = variantOptions(c, product, some?.length ? some : inStock);
  return c.say(`${priceAsked ? w.price(d) : w.available(d)}\n${v.line}`, v.options);
}

// ---------- choosing a size, address, payment ----------

async function chooseVariant(c, product, variant) {
  const { shop, conv, w } = c;
  conv.product = product._id;
  await c.log('chose_variant', { product: product._id, label: variant.label });
  const d = { name: product.name, label: variant.label, option: product.optionName };

  // Tapping the same size twice must not make two orders.
  const open = await activeOrder(conv);
  if (open && String(open.variantId) === String(variant._id)) return continueOrder(c, open);
  // An order being checked by the shop stays as it is. Any other open order is replaced.
  if (open && open.status !== 'payment_review' && !(await stopOrder(c, open, 'cancelled'))) return; // it turned out to be paid
  const order = await orders.createDraft(shop, conv, product, variant);
  if (!order) {
    await c.log('sold_out', { product: product._id, label: variant.label });
    const fresh = await Product.findById(product._id);
    const left = fresh.variants.filter((v) => v.available > 0);
    const max = optionLimit(conv.channel) - 1;
    conv.step = 'choose';
    conv.order = undefined;
    const notify = opt(w.btn.notify, `N:${product._id}:${variant._id}`);
    if (!left.length) return c.say(w.variantSold(d), [notify]);
    return c.say(`${w.variantSold(d)}\n${w.otherOptions(d)}\n${left.slice(0, max).map((v) => v.label).join('  ·  ')}`, [...left.slice(0, max).map((v) => opt(v.label, `V:${product._id}:${v._id}`)), notify]);
  }
  conv.order = order._id;
  conv.step = 'address';
  return askAddress(c, order);
}

function askAddress(c, order) {
  const { conv, w, shop } = c;
  const held = w.held({ ...orderData(order), min: HOLD.draftMin, ship: shop.shippingFee ? rupees(shop.shippingFee) : '' });
  const saved = conv.contact;
  if (saved?.name && saved.address && saved.pincode && saved.phone) {
    return c.say(`${held.split('\n\n')[0]}\n\n${w.useSaved({ address: addressLines(saved) })}`, [opt(w.btn.yes, 'ADDR:ok'), opt(w.btn.change, 'ADDR:new'), opt(w.btn.cancel, 'CANCEL')]);
  }
  return c.say(held);
}

function continueOrder(c, order) {
  if (order.status === 'draft') return askAddress(c, order);
  if (order.status === 'payment_review') return c.say(c.w.review(orderData(order)));
  return showPayment(c, order);
}

async function onAddress(c, order, text) {
  const { conv, w } = c;
  const { contact, missing } = parseContact(text, conv.contact?.toObject?.() || conv.contact);
  conv.contact = contact;
  if (missing.length) return c.say(w.needAddress({ missing: missing.map((m) => w.fields[m]).join(', ') }));
  order.contact = contact;
  return startPayment(c, order);
}

async function startPayment(c, order) {
  const { shop, conv } = c;
  // The hold may have run out while the customer was typing. Move it only if the order is still open.
  const mode = shop.payment.mode;
  let link = {};
  try {
    if (mode !== 'manual_upi') link = await payments.createLink(shop, order);
    else if (!shop.payment.upiId) throw new Error('UPI ID is not set');
  } catch (e) {
    console.error('[payment link]', e.message);
    c.flag(`Order #${order.number}: could not create the payment (${e.message})`);
    await Order.updateOne({ _id: order._id }, { contact: order.contact, holdUntil: minutes(60) });
    return c.say(c.w.human());
  }
  const updated = await Order.findOneAndUpdate({ _id: order._id, status: { $in: ['draft', 'awaiting_payment'] } }, {
    status: 'awaiting_payment', contact: order.contact, holdUntil: minutes(HOLD.payMin), remindedAt: null,
    'payment.provider': mode, 'payment.linkId': link.linkId, 'payment.url': link.url, 'payment.attempts': link.attempt || 1,
  }, { returnDocument: 'after' });
  if (!updated) return c.say(c.w.expired(orderData(order)), [opt(c.w.btn.order, 'RETRY')]);
  conv.step = 'pay';
  return showPayment(c, updated);
}

function showPayment(c, order) {
  const { w, shop } = c;
  const d = orderData(order);
  if (order.payment.provider === 'manual_upi') return c.say(w.payUpi({ ...d, upi: shop.payment.upiId }), [opt(w.btn.paid, 'PAID'), opt(w.btn.cancel, 'CANCEL')]);
  const min = Math.max(1, Math.round((order.holdUntil - Date.now()) / 60_000) - (HOLD.payMin - HOLD.linkMin));
  return c.say(w.pay({ ...d, min, url: order.payment.url }), [opt(w.btn.failed, 'FAILED'), opt(w.btn.cancel, 'CANCEL')], { link: order.payment.url });
}

/** Looks for a payment, stops the link, returns stock. false = it was paid after all (already confirmed). */
async function stopOrder(c, order, status) {
  const paid = await payments.findPayment(c.shop, order);
  if (paid) { await confirmPayment(c, order._id, { ...paid, provider: order.payment.provider }); return false; }
  await payments.cancelLink(c.shop, order);
  await orders.close(order._id, status);
  return true;
}

async function confirmPayment(c, orderId, info) {
  const { result, order } = await orders.markPaid(orderId, info);
  const { conv, w } = c;
  if (['paid', 'no_stock'].includes(result)) {
    if (String(conv.order) === String(orderId)) conv.step = 'idle';
    if (conv.needsHuman && conv.needsReason?.startsWith(`Order #${order.number}:`)) Object.assign(conv, { needsHuman: false, needsReason: '' });
    if (result === 'no_stock') c.flag(`Order #${order.number}: paid late and stock is gone. Return the money or offer another item.`);
    await c.say(result === 'paid' ? w.paid(orderData(order)) : w.lateNoStock(orderData(order)));
  } else if (result === 'wrong_amount') c.flag(`Order #${order.number}: received a different amount than the total. Check the payment.`);
  else if (result === 'paid_twice') c.flag(`Order #${order.number}: paid twice (${info.paymentId}). Return one payment.`);
  return result;
}

// ---------- buttons ----------

async function onTap(c, payload) {
  const { conv, w, shop } = c;
  const [kind, a, b] = payload.split(':');
  const isId = (x) => /^[a-f\d]{24}$/i.test(x || '');
  if (kind === 'HUMAN') return handOver(c);
  if (kind === 'LIST') return showCatalog(c, Number(a) || 0);
  if (kind === 'ADDR') {
    const order = await activeOrder(conv);
    if (!order) return c.say(w.noOrder());
    if (order.status !== 'draft') return continueOrder(c, order);
    if (a === 'ok' && conv.contact?.address) { order.contact = conv.contact; return startPayment(c, order); }
    conv.contact = undefined;
    return askAddress(c, order);
  }
  const product = ['P', 'V', 'M'].includes(kind) && isId(a) && (await Product.findOne({ _id: a, shop: shop._id, active: true }));
  if (!product) return c.say(w.notUnderstood());
  if (kind === 'M') {
    const v = variantOptions(c, product, product.variants.filter((x) => x.available > 0), Number(b) || 0);
    return c.say(`${w.otherOptions({ option: product.optionName })}\n${v.line}`, v.options);
  }
  const variant = kind === 'V' && isId(b) && product.variants.id(b);
  if (variant) return chooseVariant(c, product, variant);
  return showProduct(c, product);
}

function handOver(c) {
  c.conv.mode = 'human';
  c.flag('Customer wants to talk to a person');
  return c.say(c.w.human());
}

// ---------- free text ----------

async function onMedia(c) {
  c.flag('Customer sent a photo, video or voice message');
  return c.say(c.w.human());
}

async function onText(c, text) {
  const { shop, conv, w } = c;
  const order = await activeOrder(conv);
  const parsed = conv.step === 'address' && order ? parseContact(text) : null;
  if (parsed?.found) return onAddress(c, order, text);

  const products = await Product.find({ shop: shop._id, active: true }).limit(200);
  const current = conv.product && (await Product.findOne({ _id: conv.product, shop: shop._id, active: true }));
  if (current && conv.step === 'choose') {
    const v = findVariant(text, current, true);
    if (v.exact || v.some || v.missing) return v.exact ? chooseVariant(c, current, v.exact) : showProduct(c, current, v.missing ? `size ${v.missing}` : text);
  }

  const intent = ruleIntent(text);
  if (intent) { const done = await onIntent(c, intent, { text, order }); if (done !== false) return; }
  // A clear question is never taken for a part of the address.
  if (parsed && !QUESTION.test(text) && text.trim().length > 2) return onAddress(c, order, text);

  const hits = findProducts(text, products);
  const asksPrice = /\b(price|rate|vila|ethra|etra|how much)\b|വില|എത്ര/i.test(text);
  if (hits.length === 1) return showProduct(c, hits[0], text, { priceAsked: asksPrice });
  if (hits.length > 1) return pick(c, hits);
  if (current && (asksPrice || /\b(available|stock|undo|undallo|venam|size)\b|ഉണ്ടോ|വേണം/i.test(text))) return showProduct(c, current, text, { priceAsked: asksPrice });
  // "Rate?" or "size 8 undo?" without saying of what: show what there is to choose from.
  if (!current && tokens(text).length <= 4 && (asksPrice || /\b(size|stock|available)\b|സൈസ്|സ്റ്റോക്ക്/i.test(text))) return showCatalog(c);
  const similar = findSimilar(text, products);
  if (similar.length) return pick(c, similar, w.didYouMean());

  await c.log('not_understood', { text: text.slice(0, 300) });
  conv.misses += 1;
  if (conv.misses >= 2) {
    conv.misses = 0;
    c.flag('The bot could not answer this question');
    return c.say(w.human());
  }
  return c.say(w.notUnderstood(), helpButtons(c));
}

function pick(c, products, title = c.w.pickProduct()) {
  const max = optionLimit(c.conv.channel);
  const list = products.slice(0, max);
  return c.say(`${title}\n${list.map((p) => `• ${p.name} – ${rupees(p.price)}`).join('\n')}`, list.map((p) => opt(p.name, `P:${p._id}`)));
}

const QUESTION = /\?|\b(undo|undoo|aano|ano|pattumo|kittumo|cheyyumo|ethra|entha|enthu|engane|eppo|what|how|when|can|is|do)\b|ഉണ്ടോ|ആണോ|പറ്റുമോ|കിട്ടുമോ|എത്ര|എന്ത|എങ്ങനെ|എപ്പോ/i;
const helpButtons = (c) => [opt(c.w.btn.catalog, 'LIST'), opt(c.w.btn.human, 'HUMAN')];

/** Answers a side question without losing the order that is in progress. */
function answer(c, text, order, options = []) {
  const { w } = c;
  if (order?.status === 'draft') return c.say(`${text}\n\n${w.pendingAddress({ no: order.number })}`, options);
  if (order?.status === 'awaiting_payment') return c.say(`${text}\n\n${w.pendingPay({ no: order.number })}`, [opt(w.btn.failed, 'FAILED'), ...options]);
  return c.say(text, options);
}

async function showCatalog(c, offset = 0) {
  const { shop, conv, w } = c;
  const list = await Product.find({ shop: shop._id, active: true, 'variants.available': { $gt: 0 } }).sort('-createdAt _id').limit(200);
  if (!list.length) return c.say(w.emptyCatalog());
  const max = optionLimit(conv.channel);
  const rest = list.slice(offset);
  const cut = rest.length > max ? rest.slice(0, max - 1) : rest;
  const options = cut.map((p) => opt(p.name, `P:${p._id}`));
  if (cut.length < rest.length) options.push(opt(w.btn.more, `LIST:${offset + cut.length}`));
  return c.say(`${w.catalog()}\n${cut.map((p) => `• ${p.name} – ${rupees(p.price)}`).join('\n')}`, options);
}

async function onIntent(c, intent, { text, order }) {
  const { shop, conv, w } = c;
  if (intent !== 'thanks') conv.misses = 0;
  if (intent === 'human') return handOver(c);
  if (intent === 'greeting') { conv.greeted = true; return c.say(w.greet({ shop: shop.name }), [opt(w.btn.catalog, 'LIST')]); }
  if (intent === 'thanks') return order ? continueOrder(c, order) : c.say(w.thanks());
  // delivery, returns, location, hours: answered with the shop's own words
  if (shop.info?.[intent]) return answer(c, `${w.info[intent]}: ${shop.info[intent]}`, order);
  if (['delivery', 'returns', 'location', 'hours'].includes(intent)) {
    if (intent === 'hours') return false; // "open" is a common word, so let other rules or AI try
    await c.log('not_understood', { text: text.slice(0, 300) });
    c.flag('Customer asked something that is not filled in under Settings');
    return c.say(w.human());
  }
  return false;
}

// ---------- called from outside the chat (webhooks, admin page, timers) ----------

async function withConversation(id, fn) {
  return withLock(`conv:${id}`, async () => {
    const conv = await Conversation.findById(id);
    if (!conv) return;
    const shop = await Shop.findById(conv.shop);
    const out = await fn(context(shop, conv));
    await conv.save();
    return out;
  });
}

export const paymentArrived = (order, info) => withConversation(order.conversation, (c) => confirmPayment(c, order._id, info));
