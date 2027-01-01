import test from 'node:test';
import assert from 'node:assert/strict';
import { ruleIntent, findProducts, findSimilar, findVariant, parseContact } from '../src/services/rules.js';

test('common messages are understood without AI', () => {
  for (const [t, want] of [
    ['Payment cheyyan pattunilla', 'payment_failed'], ['order evide ethi', 'order_status'], ['cod undo', 'delivery'], ['exchange cheyyan pattumo', 'returns'],
    ['ok', 'thanks'], ['paisa cut aayi', 'money_debited'], ['വേണ്ട', 'cancel'], ['ഡെലിവറി എത്ര ദിവസം', 'delivery'], ['hai chetta', 'greeting'], ['owner-odu samsarikkanam', 'human'],
    ['shoe undo', null], ['ee shoe 8 venam', null],
  ]) assert.equal(ruleIntent(t), want, t);
});

const products = [{ name: 'Runner White', keywords: ['shoe'] }, { name: 'Street High Black', keywords: ['shoe'] }, { name: 'Leather Sandal', keywords: [] }];
const names = (list) => list.map((p) => p.name);

test('a product is found by name, by another word for it, or in Malayalam', () => {
  assert.deepEqual(names(findProducts('runner undo?', products)), ['Runner White']);
  assert.deepEqual(names(findProducts('വെള്ള ഷൂ വില എത്ര', products)), ['Runner White']);
  assert.deepEqual(names(findProducts('cheruppu undo', products)), ['Leather Sandal']);
  assert.equal(findProducts('shoe undo', products).length, 2);
  assert.deepEqual(findProducts('ithu undo', products), []);
});

test('a spelling mistake only suggests a product', () => {
  assert.deepEqual(findProducts('runer undo', products), []);
  assert.deepEqual(names(findSimilar('runer undo', products)), ['Runner White']);
});

test('the size or colour is picked out of a sentence', () => {
  const shoe = { name: 'Runner White', variants: [{ label: '7' }, { label: '8' }] };
  const tee = { name: 'Big Tee', variants: [{ label: 'M / Black' }, { label: 'M / White' }, { label: 'L / Black' }] };
  assert.equal(findVariant('runner size 8 undo', shoe).exact.label, '8');
  assert.deepEqual(findVariant('size 11 undo', shoe), { missing: '11' });
  assert.equal(findVariant('karuppu L venam', tee).exact.label, 'L / Black');
  assert.equal(findVariant('black undo', tee).some.length, 2);
  assert.deepEqual(findVariant('12', shoe), {}); // a bare number counts only while choosing a size
  assert.deepEqual(findVariant('12', shoe, true), { missing: '12' });
});

test('addresses in the ways people type them', () => {
  const ok = (t, want) => { const r = parseContact(t); assert.deepEqual(r.missing, [], t); assert.equal(r.contact.address, want); assert.equal(r.contact.phone, '9000000001'); assert.equal(r.contact.pincode, '673001'); };
  ok('Anu Test, Test House, Test Road, Kozhikode 673001, 9000000001', 'Test House, Test Road, Kozhikode');
  ok('Name: Anu\nAddress: Test House, Test Road\nPin: 673 001\nPhone: +91 90000 00001', 'Test House, Test Road');
  ok('Anu Test\n12/345 Test House\nNear Test School\nKozhikode - 673001\nMob 9000000001', '12/345 Test House, Near Test School, Kozhikode');
});

test('a part that was forgotten is asked for, and can be sent later', () => {
  const first = parseContact('Anu Test, Test House, Test Road');
  assert.deepEqual([first.missing, first.found], [['pincode', 'phone'], false]);
  const second = parseContact('673001 9000000001', first.contact);
  assert.deepEqual(second.missing, []);
  assert.deepEqual(second.contact, { name: 'Anu Test', address: 'Test House, Test Road', pincode: '673001', phone: '9000000001' });
});
