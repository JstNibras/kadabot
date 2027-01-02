import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { M, start, stop, makeShop } from './setup.js';
import { channels, send, windowOpen } from '../src/services/messenger.js';

before(start);
after(stop);

test('a message is saved with its buttons, and the chat list shows the newest text', async () => {
  const { conv } = await makeShop();
  const m = await send(conv, { text: 'Ethu size aanu?', options: [{ title: '8', payload: 'V:1' }] });
  assert.deepEqual([m.from, m.options[0].title, m.error], ['bot', '8', undefined]);
  assert.equal((await M.Conversation.findById(conv._id)).lastText, 'Ethu size aanu?');
});

test('nothing is sent when the customer last wrote more than 24 hours ago, and a failed delivery is noted', async (t) => {
  const { shop } = await makeShop();
  const sent = [];
  channels.instagram = { limits: { options: 13 }, send: async (_, to, msg) => { if (msg.text === 'fail') throw new Error('not delivered'); sent.push([to, msg.text]); return ['id1']; } };
  t.after(() => { delete channels.instagram; });
  const conv = await M.Conversation.create({ shop: shop._id, channel: 'instagram', customerId: 'ig9', lastInboundAt: new Date(Date.now() - 25 * 3_600_000) });
  assert.equal(windowOpen(conv), false);
  assert.match((await send(conv, { text: 'late' })).error, /24 hours/);
  conv.lastInboundAt = new Date();
  assert.equal((await send(conv, { text: 'hello' })).externalId, 'id1');
  assert.deepEqual(sent, [['ig9', 'hello']]);
  assert.equal((await send(conv, { text: 'fail' })).error, 'not delivered');
});
