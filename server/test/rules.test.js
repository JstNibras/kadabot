import test from 'node:test';
import assert from 'node:assert/strict';
import { ruleIntent } from '../src/services/rules.js';

test('common messages are understood without AI', () => {
  for (const [t, want] of [
    ['Payment cheyyan pattunilla', 'payment_failed'], ['order evide ethi', 'order_status'], ['cod undo', 'delivery'], ['exchange cheyyan pattumo', 'returns'],
    ['ok', 'thanks'], ['paisa cut aayi', 'money_debited'], ['വേണ്ട', 'cancel'], ['ഡെലിവറി എത്ര ദിവസം', 'delivery'], ['hai chetta', 'greeting'], ['owner-odu samsarikkanam', 'human'],
    ['shoe undo', null], ['ee shoe 8 venam', null],
  ]) assert.equal(ruleIntent(t), want, t);
});
