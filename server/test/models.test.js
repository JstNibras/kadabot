import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { M, start, stop } from './setup.js';

before(start);
after(stop);
const twice = { code: 11000 }; // MongoDB's answer when something must be unique but is not

test('a new shop starts on trial, and its secrets are not read by accident', async () => {
  const { _id } = await M.Shop.create({ name: 'Test Shop', payment: { razorpayKeySecret: 'hidden' }, instagram: { userId: 'ig1', token: 'hidden' } });
  const shop = await M.Shop.findById(_id);
  assert.equal(shop.subscription.status, 'trial');
  assert.equal(shop.language, 'auto');
  assert.equal(shop.payment.razorpayKeySecret, undefined);
  assert.equal(shop.instagram.token, undefined);
  assert.equal((await M.Shop.findById(_id).select(M.SHOP_SECRETS)).instagram.token, 'hidden');
});

test('one Instagram account belongs to one shop; shops without one do not clash', async () => {
  await assert.rejects(M.Shop.create({ name: 'Copy', instagram: { userId: 'ig1' } }), twice);
  await M.Shop.create([{ name: 'No Instagram 1' }, { name: 'No Instagram 2' }]);
});

test('an email has one login, whatever its capitals, and the password hash stays hidden', async () => {
  await M.User.create({ email: 'Owner@Example.com', passwordHash: 'x' });
  await assert.rejects(M.User.create({ email: 'owner@example.com', passwordHash: 'x' }), twice);
  assert.equal((await M.User.findOne({ email: 'owner@example.com' })).passwordHash, undefined);
});

test('stock can never be saved below zero', async () => {
  const shop = await M.Shop.create({ name: 'Shoes' });
  await assert.rejects(M.Product.create({ shop: shop._id, name: 'Runner', price: 149900, variants: [{ label: '8', available: -1 }] }), /available/);
  const p = await M.Product.create({ shop: shop._id, name: 'Runner', price: 149900, variants: [{ label: '8', available: 1 }] });
  assert.equal(p.optionName, 'Size');
  assert.equal(p.variants[0].reserved, 0);
});

test('one chat for each customer, and a message that Meta sends twice is kept once', async () => {
  const shop = await M.Shop.create({ name: 'Chats' });
  const who = { shop: shop._id, channel: 'instagram', customerId: 'c1' };
  const conv = await M.Conversation.create(who);
  assert.equal(conv.mode, 'bot');
  await assert.rejects(M.Conversation.create(who), twice);
  await M.Conversation.create({ ...who, channel: 'whatsapp' });
  const msg = { shop: shop._id, conversation: conv._id, from: 'customer', text: 'Ithu undo?' };
  await M.Message.create({ ...msg, externalId: 'm1' });
  await assert.rejects(M.Message.create({ ...msg, externalId: 'm1' }), twice);
  await M.Message.create([msg, msg]); // messages without an outside id may repeat
});

test('order numbers are unique inside a shop, and only known steps are allowed', async () => {
  const [a, b] = await M.Shop.create([{ name: 'A' }, { name: 'B' }]);
  const order = await M.Order.create({ shop: a._id, number: 1001 });
  assert.equal(order.status, 'draft');
  await assert.rejects(M.Order.create({ shop: a._id, number: 1001 }), twice);
  await M.Order.create({ shop: b._id, number: 1001 });
  await assert.rejects(M.Order.create({ shop: a._id, number: 1002, status: 'lost' }), /status/);
});

test('a customer is on the waiting list once, and an unknown post is listed once', async () => {
  const shop = await M.Shop.create({ name: 'Lists' });
  const conv = await M.Conversation.create({ shop: shop._id, channel: 'sim', customerId: 'c1' });
  const wait = { shop: shop._id, conversation: conv._id, variantId: conv._id, label: '8' };
  await M.Wait.create(wait);
  await assert.rejects(M.Wait.create(wait), twice);
  await M.UnknownPost.create({ shop: shop._id, mediaId: 'p1' });
  await assert.rejects(M.UnknownPost.create({ shop: shop._id, mediaId: 'p1' }), twice);
  assert.equal((await M.Inbox.create({ source: 'instagram', body: {} })).status, 'new');
});
