import mongoose from 'mongoose';

process.env.DEMO_MODE = 'true';
process.env.JWT_SECRET = 'test-secret';
process.env.ENCRYPTION_KEY = 'test-key';
process.env.MONGO_URL = process.env.TEST_MONGO_URL || 'mongodb://127.0.0.1:27017/kadabot_test';

export const M = await import('../src/models.js');
export const bot = await import('../src/services/bot.js');
export const { days, minutes } = await import('../src/services/util.js');

export async function start() {
  await mongoose.connect(process.env.MONGO_URL, { serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}
export const stop = async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); };

/** The app on a free port. call() sends JSON and returns the status and the answer. */
export async function serve() {
  const { app } = await import('../src/app.js');
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, cookie = '') => {
    const res = await fetch(base + path, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie') };
  };
  /** Makes a new shop and returns call() for its owner. */
  const owner = async (name) => {
    const r = await call('POST', '/api/auth/signup', { email: `${name}@example.com`, password: 'password-1', shopName: name });
    if (r.status !== 201) throw new Error(r.data.error);
    return (method, path, body) => call(method, path, body, r.cookie.split(';')[0]);
  };
  return { base, call, owner, close: () => server.close() };
}

/** A shop that answers in Manglish, with a shoe (two of size 7, one of size 8, none of size 9) and a T-shirt. */
export async function makeShop(extra = {}) {
  const shop = await M.Shop.create({ name: 'Test Shop', language: 'manglish', payment: { mode: 'demo' }, shippingFee: 6000, info: { delivery: '3-5 divasam' }, subscription: { plan: 'growth', status: 'active', periodEnd: days(30) }, ...extra });
  const shoe = await M.Product.create({ shop: shop._id, name: 'Runner White', price: 149900, keywords: ['shoe'], igMediaIds: ['post1'], variants: [{ label: '7', available: 2 }, { label: '8', available: 1 }, { label: '9', available: 0 }] });
  const tee = await M.Product.create({ shop: shop._id, name: 'Big Tee', price: 59900, variants: [{ label: 'M / Black', available: 1 }, { label: 'M / White', available: 1 }, { label: 'L / Black', available: 1 }] });
  const conv = await M.Conversation.create({ shop: shop._id, channel: 'sim', customerId: 'somebody' });
  return { shop, shoe, tee, conv, size: (label) => shoe.variants.find((v) => v.label === label) };
}
/** [for sale, held] */
export const stock = async (p, label) => { const v = (await M.Product.findById(p._id)).variants.find((x) => x.label === label); return [v.available, v.reserved]; };

let n = 0;
/** A pretend customer. */
export function customer(shop, channel = 'sim', customerId = `c${++n}`) {
  const conv = () => M.Conversation.findOne({ shop: shop._id, channel, customerId });
  const last = async () => M.Message.findOne({ conversation: (await conv())._id }).sort('-_id');
  const say = async (msg) => { await bot.handleIncoming({ shopId: shop._id, channel, customerId, text: '', ...msg }); return last(); };
  return {
    conv, last,
    text: (text) => say({ text }), post: (mediaId, title) => say({ post: { mediaId, title } }), media: (media) => say({ media }),
    async tap(title) {
      const m = await last();
      const o = m.options.find((x) => x.title === title);
      if (!o) throw new Error(`No button "${title}". Buttons: ${m.options.map((x) => x.title)}\n${m.text}`);
      return say({ text: title, payload: o.payload });
    },
    order: async () => M.Order.findOne({ conversation: (await conv())._id }).sort('-_id'),
  };
}
export const ADDRESS = 'Anu Test\nTest House, Test Road, Kozhikode\n673001\n9000000001';
