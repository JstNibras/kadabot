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
