import { Product, Order, Shop } from '../models.js';
import { HOLD } from '../config.js';
import { minutes } from './util.js';

export const OPEN = ['draft', 'awaiting_payment', 'payment_review'];

const variantFilter = (productId, variantId, extra = {}) => ({ _id: productId, variants: { $elemMatch: { _id: variantId, ...extra } } });

// One atomic update: when two customers want the last pair, only one update matches.
export async function reserve(productId, variantId, qty) {
  const r = await Product.updateOne(variantFilter(productId, variantId, { available: { $gte: qty } }), { $inc: { 'variants.$.available': -qty, 'variants.$.reserved': qty } });
  return r.modifiedCount === 1;
}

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
