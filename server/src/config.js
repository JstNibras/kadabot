import 'dotenv/config';
import crypto from 'node:crypto';

const env = process.env;
const demo = env.DEMO_MODE === 'true';

function secret(name) {
  if (env[name]) return env[name];
  if (!demo) throw new Error(`${name} is missing in .env`);
  console.warn(`[config] ${name} is empty. Using a temporary one: logins and saved tokens stop working after a restart.`);
  return crypto.randomBytes(32).toString('hex');
}

export const config = {
  port: Number(env.PORT || 4000),
  mongoUrl: env.MONGO_URL || 'mongodb://127.0.0.1:27017/kadabot',
  publicUrl: (env.PUBLIC_URL || 'http://localhost:4000').replace(/\/$/, ''),
  clientUrl: (env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, ''),
  demo,
  jwtSecret: secret('JWT_SECRET'),
  encryptionKey: secret('ENCRYPTION_KEY'),
  ai: { key: env.ANTHROPIC_API_KEY || '', model: env.AI_MODEL || 'claude-haiku-5-5' },
  meta: {
    igAppId: env.IG_APP_ID || '',
    igAppSecret: env.IG_APP_SECRET || '',
    appSecret: env.META_APP_SECRET || '',
    verifyToken: env.META_VERIFY_TOKEN || '',
    version: env.GRAPH_VERSION || 'v26.0',
  },
  billing: {
    keyId: env.BILLING_RAZORPAY_KEY_ID || '',
    keySecret: env.BILLING_RAZORPAY_KEY_SECRET || '',
    webhookSecret: env.BILLING_RAZORPAY_WEBHOOK_SECRET || '',
  },
};

// Example prices. Change them after measuring real costs with pilot shops.
export const PLANS = {
  starter: { name: 'Starter', price: 99900, maxProducts: 100, channels: 1, razorpayPlanId: env.RAZORPAY_PLAN_STARTER || '' },
  growth: { name: 'Growth', price: 199900, maxProducts: 1000, channels: 2, razorpayPlanId: env.RAZORPAY_PLAN_GROWTH || '' },
};
export const TRIAL_DAYS = 14;
export const GRACE_DAYS = 3;

export const HOLD = {
  draftMin: 15, // size chosen, waiting for the address
  linkMin: 17, // Razorpay needs expire_by to be more than 15 minutes away
  payMin: 20, // stock is kept a little longer than the link, so a last-second payment still fits
  remindAfterMin: 8,
};
