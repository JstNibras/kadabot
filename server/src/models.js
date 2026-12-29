import mongoose from 'mongoose';
const { Schema, model } = mongoose;
const ref = (name) => ({ type: Schema.Types.ObjectId, ref: name });
const shopRef = { ...ref('Shop'), required: true, index: true };

const shopSchema = new Schema({
  name: { type: String, required: true },
  language: { type: String, enum: ['manglish', 'ml', 'en', 'auto'], default: 'auto' },
  // Facts the bot may use to answer general questions.
  info: { delivery: String, returns: String, location: String, hours: String },
  faqs: [{ q: String, a: String }],
  shippingFee: { type: Number, default: 0 }, // paise
  lowStockAt: { type: Number, default: 2 },
  botOn: { type: Boolean, default: true },
  payment: {
    mode: { type: String, enum: ['demo', 'manual_upi', 'razorpay'], default: 'manual_upi' },
    upiId: String,
    razorpayKeyId: String,
    razorpayKeySecret: { type: String, select: false }, // encrypted
    razorpayWebhookSecret: { type: String, select: false }, // encrypted
  },
  instagram: { userId: { type: String }, username: String, token: { type: String, select: false }, tokenExpiresAt: Date, error: String },
  whatsapp: { phoneNumberId: { type: String }, displayNumber: String, token: { type: String, select: false }, error: String },
  subscription: {
    plan: { type: String, default: 'growth' },
    status: { type: String, enum: ['trial', 'active', 'past_due', 'cancelled'], default: 'trial' },
    periodEnd: Date,
    razorpaySubId: String,
  },
  orderSeq: { type: Number, default: 1000 },
}, { timestamps: true });
// One Instagram account or WhatsApp number can belong to only one shop.
shopSchema.index({ 'instagram.userId': 1 }, { unique: true, partialFilterExpression: { 'instagram.userId': { $type: 'string' } } });
shopSchema.index({ 'whatsapp.phoneNumberId': 1 }, { unique: true, partialFilterExpression: { 'whatsapp.phoneNumberId': { $type: 'string' } } });

const userSchema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['owner', 'platform'], default: 'owner' },
  shop: ref('Shop'),
}, { timestamps: true });

export const Shop = model('Shop', shopSchema);
export const User = model('User', userSchema);
export const SHOP_SECRETS = '+payment.razorpayKeySecret +payment.razorpayWebhookSecret +instagram.token +whatsapp.token';
