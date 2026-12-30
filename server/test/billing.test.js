import test from 'node:test';
import assert from 'node:assert/strict';
import './setup.js';

const { planOf, subscriptionOk } = await import('../src/services/billing.js');
const { days } = await import('../src/services/util.js');
const shop = (status, periodEnd, plan = 'growth') => ({ subscription: { status, periodEnd, plan } });

test('a paid plan has 3 extra days after it ends, a trial has none', () => {
  assert.equal(subscriptionOk(shop('trial', days(1))), true);
  assert.equal(subscriptionOk(shop('trial', days(-1))), false);
  assert.equal(subscriptionOk(shop('active', days(-2))), true);
  assert.equal(subscriptionOk(shop('active', days(-4))), false);
  assert.equal(subscriptionOk(shop('active', undefined)), false);
  assert.equal(planOf(shop('active', days(1), 'unknown')).name, 'Starter');
});
