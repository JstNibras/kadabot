import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { ZodError } from 'zod';
import { auth } from './routes/auth.js';

export const app = express();
app.set('trust proxy', 1);
app.use(helmet());
app.use(cookieParser());
app.use(express.json({ limit: '200kb' }));

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', auth);

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof ZodError) return res.status(400).json({ error: err.issues[0].message, field: err.issues[0].path.join('.') });
  const status = err.status >= 400 && err.status < 500 && err.status !== 401 ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Something went wrong. Try again.' : err.message });
});
