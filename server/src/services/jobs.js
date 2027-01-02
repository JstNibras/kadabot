import { Order, Conversation } from '../models.js';
import { HOLD } from '../config.js';
import { expireOrder, remind } from './bot.js';

const each = async (list, fn) => { for (const x of list) await fn(x).catch((e) => console.error('[job]', e.message)); };

export async function runJobs() {
  const now = Date.now();
  await each(await Order.find({ status: { $in: ['draft', 'awaiting_payment'] }, holdUntil: { $lte: new Date() } }).limit(200), expireOrder);
  await each(await Order.find({ status: 'awaiting_payment', remindedAt: null, holdUntil: { $gt: new Date(), $lte: new Date(now + (HOLD.payMin - HOLD.remindAfterMin) * 60_000) } }).limit(200), remind);
}

export async function runHourly() {
  // Give a chat back to the bot when nobody has written in it for 24 hours.
  await Conversation.updateMany({ mode: 'human', needsHuman: false, lastMessageAt: { $lt: new Date(Date.now() - 86_400_000) } }, { mode: 'bot', step: 'idle' });
}

export function startJobs() {
  let busy = false;
  const guard = (fn) => async () => { if (busy) return; busy = true; try { await fn(); } catch (e) { console.error('[jobs]', e); } finally { busy = false; } };
  setInterval(guard(runJobs), 20_000).unref();
  setInterval(guard(runHourly), 3_600_000).unref();
}
