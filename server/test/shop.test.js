import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { M, start, stop, serve } from './setup.js';

let web;
before(async () => { await start(); web = await serve(); });
after(async () => { web.close(); await stop(); });
const shoe = { name: 'Blue shoe', price: 50000, variants: [{ label: '8', available: 3 }] };

test('add, change and remove a product', async () => {
  const a = await web.owner('adds');
  const p = (await a('POST', '/api/products', shoe)).data;
  assert.equal((await a('POST', '/api/products', { ...shoe, variants: [{ label: 'M' }, { label: 'm' }] })).status, 400); // same size twice
  const old = p.variants[0]._id;
  // A stock number sent with an edit is ignored, so a slow edit cannot undo a sale.
  const changed = (await a('PUT', `/api/products/${p._id}`, { ...shoe, name: 'Sky shoe', variants: [{ id: old, label: '8 UK', available: 99 }, { label: '9', available: 2 }] })).data;
  assert.deepEqual([changed.name, ...changed.variants.map((v) => `${v.label}: ${v.available}`)], ['Sky shoe', '8 UK: 3', '9: 2']);
  await M.Product.updateOne({ _id: p._id, 'variants._id': old }, { 'variants.$.reserved': 1 });
  assert.equal((await a('PUT', `/api/products/${p._id}`, { ...shoe, variants: [{ label: '9' }] })).status, 409); // held for a customer
  assert.equal((await a('DELETE', `/api/products/${p._id}`)).status, 200);
  assert.equal((await a('GET', '/api/products')).data.length, 0);
});

test('one shop cannot see or change the products of another', async () => {
  const a = await web.owner('shopa'), b = await web.owner('shopb');
  const p = (await a('POST', '/api/products', shoe)).data;
  assert.equal((await b('GET', '/api/products')).data.length, 0);
  assert.equal((await b('PUT', `/api/products/${p._id}`, { ...shoe, name: 'Hacked' })).status, 404);
  assert.equal((await b('DELETE', `/api/products/${p._id}`)).status, 404);
  assert.equal((await a('GET', '/api/products')).data[0].name, 'Blue shoe');
});

test('a post the bot did not know can be linked to a product once', async () => {
  const a = await web.owner('posts');
  const p = (await a('POST', '/api/products', shoe)).data;
  const post = await M.UnknownPost.create({ shop: p.shop, mediaId: 'post9' });
  assert.equal((await a('GET', '/api/unknown-posts')).data.length, 1);
  assert.equal((await a('POST', `/api/unknown-posts/${post._id}/link`, { productId: p._id })).status, 200);
  assert.equal((await a('GET', '/api/unknown-posts')).data.length, 0);
  assert.deepEqual((await a('GET', '/api/products')).data[0].igMediaIds, ['post9']);
});

test('stock goes up and down but never below zero, even when two people press at once', async () => {
  const a = await web.owner('stock'), other = await web.owner('stock2');
  const p = (await a('POST', '/api/products', shoe)).data;
  const change = (who, by) => who('POST', `/api/products/${p._id}/stock`, { variantId: p.variants[0]._id, change: by });
  assert.equal((await change(a, 2)).data.product.variants[0].available, 5);
  assert.equal((await change(a, -6)).status, 409);
  const both = await Promise.all([change(a, -3), change(a, -3)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await change(other, -1)).status, 409);
  assert.equal((await a('GET', '/api/products')).data[0].variants[0].available, 2);
});

test('shop settings: only known fields of the right kind are saved', async () => {
  const a = await web.owner('settings');
  assert.equal((await a('PATCH', '/api/settings', { shippingFee: 6000, info: { delivery: '3-5 divasam' }, faqs: [{ q: 'Gift wrap', a: 'Undu' }], role: 'platform' })).status, 200);
  const { shop, role } = (await a('GET', '/api/me')).data;
  assert.deepEqual([shop.shippingFee, shop.info.delivery, shop.faqs[0].a, role], [6000, '3-5 divasam', 'Undu', 'owner']);
  assert.equal((await a('PATCH', '/api/settings', { name: { $ne: 1 } })).status, 400);
});

test('payment settings must be complete, and their secrets are saved encrypted', async () => {
  const a = await web.owner('pays');
  assert.equal((await a('PUT', '/api/payment', { mode: 'manual_upi' })).status, 400);
  assert.equal((await a('PUT', '/api/payment', { mode: 'manual_upi', upiId: 'shop@upi' })).status, 200);
  assert.equal((await a('PUT', '/api/payment', { mode: 'razorpay' })).status, 400);
  assert.equal((await a('PUT', '/api/payment', { mode: 'razorpay', razorpayKeyId: 'id', razorpayKeySecret: 'SECRET1', razorpayWebhookSecret: 'SECRET2' })).status, 200);
  const saved = await M.Shop.findOne({ name: 'pays' }).select(M.SHOP_SECRETS);
  assert.ok(!JSON.stringify(saved).includes('SECRET'));
  await M.Order.create({ shop: saved._id, number: 1, status: 'awaiting_payment' });
  assert.equal((await a('PUT', '/api/payment', { mode: 'manual_upi' })).status, 409); // somebody is paying right now
});

test('the order list shows only the shop\'s own orders and can be filtered', async () => {
  const a = await web.owner('orders'), b = await web.owner('orders2');
  const shop = await M.Shop.findOne({ name: 'orders' });
  await M.Order.create([{ shop: shop._id, number: 1, status: 'draft' }, { shop: shop._id, number: 2, status: 'paid' }]);
  assert.equal((await a('GET', '/api/orders')).data.total, 2);
  assert.deepEqual((await a('GET', '/api/orders?status=open')).data.list.map((o) => o.number), [1]);
  assert.equal((await a('GET', '/api/orders?status=unknown')).status, 400);
  assert.equal((await b('GET', '/api/orders')).data.total, 0);
});

test('the owner can try the bot in a test chat', async () => {
  const a = await web.owner('tries');
  await a('POST', '/api/products', shoe);
  assert.deepEqual((await a('GET', '/api/sim')).data, { chat: null, messages: [] });
  await a('POST', '/api/sim', { text: 'blue shoe undo' });
  const { messages } = (await a('GET', '/api/sim')).data;
  assert.deepEqual(messages.map((m) => m.from), ['customer', 'bot']);
  assert.match(messages[1].text, /₹500/);
});

test('the owner moves an order forward step by step, and the customer is told', async () => {
  const a = await web.owner('moves'), b = await web.owner('moves2');
  await a('POST', '/api/products', shoe);
  await a('POST', '/api/sim', { text: 'blue shoe 8' });
  const o = (await a('GET', '/api/orders')).data.list[0];
  await M.Order.updateOne({ _id: o._id }, { status: 'payment_review', 'payment.provider': 'manual_upi' });
  assert.equal((await b('POST', `/api/orders/${o._id}/confirm-payment`)).status, 409);
  assert.equal((await a('POST', `/api/orders/${o._id}/confirm-payment`)).data.result, 'paid');
  assert.equal((await a('POST', `/api/orders/${o._id}/move`, { status: 'delivered' })).status, 409);
  assert.equal((await a('POST', `/api/orders/${o._id}/move`, { status: 'shipped', tracking: 'T1' })).data.sent, true);
  assert.match((await a('GET', '/api/sim')).data.messages.at(-1).text, /T1/);
  assert.equal((await a('POST', `/api/orders/${o._id}/cancel`)).status, 409); // already on its way
});
