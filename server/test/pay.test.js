import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { M, start, stop, serve, makeShop, stock } from './setup.js';

const orders = await import('../src/services/orders.js');
const { createLink } = await import('../src/services/payments.js');
let web;
before(async () => { await start(); web = await serve(); });
after(async () => { web.close(); await stop(); });

async function waiting(name) {
  const x = await makeShop();
  if (name) x.shoe.name = name;
  const o = await orders.createDraft(x.shop, x.conv, x.shoe, x.size('8'));
  const link = await createLink(x.shop, o);
  await M.Order.updateOne({ _id: o._id }, { status: 'awaiting_payment', 'payment.provider': 'demo', 'payment.linkId': link.linkId, 'payment.url': link.url });
  const address = link.url.replace('http://localhost:4000', web.base);
  const press = async (button, to = address) => { const r = await fetch(to, { method: 'POST', body: new URLSearchParams({ do: button }) }); return [r.status, await r.text()]; };
  return { ...x, o, address, press, status: async () => (await M.Order.findById(o._id)).status };
}

test('demo page: a failed payment changes nothing, a good one confirms the order', async () => {
  const x = await waiting('<b>Shoe</b>');
  const html = await (await fetch(x.address)).text();
  assert.match(html, /₹1,559/);
  assert.ok(!html.includes('<b>Shoe</b>')); // a product name cannot add its own HTML
  assert.match((await x.press('fail'))[1], /failed/);
  assert.equal(await x.status(), 'awaiting_payment');
  assert.match((await x.press('pay'))[1], /successful/);
  assert.equal(await x.status(), 'paid');
  assert.deepEqual(await stock(x.shoe, '8'), [0, 0]);
  assert.match(await (await fetch(x.address)).text(), /closed/);
});

test('the page of an order cannot be opened by guessing', async () => {
  const x = await waiting();
  assert.equal((await x.press('pay', `${web.base}/pay/${x.o._id}?k=wrong`))[0], 404);
  assert.equal((await x.press('pay', `${web.base}/pay/none?k=x`))[0], 404);
  assert.equal(await x.status(), 'awaiting_payment');
});
