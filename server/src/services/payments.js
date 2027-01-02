import crypto from 'node:crypto';
import { config } from '../config.js';

/** Part of the payment address, so that nobody can open the page of another order by guessing. */
export const demoKey = (orderId) => crypto.createHmac('sha256', config.jwtSecret).update('pay:' + orderId).digest('hex').slice(0, 24);

/** Creates a payment link for the order and returns { linkId, url, attempt }. */
export async function createLink(shop, order) {
  const attempt = (order.payment.attempts || 0) + 1;
  if (shop.payment.mode !== 'demo') throw new Error('Only demo payments are ready');
  if (!config.demo) throw new Error('Demo payments are off');
  return { linkId: `demo_${order._id}_${attempt}`, url: `${config.publicUrl}/pay/${order._id}?k=${demoKey(order._id)}`, attempt };
}

/** Asks the provider directly whether an order was paid. Demo and UPI payments have nobody to ask. */
export async function findPayment() {
  return null;
}

/** Stops an old link so the customer cannot pay twice. A demo link stops working by itself when its order closes. */
export async function cancelLink() {}
