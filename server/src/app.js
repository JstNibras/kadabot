import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { ZodError } from 'zod';
import { config } from './config.js';
import { pub } from './routes/public.js';
import { auth, requireUser, requireShop } from './routes/auth.js';
import { shop } from './routes/shop.js';

export const app = express();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: { directives: { 'img-src': ["'self'", 'data:', 'https:'], 'upgrade-insecure-requests': config.publicUrl.startsWith('https') ? [] : null } } }));
app.use(pub); // before the JSON parser: webhook signatures will need the raw body
app.use(cookieParser());
app.use(express.json({ limit: '200kb' }));

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', auth);
app.get('/api/who', requireUser, (req, res) => res.json({ email: req.user.email, role: req.user.role, hasShop: Boolean(req.user.shop) }));
app.use('/api', requireUser, requireShop, shop);

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof ZodError) return res.status(400).json({ error: err.issues[0].message, field: err.issues[0].path.join('.') });
  const status = err.status >= 400 && err.status < 500 && err.status !== 401 ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Something went wrong. Try again.' : err.message });
});
