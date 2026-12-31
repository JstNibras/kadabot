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
