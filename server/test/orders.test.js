import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { M, start, stop, makeShop, stock } from './setup.js';

const orders = await import('../src/services/orders.js');
before(start);
after(stop);

test('ten customers want the last pair at once: exactly one gets it', async () => {
  const { shoe, size } = await makeShop();
  const got = await Promise.all(Array.from({ length: 10 }, () => orders.reserve(shoe._id, size('8')._id, 1)));
  assert.equal(got.filter(Boolean).length, 1);
  assert.deepEqual(await stock(shoe, '8'), [0, 1]);
  assert.deepEqual(await stock(shoe, '7'), [2, 0]); // other sizes are not touched
  assert.equal(await orders.reserve(shoe._id, size('9')._id, 1), false);
});

test('a draft order copies the price, adds delivery and holds the item for 15 minutes', async () => {
  const { shop, shoe, conv, size } = await makeShop();
  const a = await orders.createDraft(shop, conv, shoe, size('7'));
  const b = await orders.createDraft(shop, conv, shoe, size('7'));
  assert.deepEqual([a.status, a.price, a.total, a.variantLabel, a.isTest], ['draft', 149900, 155900, '7', true]);
  assert.equal(b.number, a.number + 1);
  assert.ok(Math.abs(a.holdUntil - Date.now() - 900_000) < 2000);
  assert.equal(await orders.createDraft(shop, conv, shoe, size('7')), null); // both are held now
  assert.deepEqual(await stock(shoe, '7'), [0, 2]);
});

test('closing an order returns the stock once, even when asked twice at the same time', async () => {
  const { shop, shoe, conv, size } = await makeShop();
  const o = await orders.createDraft(shop, conv, shoe, size('8'));
  const both = await Promise.all([orders.close(o._id, 'cancelled'), orders.close(o._id, 'expired')]);
  assert.equal(both.filter(Boolean).length, 1);
  assert.deepEqual(await stock(shoe, '8'), [1, 0]);
});

test('the owner can cancel a paid order until it is shipped', async () => {
  const { shop, shoe, conv, size } = await makeShop();
  const o = await orders.createDraft(shop, conv, shoe, size('8'));
  assert.equal(await orders.cancelPaid(shop._id, o._id), null); // not paid yet
  await M.Order.updateOne({ _id: o._id }, { status: 'shipped' });
  assert.equal(await orders.cancelPaid(shop._id, o._id), null);
  await M.Order.updateOne({ _id: o._id }, { status: 'packed' });
  assert.equal((await orders.cancelPaid(shop._id, o._id)).status, 'cancelled');
  assert.equal((await stock(shoe, '8'))[0], 1);
});

const reason = async (conv) => (await M.Conversation.findById(conv._id)).needsReason || '';
const pay = (o, extra) => orders.markPaid(o._id, { paymentId: 'p1', amount: o.total, provider: 'demo', ...extra });

test('a payment confirms the order once; a repeated notice changes nothing, a second payment is flagged', async () => {
  const { shop, shoe, conv, size } = await makeShop();
  const o = await orders.createDraft(shop, conv, shoe, size('8'));
  assert.equal((await pay(o, { amount: 100 })).result, 'wrong_amount');
  assert.match(await reason(conv), /different amount/);
  assert.equal((await pay(o)).result, 'paid');
  assert.deepEqual(await stock(shoe, '8'), [0, 0]); // sold: no longer held
  assert.equal((await pay(o)).result, 'already');
  assert.equal((await pay(o, { paymentId: 'p2' })).result, 'paid_twice');
  assert.match(await reason(conv), /paid twice/);
  assert.deepEqual(await stock(shoe, '8'), [0, 0]);
});

test('a late payment is confirmed when the item is still there, and flagged when it is gone', async () => {
  const { shop, shoe, conv, size } = await makeShop();
  const first = await orders.createDraft(shop, conv, shoe, size('8'));
  await orders.close(first._id, 'expired');
  assert.equal((await pay(first)).result, 'paid');
  const next = await orders.createDraft(shop, conv, shoe, size('7'));
  await orders.close(next._id, 'expired');
  await M.Product.updateOne({ _id: shoe._id, 'variants.label': '7' }, { 'variants.$.available': 0 });
  const r = await pay(next, { paymentId: 'p3' });
  assert.deepEqual([r.result, r.order.status], ['no_stock', 'paid_no_stock']);
  assert.match(await reason(conv), /Return the money/);
});
