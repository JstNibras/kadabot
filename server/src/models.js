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

const variantSchema = new Schema({
  label: { type: String, required: true }, // "8", "M / Black", "Free size"
  available: { type: Number, default: 0, min: 0 },
  reserved: { type: Number, default: 0 },
});
const productSchema = new Schema({
  shop: shopRef,
  name: { type: String, required: true },
  price: { type: Number, required: true }, // paise
  description: String,
  imageUrl: String,
  keywords: [String],
  optionName: { type: String, default: 'Size' },
  variants: [variantSchema],
  igMediaIds: [String], // Instagram posts and reels that show this product
  active: { type: Boolean, default: true },
}, { timestamps: true });
productSchema.index({ shop: 1, igMediaIds: 1 });

const conversationSchema = new Schema({
  shop: shopRef,
  channel: { type: String, enum: ['instagram', 'whatsapp', 'sim'], required: true },
  customerId: { type: String, required: true },
  customerName: String,
  mode: { type: String, enum: ['bot', 'human'], default: 'bot' },
  needsHuman: { type: Boolean, default: false },
  needsReason: String,
  lang: String,
  step: { type: String, enum: ['idle', 'choose', 'address', 'pay'], default: 'idle' },
  product: ref('Product'),
  order: ref('Order'),
  contact: { name: String, phone: String, address: String, pincode: String },
  misses: { type: Number, default: 0 },
  rude: { type: Number, default: 0 }, // rude messages in a row
  greeted: { type: Boolean, default: false },
  lastInboundAt: Date,
  lastMessageAt: Date,
  lastText: String,
}, { timestamps: true });
conversationSchema.index({ shop: 1, channel: 1, customerId: 1 }, { unique: true });
conversationSchema.index({ shop: 1, lastMessageAt: -1 });

const messageSchema = new Schema({
  shop: shopRef,
  conversation: { ...ref('Conversation'), required: true, index: true },
  from: { type: String, enum: ['customer', 'bot', 'human'], required: true },
  text: String,
  options: [{ _id: false, title: String, payload: String }],
  link: String,
  externalId: String,
  error: String,
}, { timestamps: true });
messageSchema.index({ shop: 1, externalId: 1 }, { unique: true, partialFilterExpression: { externalId: { $type: 'string' } } });

export const ORDER_STATUS = ['draft', 'awaiting_payment', 'payment_review', 'paid', 'packed', 'shipped', 'delivered', 'expired', 'cancelled', 'paid_no_stock'];
const orderSchema = new Schema({
  shop: shopRef,
  conversation: ref('Conversation'),
  number: { type: Number, required: true },
  isTest: { type: Boolean, default: false },
  channel: String,
  product: ref('Product'),
  productName: String,
  variantId: Schema.Types.ObjectId,
  variantLabel: String,
  qty: { type: Number, default: 1 },
  price: Number,
  shippingFee: { type: Number, default: 0 },
  total: Number,
  status: { type: String, enum: ORDER_STATUS, default: 'draft' },
  holdUntil: Date,
  remindedAt: Date,
  contact: { name: String, phone: String, address: String, pincode: String },
  payment: { provider: String, linkId: { type: String }, url: String, paymentId: String, amountPaid: Number, paidAt: Date, attempts: { type: Number, default: 0 } },
  tracking: String,
}, { timestamps: true });
orderSchema.index({ shop: 1, number: 1 }, { unique: true });
orderSchema.index({ status: 1, holdUntil: 1 });
orderSchema.index({ 'payment.linkId': 1 });

// What customers asked for: feeds the reports.
const eventSchema = new Schema({
  shop: shopRef,
  type: { type: String, enum: ['asked_product', 'chose_variant', 'sold_out', 'not_understood'], required: true },
  conversation: ref('Conversation'),
  product: ref('Product'),
  label: String,
  text: String,
}, { timestamps: true });

const waitSchema = new Schema({
  shop: shopRef, conversation: ref('Conversation'), product: ref('Product'),
  variantId: Schema.Types.ObjectId, label: String,
  status: { type: String, enum: ['waiting', 'notified', 'window_closed'], default: 'waiting' },
}, { timestamps: true });
waitSchema.index({ conversation: 1, variantId: 1 }, { unique: true });

const unknownPostSchema = new Schema({ shop: shopRef, mediaId: String, title: String, url: String, count: { type: Number, default: 1 }, resolved: { type: Boolean, default: false } }, { timestamps: true });
unknownPostSchema.index({ shop: 1, mediaId: 1 }, { unique: true });

// Webhooks are saved first and processed after, so a crash does not lose a customer message.
const inboxSchema = new Schema({
  source: { type: String, enum: ['instagram', 'whatsapp'] }, body: Schema.Types.Mixed,
  status: { type: String, enum: ['new', 'working', 'done', 'failed'], default: 'new', index: true },
  tries: { type: Number, default: 0 }, error: String,
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 7 },
  startedAt: Date,
});

export const Shop = model('Shop', shopSchema);
export const User = model('User', userSchema);
export const Product = model('Product', productSchema);
export const Conversation = model('Conversation', conversationSchema);
export const Message = model('Message', messageSchema);
export const Order = model('Order', orderSchema);
export const Event = model('Event', eventSchema);
export const Wait = model('Wait', waitSchema);
export const UnknownPost = model('UnknownPost', unknownPostSchema);
export const Inbox = model('Inbox', inboxSchema);
export const SHOP_SECRETS = '+payment.razorpayKeySecret +payment.razorpayWebhookSecret +instagram.token +whatsapp.token';
