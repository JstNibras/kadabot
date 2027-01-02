import { Router } from 'express';
import express from 'express';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { Order } from '../models.js';
import { rupees } from '../services/util.js';
import { demoKey } from '../services/payments.js';
import { paymentArrived, paymentFailed } from '../services/bot.js';

export const pub = Router();

// ---------- Demo payment page ----------
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (body) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Demo payment</title>
<style>body{font:16px/1.5 system-ui,sans-serif;background:#f3f5f2;color:#17241d;margin:0;display:grid;place-items:center;min-height:100vh}main{background:#fff;border:1px solid #d9e0da;border-radius:14px;padding:28px;width:min(340px,86vw)}b{font-size:30px;display:block;margin:4px 0 18px}button{font:600 16px system-ui;width:100%;padding:13px;border-radius:10px;border:1px solid #0f6b4a;margin-top:10px;cursor:pointer;background:#fff;color:#0f6b4a}button.go{background:#0f6b4a;color:#fff}small{color:#5a6b61}</style><main>${body}</main></html>`;
async function demoOrder(req, res) {
  const given = Buffer.from(String(req.query.k || ''));
  const want = Buffer.from(demoKey(req.params.id));
  const ok = config.demo && /^[a-f\d]{24}$/i.test(req.params.id) && given.length === want.length && crypto.timingSafeEqual(given, want);
  const order = ok && (await Order.findOne({ _id: req.params.id, 'payment.provider': 'demo' }));
  if (!order) res.status(404).send(page('This payment page does not exist.'));
  return order;
}
pub.get('/pay/:id', async (req, res) => {
  const o = await demoOrder(req, res);
  if (!o) return;
  if (o.status !== 'awaiting_payment') return res.send(page(`Order #${o.number}<br>This payment is closed. Go back to the chat.`));
  res.send(page(`<small>Demo payment. No real money.</small><br>Order #${o.number}: ${esc(o.productName)} (${esc(o.variantLabel)})<b>${rupees(o.total)}</b><form method="post"><button class="go" name="do" value="pay">Pay</button><button name="do" value="fail">Make payment fail</button></form>`));
});
pub.post('/pay/:id', express.urlencoded({ extended: false }), async (req, res) => {
  const o = await demoOrder(req, res);
  if (!o) return;
  if (req.body.do === 'fail') { await paymentFailed(o); return res.send(page('Payment failed (demo). Go back to the chat.')); }
  const result = await paymentArrived(o, { paymentId: `demo_${o._id}`, amount: o.total, provider: 'demo' });
  res.send(page(result === 'no_stock' ? 'Paid, but the item is sold out. See the chat.' : 'Payment successful ✅ Go back to the chat.'));
});
