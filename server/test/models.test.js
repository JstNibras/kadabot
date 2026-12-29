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
