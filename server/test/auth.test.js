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
