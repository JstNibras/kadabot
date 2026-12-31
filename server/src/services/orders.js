import { Product } from '../models.js';

const variantFilter = (productId, variantId, extra = {}) => ({ _id: productId, variants: { $elemMatch: { _id: variantId, ...extra } } });

// One atomic update: when two customers want the last pair, only one update matches.
export async function reserve(productId, variantId, qty) {
  const r = await Product.updateOne(variantFilter(productId, variantId, { available: { $gte: qty } }), { $inc: { 'variants.$.available': -qty, 'variants.$.reserved': qty } });
  return r.modifiedCount === 1;
}
