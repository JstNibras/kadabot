import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { M, start, stop, makeShop, customer } from './setup.js';

before(start); after(stop);

test('a shared post, a name or a list leads to the product with its real price and sizes', async () => {
  const { shop } = await makeShop();
  const c = customer(shop);
  assert.match((await c.text('hi')).text, /swagatham/);
  const m = await c.post('post1');
  assert.match(m.text, /Undallo.*Runner White.*1,499/s);
  assert.deepEqual(m.options.map((o) => o.title), ['7', '8']); // 9 is sold out
  assert.match((await c.text('big tee rate ethra')).text, /vila ₹599/);
  assert.match((await c.text('size 11 undo?')).text, /11 ithil illa/);
  assert.match((await c.text('delivery ethra divasam?')).text, /3-5 divasam/);
  await c.text('hi');
  assert.deepEqual((await c.tap('Products kaanikku')).options.map((o) => o.title), ['Big Tee', 'Runner White']);
  assert.match((await c.tap('Runner White')).text, /Undallo/);
  assert.match((await customer(shop).text('runer undo')).text, /Ithaano udheshichathu/);
});

test('unknown post is recorded; two misses hand over; human mode silences the bot', async () => {
  const { shop } = await makeShop();
  const c = customer(shop);
  assert.match((await c.post('nope')).text, /manassilayilla/);
  assert.equal((await M.UnknownPost.findOne({ shop: shop._id })).count, 1);
  await c.text('blah blah'); await c.text('qwerty zxc');
  assert.match((await c.last()).text, /aalkku message/);
  await c.text('aalodu samsarikkanam');
  assert.equal((await c.conv()).mode, 'human');
  assert.equal((await c.text('runner white undo')).from, 'customer');
});

test('expired plan: bot is silent but the message is kept', async () => {
  const { shop } = await makeShop({ subscription: { plan: 'growth', status: 'active', periodEnd: new Date(Date.now() - 10 * 86_400_000) } });
  const c = customer(shop);
  assert.equal((await c.text('hi')).from, 'customer');
  assert.equal((await c.conv()).needsHuman, true);
});

test('Malayalam and English are detected in auto mode', async () => {
  const { shop } = await makeShop({ language: 'auto' });
  assert.match((await customer(shop).text('ഈ shoe ഉണ്ടോ')).text, /ഉണ്ടല്ലോ/);
  assert.match((await customer(shop).text('is this shoe available')).text, /Yes, it's available/);
  assert.match((await customer(shop).text('ee shoe undo')).text, /Undallo/);
});
