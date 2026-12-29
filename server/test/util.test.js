import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

process.env.DEMO_MODE = 'true';
process.env.JWT_SECRET = 'test-secret';
process.env.ENCRYPTION_KEY = 'test-key';
const util = await import('../src/services/util.js');

test('a saved token can be read back, but not from the stored text, and tampering is noticed', () => {
  const stored = util.encrypt('shop-token-കട');
  assert.ok(!stored.includes('shop-token'));
  assert.notEqual(stored, util.encrypt('shop-token-കട')); // the same token never looks the same twice
  assert.equal(util.decrypt(stored), 'shop-token-കട');
  assert.equal(util.decrypt(undefined), '');
  const [iv, tag, data] = stored.split('.');
  const changed = Buffer.from(data, 'base64');
  changed[0] ^= 1;
  assert.throws(() => util.decrypt([iv, tag, changed.toString('base64')].join('.')));
});

test('only a message signed with the right secret is accepted', () => {
  const body = Buffer.from('{"paid":true}');
  const sign = crypto.createHmac('sha256', 'right').update(body).digest('hex');
  assert.equal(util.hmacOk(body, 'right', sign), true);
  assert.equal(util.hmacOk(body, 'right', `sha256=${sign}`), true); // Meta adds this prefix
  assert.equal(util.hmacOk(body, 'wrong', sign), false);
  assert.equal(util.hmacOk(Buffer.from('{"paid":false}'), 'right', sign), false);
  assert.equal(util.hmacOk(body, '', sign), false);
  assert.equal(util.hmacOk(body, 'right', undefined), false);
});
