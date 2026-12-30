import { PLANS, GRACE_DAYS } from '../config.js';

export const planOf = (shop) => PLANS[shop.subscription.plan] || PLANS.starter;

/** When this is false the bot stops answering, but messages, orders and stock stay available to the owner. */
export function subscriptionOk(shop) {
  const s = shop.subscription;
  if (!s?.periodEnd) return false;
  const grace = s.status === 'trial' || s.status === 'cancelled' ? 0 : GRACE_DAYS * 86_400_000;
  return Date.now() < s.periodEnd.getTime() + grace;
}
