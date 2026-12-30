import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config, TRIAL_DAYS } from '../config.js';
import { User, Shop } from '../models.js';
import { days } from '../services/util.js';

const secure = config.publicUrl.startsWith('https');
const cookie = { httpOnly: true, sameSite: 'lax', secure, maxAge: 7 * 86_400_000 };
const setLogin = (res, user) => res.cookie('kb', jwt.sign({ uid: user._id }, config.jwtSecret, { expiresIn: '7d' }), cookie);
const dummy = bcrypt.hashSync('no-such-user', 10);

export async function requireUser(req, res, next) {
  try {
    const { uid } = jwt.verify(req.cookies.kb || '', config.jwtSecret, { algorithms: ['HS256'] });
    req.user = uid && (await User.findById(uid));
  } catch { /* not logged in */ }
  if (!req.user) return res.status(401).json({ error: 'Please log in' });
  next();
}
export async function requireShop(req, res, next) {
  req.shop = req.user.shop && (await Shop.findById(req.user.shop));
  if (!req.shop) return res.status(403).json({ error: 'No shop for this login' });
  next();
}
export const requirePlatform = (req, res, next) => (req.user.role === 'platform' ? next() : res.status(403).json({ error: 'Not allowed' }));

const limit = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many tries. Wait 15 minutes.' } });
const creds = z.object({ email: z.email().max(200).transform((s) => s.toLowerCase()), password: z.string().min(8, 'Password needs at least 8 characters').max(72) });

export const auth = Router();
auth.post('/signup', limit, async (req, res) => {
  const { email, password, shopName } = creds.extend({ shopName: z.string().trim().min(2, 'Enter the shop name').max(80) }).parse(req.body);
  if (await User.exists({ email })) return res.status(409).json({ error: 'This email already has an account' });
  const shop = await Shop.create({ name: shopName, payment: { mode: config.demo ? 'demo' : 'manual_upi' }, subscription: { plan: 'growth', status: 'trial', periodEnd: days(TRIAL_DAYS) } });
  try {
    const user = await User.create({ email, passwordHash: await bcrypt.hash(password, 11), shop: shop._id });
    setLogin(res, user);
    res.status(201).json({ ok: true });
  } catch (e) {
    await Shop.deleteOne({ _id: shop._id });
    if (e.code === 11000) return res.status(409).json({ error: 'This email already has an account' });
    throw e;
  }
});
auth.post('/login', limit, async (req, res) => {
  const { email, password } = creds.parse(req.body);
  const user = await User.findOne({ email }).select('+passwordHash');
  const ok = await bcrypt.compare(password, user?.passwordHash || dummy);
  if (!user || !ok) return res.status(401).json({ error: 'Wrong email or password' });
  setLogin(res, user);
  res.json({ ok: true });
});
auth.post('/logout', (req, res) => { res.clearCookie('kb', { ...cookie, maxAge: undefined }); res.json({ ok: true }); });
