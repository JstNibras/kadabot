import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { M, start, stop, serve } from './setup.js';

let web;
before(async () => { await start(); web = await serve(); });
after(async () => { web.close(); await stop(); });
const anu = { email: 'Anu@Example.com', password: 'password-1', shopName: 'Anu Shoes' };

test('signup makes a shop on trial and logs in with a cookie that scripts cannot read', async () => {
  const r = await web.call('POST', '/api/auth/signup', anu);
  assert.equal(r.status, 201);
  assert.match(r.cookie, /^kb=.+HttpOnly/);
  const user = await M.User.findOne({ email: 'anu@example.com' }).select('+passwordHash');
  assert.ok(!user.passwordHash.includes(anu.password));
  assert.equal((await M.Shop.findById(user.shop)).name, 'Anu Shoes');
});

test('the same email cannot sign up twice, and no spare shop is left behind', async () => {
  assert.equal((await web.call('POST', '/api/auth/signup', { ...anu, shopName: 'Second' })).status, 409);
  assert.equal(await M.Shop.countDocuments(), 1);
});

test('unclear details are refused with a reason', async () => {
  const short = await web.call('POST', '/api/auth/signup', { ...anu, email: 'b@example.com', password: 'short' });
  assert.deepEqual([short.status, short.data.field], [400, 'password']);
  assert.equal((await web.call('POST', '/api/auth/login', { email: { $ne: '' }, password: 'password-1' })).status, 400);
});

test('login needs the right password, and does not say which part was wrong', async () => {
  assert.equal((await web.call('POST', '/api/auth/login', anu)).status, 200);
  const wrong = await web.call('POST', '/api/auth/login', { ...anu, password: 'password-2' });
  const nobody = await web.call('POST', '/api/auth/login', { ...anu, email: 'nobody@example.com' });
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.data, nobody.data);
  assert.match((await web.call('POST', '/api/auth/logout')).cookie, /^kb=;/);
});

test('only a logged-in owner sees the shop, without its secrets', async () => {
  assert.equal((await web.call('GET', '/api/me')).status, 401);
  assert.equal((await web.call('GET', '/api/me', undefined, 'kb=made-up')).status, 401);
  const owner = await web.owner('binu');
  assert.deepEqual((await owner('GET', '/api/who')).data, { email: 'binu@example.com', role: 'owner', hasShop: true });
  await M.Shop.updateOne({ name: 'binu' }, { 'payment.razorpayKeySecret': 'HIDDEN', 'payment.razorpayWebhookSecret': 'HIDDEN' });
  const me = (await owner('GET', '/api/me')).data;
  assert.equal(me.shop.name, 'binu');
  assert.equal(me.shop.subscription.ok, true);
  assert.equal(me.shop.payment.razorpayReady, true);
  assert.ok(!JSON.stringify(me).includes('HIDDEN'));
});

test('a login without a shop cannot open shop pages', async () => {
  const owner = await web.owner('noshop');
  await M.User.updateOne({ email: 'noshop@example.com' }, { $unset: { shop: 1 } });
  assert.equal((await owner('GET', '/api/me')).status, 403);
  await M.User.deleteOne({ email: 'noshop@example.com' });
  assert.equal((await owner('GET', '/api/me')).status, 401); // a deleted login stops working at once
});
