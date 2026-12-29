import crypto from 'node:crypto';
import { config } from '../config.js';

const key = crypto.createHash('sha256').update(config.encryptionKey).digest();

export function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}
export function decrypt(value) {
  if (!value) return '';
  const [iv, tag, data] = value.split('.').map((s) => Buffer.from(s, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
}

export function hmacOk(rawBody, secret, given) {
  if (!secret || !given || !rawBody) return false;
  const want = Buffer.from(crypto.createHmac('sha256', secret).update(rawBody).digest('hex'));
  const got = Buffer.from(String(given).replace(/^sha256=/, ''));
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

// Runs jobs for the same key one after another. Enough for one server process;
// with several processes move this to Redis.
const tails = new Map();
export function withLock(name, fn) {
  const run = (tails.get(name) || Promise.resolve()).then(fn);
  const tail = run.catch(() => {});
  tails.set(name, tail);
  tail.then(() => tails.get(name) === tail && tails.delete(name));
  return run;
}

export const rupees = (paise) => '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const minutes = (n) => new Date(Date.now() + n * 60_000);
export const days = (n) => new Date(Date.now() + n * 86_400_000);
