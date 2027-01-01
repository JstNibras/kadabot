import test from 'node:test';
import assert from 'node:assert/strict';
import { M } from './setup.js';
import { words, languages, addressLines, detectLanguage } from '../src/services/replies.js';

test('every button fits Meta limits, and every language has every sentence', () => {
  const keys = Object.keys(words('manglish')).sort();
  for (const l of languages) {
    assert.deepEqual(Object.keys(words(l)).sort(), keys);
    for (const t of Object.values(words(l).btn)) assert.ok(t.length <= 20, `${l}: ${t}`);
    assert.deepEqual(Object.keys(words(l).status).sort(), M.ORDER_STATUS.slice().sort());
  }
});

test('replies carry the real price, and an address shows only what is known', () => {
  assert.match(words('manglish').available({ name: 'Runner White', price: '₹1,499', option: 'Size' }), /Runner White\nVila: ₹1,499/);
  assert.equal(addressLines({ name: 'Anu', pincode: '673001' }), 'Anu\nPIN 673001');
  assert.equal(addressLines(undefined), '');
});

test('language is recognised from the message', () => {
  assert.deepEqual(languages, ['manglish', 'ml', 'en']);
  for (const [t, l] of [['ഇത് ഉണ്ടോ', 'ml'], ['ithu kittumo', 'manglish'], ['nokkeettu parayam', 'manglish'], ['do you have this', 'en'], ['matte finish shoes please', 'en']]) assert.equal(detectLanguage('auto', t), l, t);
  assert.equal(detectLanguage('auto', '8', 'en'), 'en'); // a short answer keeps the earlier language
  assert.equal(detectLanguage('ml', 'do you have this'), 'ml'); // the shop chose one language
});
