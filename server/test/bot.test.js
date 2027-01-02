import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { M, bot, start, stop, makeShop, customer, ADDRESS, stock, minutes } from './setup.js';
import { runJobs, runHourly } from '../src/services/jobs.js';

before(start); after(stop);
const pay = async (o, extra = {}) => bot.paymentArrived(o, { paymentId: 'p1', amount: o.total, provider: 'demo', ...extra });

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

test('full order: post, size, address, payment, confirmed', async () => {
  const { shop, shoe } = await makeShop();
  const c = customer(shop);
  let m = await c.post('post1');
  assert.match(m.text, /Undallo.*Runner White/s);
  assert.match(m.text, /1,499/);
  assert.match(m.text, /automatic assistant/);
  assert.deepEqual(m.options.map((o) => o.title), ['7', '8']); // 9 is sold out
  m = await c.tap('8');
  assert.match(m.text, /maattivechittundu/);
  assert.deepEqual(await stock(shoe, '8'), [0, 1]);
  m = await c.text(ADDRESS);
  assert.match(m.text, /\/pay\//);
  const o = await c.order();
  assert.equal(o.status, 'awaiting_payment');
  assert.deepEqual([o.contact.name, o.contact.phone, o.contact.pincode, o.contact.address], ['Anu Test', '9000000001', '673001', 'Test House, Test Road, Kozhikode']);
  assert.equal(await pay(o), 'paid');
  assert.match((await c.last()).text, /confirm aayi/);
  assert.deepEqual(await stock(shoe, '8'), [0, 0]);
});

test('two customers tap the last pair together: only one gets it', async () => {
  const { shop, shoe } = await makeShop();
  const cs = Array.from({ length: 6 }, () => customer(shop));
  await Promise.all(cs.map((c) => c.post('post1')));
  await Promise.all(cs.map((c) => c.tap('8')));
  assert.equal(await M.Order.countDocuments({ shop: shop._id }), 1);
  assert.deepEqual(await stock(shoe, '8'), [0, 1]);
});

test('double tap makes one order; choosing another size returns the first', async () => {
  const { shop, shoe } = await makeShop();
  const c = customer(shop);
  await c.post('post1'); const first = await c.last();
  const tap = (i) => bot.handleIncoming({ shopId: shop._id, channel: 'sim', customerId: 'dt', text: '', payload: first.options[i].payload });
  await Promise.all([tap(0), tap(0)]);
  assert.deepEqual(await stock(shoe, '7'), [1, 1]);
  await tap(1);
  assert.deepEqual(await stock(shoe, '7'), [2, 0]);
  assert.deepEqual(await stock(shoe, '8'), [0, 1]);
});

test('payment safety: wrong amount, repeated notice, paid twice', async () => {
  const { shop, shoe } = await makeShop();
  const c = customer(shop);
  await c.post('post1'); await c.tap('7'); await c.text(ADDRESS);
  const o = await c.order();
  assert.equal(await pay(o, { amount: 100 }), 'wrong_amount');
  assert.equal((await c.order()).status, 'awaiting_payment');
  assert.equal((await c.conv()).needsHuman, true);
  assert.equal(await pay(o), 'paid');
  assert.equal(await pay(o), 'already');
  assert.equal(await pay(o, { paymentId: 'other' }), 'paid_twice');
  assert.deepEqual(await stock(shoe, '7'), [1, 0]);
});

test('size and price in one message, and two-part options', async () => {
  const { shop } = await makeShop();
  assert.match((await customer(shop).text('runner white size 7 venam')).text, /\(7\).*maattivechittundu/);
  const c = customer(shop);
  assert.match((await c.text('big tee rate ethra')).text, /vila ₹599/);
  assert.deepEqual((await c.text('M')).options.map((o) => o.title), ['M / Black', 'M / White']);
  assert.match((await c.text('white M')).text, /M \/ White\) ningal/);
});

test('UPI by hand: customer says paid, owner confirms or rejects', async () => {
  const { shop } = await makeShop({ payment: { mode: 'manual_upi', upiId: 'test@upi' } });
  const c = customer(shop);
  await c.post('post1'); await c.tap('7');
  assert.match((await c.text(ADDRESS)).text, /test@upi/);
  assert.match((await c.media('image')).text, /check cheyyukayanu/); // screenshot
  let o = await c.order();
  assert.equal(o.status, 'payment_review');
  await bot.paymentRejected(o);
  assert.equal((await c.order()).status, 'awaiting_payment');
  await c.text('paid');
  o = await c.order();
  await bot.paymentArrived(o, { paymentId: 'manual', amount: o.total, provider: 'manual_upi' });
  assert.equal((await c.order()).status, 'paid');
  assert.equal((await c.conv()).needsHuman, false);
});

test('money debited but not seen: shop is told, stock stays held', async () => {
  const { shop, shoe } = await makeShop();
  const c = customer(shop);
  await c.post('post1'); await c.tap('8'); await c.text(ADDRESS);
  assert.match((await c.text('paisa poyi pakshe confirm aayilla')).text, /Vishamikkenda/);
  assert.equal((await c.order()).status, 'payment_review');
  assert.equal((await c.conv()).needsHuman, true);
  assert.deepEqual(await stock(shoe, '8'), [0, 1]);
});

test('typing instead of tapping', async () => {
  const { shop } = await makeShop();
  const c = customer(shop);
  assert.match((await c.text('hi')).text, /swagatham/);
  assert.match((await c.text('runner white undo')).text, /Undallo/);
  assert.match((await c.text('size 11 undo?')).text, /11 ithil illa/);
  assert.match((await c.text('9')).text, /stock illa/);
  assert.match((await c.text('7 mathi')).text, /maattivechittundu/);
  assert.match((await c.text('delivery ethra divasam?')).text, /3-5 divasam/);
  assert.match((await c.text('Anu')).text, /full address, 6 digit pincode, 10 digit/);
  assert.match((await c.text('Test House, Test Road')).text, /pincode/);
  assert.match((await c.text('673001 9000000001')).text, /\/pay\//);
  assert.match((await c.text('venda')).text, /cancel cheythu/);
  assert.equal((await c.order()).status, 'cancelled');
});

test('sold out: waiting list and restock message', async () => {
  const { shop, shoe } = await makeShop();
  const c = customer(shop);
  await c.post('post1'); await c.text('9');
  assert.match((await c.tap('Ariyikku 🔔')).text, /ariyikkam/);
  await M.Product.updateOne({ _id: shoe._id, 'variants.label': '9' }, { $set: { 'variants.$.available': 2 } });
  assert.equal(await bot.notifyWaiting(shop._id, shoe._id), 1);
  assert.equal(await bot.notifyWaiting(shop._id, shoe._id), 0);
  assert.match((await c.last()).text, /veendum stock vannu/);
});

test('unpaid order: reminder, then expiry returns stock, then order again', async () => {
  const { shop, shoe } = await makeShop();
  const c = customer(shop);
  await c.post('post1'); await c.tap('8'); await c.text(ADDRESS);
  let o = await c.order();
  await M.Order.updateOne({ _id: o._id }, { holdUntil: minutes(5) });
  await runJobs(); await runJobs();
  assert.equal(await M.Message.countDocuments({ text: /kittiyilla\. Kurachu/ }), 1);
  await M.Order.updateOne({ _id: o._id }, { holdUntil: minutes(-1) });
  await runJobs(); await runJobs();
  assert.deepEqual(await stock(shoe, '8'), [1, 0]);
  assert.match((await c.last()).text, /samayam kazhinju/);
  const m = await c.tap('Order cheyyam');
  assert.match(m.text, /address-ilekku thanne/); // address is remembered
  await c.tap('Athe');
  o = await c.order();
  assert.equal(o.status, 'awaiting_payment');
});

test('late payment: confirmed when stock is there, flagged when it is not', async () => {
  const { shop, shoe } = await makeShop();
  const a = customer(shop), b = customer(shop);
  await a.post('post1'); await a.tap('8'); await a.text(ADDRESS);
  const oa = await a.order();
  await M.Order.updateOne({ _id: oa._id }, { holdUntil: minutes(-1) });
  await runJobs();
  await b.post('post1'); await b.tap('8'); await b.text(ADDRESS);
  assert.equal(await pay(oa), 'no_stock');
  assert.equal((await a.conv()).needsHuman, true);
  assert.equal(await pay(await b.order(), { paymentId: 'p2' }), 'paid');
  assert.deepEqual(await stock(shoe, '8'), [0, 0]);

  const c = customer(shop);
  await c.post('post1'); await c.tap('7'); await c.text(ADDRESS);
  const oc = await c.order();
  await M.Order.updateOne({ _id: oc._id }, { holdUntil: minutes(-1) });
  await runJobs();
  assert.equal(await pay(oc, { paymentId: 'p3' }), 'paid');
  assert.deepEqual(await stock(shoe, '7'), [1, 0]);
});

test('test chat reset puts stock back', async () => {
  const { shop, shoe } = await makeShop();
  const c = customer(shop);
  await c.post('post1'); await c.tap('8'); await c.text(ADDRESS); await pay(await c.order());
  await c.text('runner white'); await c.tap('7');
  await bot.clearTest(await c.conv());
  assert.deepEqual([await stock(shoe, '8'), await stock(shoe, '7')], [[1, 0], [2, 0]]);
});

test('time never runs out while the shop checks a payment, and a quiet chat goes back to the bot', async () => {
  const { shop } = await makeShop({ payment: { mode: 'manual_upi', upiId: 'test@upi' } });
  const c = customer(shop);
  await c.post('post1'); await c.tap('7'); await c.text(ADDRESS); await c.text('paid');
  await M.Order.updateOne({ _id: (await c.order())._id }, { holdUntil: minutes(-60) });
  await runJobs();
  assert.equal((await c.order()).status, 'payment_review');
  await M.Conversation.updateOne({ _id: (await c.conv())._id }, { mode: 'human', needsHuman: false, lastMessageAt: minutes(-25 * 60) });
  await runHourly();
  assert.equal((await c.conv()).mode, 'bot');
});
