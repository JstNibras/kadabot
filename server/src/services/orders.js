import { Product, Order, Shop, Conversation } from '../models.js';
import { HOLD } from '../config.js';
import { minutes } from './util.js';

export const OPEN = ['draft', 'awaiting_payment', 'payment_review'];

const variantFilter = (productId, variantId, extra = {}) => ({ _id: productId, variants: { $elemMatch: { _id: variantId, ...extra } } });

// One atomic update: when two customers want the last pair, only one update matches.
export async function reserve(productId, variantId, qty) {
  const r = await Product.updateOne(variantFilter(productId, variantId, { available: { $gte: qty } }), { $inc: { 'variants.$.available': -qty, 'variants.$.reserved': qty } });
  return r.modifiedCount === 1;
}
const giveBack = (o) => Product.updateOne(variantFilter(o.product, o.variantId), { $inc: { 'variants.$.available': o.qty, 'variants.$.reserved': -o.qty } });
const sold = (o) => Product.updateOne(variantFilter(o.product, o.variantId), { $inc: { 'variants.$.reserved': -o.qty } });

export async function createDraft(shop, conv, product, variant) {
  if (!(await reserve(product._id, variant._id, 1))) return null;
  const { orderSeq } = await Shop.findByIdAndUpdate(shop._id, { $inc: { orderSeq: 1 } }, { returnDocument: 'after' });
  const order = await Order.create({
    shop: shop._id, conversation: conv._id, number: orderSeq, channel: conv.channel, isTest: conv.channel === 'sim',
    product: product._id, productName: product.name, variantId: variant._id, variantLabel: variant.label,
    qty: 1, price: product.price, shippingFee: shop.shippingFee, total: product.price + shop.shippingFee,
    holdUntil: minutes(HOLD.draftMin),
  });
  return order;
}

// Moves an open order to expired/cancelled and returns the stock. The status filter makes sure stock is returned only once.
export async function close(orderId, status, from = OPEN) {
  const order = await Order.findOneAndUpdate({ _id: orderId, status: { $in: from } }, { status }, { returnDocument: 'after' });
  if (order) await giveBack(order);
  return order;
}

// The owner cancels an order that was already paid but not shipped.
export async function cancelPaid(shopId, orderId) {
  const order = await Order.findOneAndUpdate({ _id: orderId, shop: shopId, status: { $in: ['paid', 'packed'] } }, { status: 'cancelled' }, { returnDocument: 'after' });
  if (order) await Product.updateOne(variantFilter(order.product, order.variantId), { $inc: { 'variants.$.available': order.qty } });
  return order;
}

/**
 * The only way an order becomes paid.
 * result: 'paid' | 'already' | 'paid_twice' | 'no_stock' | 'wrong_amount' | 'not_found'
 */
export async function markPaid(orderId, { paymentId, amount, provider }) {
  const order = await Order.findById(orderId);
  if (!order) return { result: 'not_found' };
  if (amount !== order.total) {
    await Conversation.updateOne({ _id: order.conversation }, { needsHuman: true, needsReason: `Order #${order.number}: received a different amount than the total. Check the payment.` });
    return { result: 'wrong_amount', order };
  }
  const set = { 'payment.paymentId': paymentId, 'payment.amountPaid': amount, 'payment.paidAt': new Date(), 'payment.provider': provider };

  const paid = await Order.findOneAndUpdate({ _id: orderId, status: { $in: OPEN } }, { status: 'paid', ...set }, { returnDocument: 'after' });
  if (paid) { await sold(paid); return { result: 'paid', order: paid }; }

  // Money arrived after the order was closed. Claim it first, then see whether stock is still there.
  const late = await Order.findOneAndUpdate({ _id: orderId, status: { $in: ['expired', 'cancelled'] }, 'payment.paymentId': null }, { status: 'paid_no_stock', ...set }, { returnDocument: 'after' });
  if (late) {
    if (await reserve(late.product, late.variantId, late.qty)) {
      await sold(late);
      late.status = 'paid';
      await late.save();
      return { result: 'paid', order: late };
    }
    await Conversation.updateOne({ _id: late.conversation }, { needsHuman: true, needsReason: `Order #${late.number}: paid late and stock is gone. Return the money or offer another item.` });
    return { result: 'no_stock', order: late };
  }

  const now = await Order.findById(orderId);
  if (now.payment.paymentId && paymentId && now.payment.paymentId !== paymentId) {
    await Conversation.updateOne({ _id: now.conversation }, { needsHuman: true, needsReason: `Order #${now.number}: paid twice (${paymentId}). Return one payment.` });
    return { result: 'paid_twice', order: now };
  }
  return { result: 'already', order: now };
}
