import { Shop, Conversation, Message, Product, Event, UnknownPost } from '../models.js';
import { words, detectLanguage, rupees } from './replies.js';
import { ruleIntent, findProducts, findSimilar, findVariant, tokens } from './rules.js';
import { send, optionLimit, sentParts } from './messenger.js';
import { subscriptionOk } from './billing.js';
import { withLock } from './util.js';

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

// ---------- buttons ----------

async function onTap(c, payload) {
  const { w, shop } = c;
  const [kind, a, b] = payload.split(':');
  const isId = (x) => /^[a-f\d]{24}$/i.test(x || '');
  if (kind === 'HUMAN') return handOver(c);
  if (kind === 'LIST') return showCatalog(c, Number(a) || 0);
  const product = ['P', 'V', 'M'].includes(kind) && isId(a) && (await Product.findOne({ _id: a, shop: shop._id, active: true }));
  if (!product) return c.say(w.notUnderstood());
  if (kind === 'M') {
    const v = variantOptions(c, product, product.variants.filter((x) => x.available > 0), Number(b) || 0);
    return c.say(`${w.otherOptions({ option: product.optionName })}\n${v.line}`, v.options);
  }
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
  const products = await Product.find({ shop: shop._id, active: true }).limit(200);
  const current = conv.product && (await Product.findOne({ _id: conv.product, shop: shop._id, active: true }));
  if (current && conv.step === 'choose') {
    const v = findVariant(text, current, true);
    if (v.some || v.missing) return showProduct(c, current, v.missing ? `size ${v.missing}` : text);
  }

  const intent = ruleIntent(text);
  if (intent) { const done = await onIntent(c, intent, { text }); if (done !== false) return; }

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

const helpButtons = (c) => [opt(c.w.btn.catalog, 'LIST'), opt(c.w.btn.human, 'HUMAN')];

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

async function onIntent(c, intent, { text }) {
  const { shop, conv, w } = c;
  if (intent !== 'thanks') conv.misses = 0;
  if (intent === 'human') return handOver(c);
  if (intent === 'greeting') { conv.greeted = true; return c.say(w.greet({ shop: shop.name }), [opt(w.btn.catalog, 'LIST')]); }
  if (intent === 'thanks') return c.say(w.thanks());
  // delivery, returns, location, hours: answered with the shop's own words
  if (shop.info?.[intent]) return c.say(`${w.info[intent]}: ${shop.info[intent]}`);
  if (['delivery', 'returns', 'location', 'hours'].includes(intent)) {
    if (intent === 'hours') return false; // "open" is a common word, so let other rules or AI try
    await c.log('not_understood', { text: text.slice(0, 300) });
    c.flag('Customer asked something that is not filled in under Settings');
    return c.say(w.human());
  }
  return false;
}
