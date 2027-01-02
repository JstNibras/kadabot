import { Message, Shop, SHOP_SECRETS } from '../models.js';

/** Instagram and WhatsApp are added here. The test chat ('sim') needs no outside service. */
export const channels = {};
const DAY = 86_400_000;
export const windowOpen = (conv) => conv.channel === 'sim' || (conv.lastInboundAt && Date.now() - conv.lastInboundAt.getTime() < DAY - 60_000);
export const optionLimit = (channel) => channels[channel]?.limits.options ?? 13;

// Call only while holding the conversation lock. Returns the saved message; check .error.
export async function send(conv, { from = 'bot', text, options = [], link, listLabel }) {
  let error;
  let ids = [];
  if (!windowOpen(conv)) {
    error = 'More than 24 hours since the customer last wrote. Meta does not allow this message.';
  } else if (channels[conv.channel]) {
    try {
      const shop = await Shop.findById(conv.shop).select(SHOP_SECRETS);
      ids = await channels[conv.channel].send(shop, conv.customerId, { text, options, listLabel });
    } catch (e) {
      error = e.message;
      if (e.status === 401 || e.status === 190) await Shop.updateOne({ _id: conv.shop }, { [`${conv.channel}.error`]: 'Connection lost. Connect again in Settings.' });
      console.error(`[send ${conv.channel}]`, e.message);
    }
  }
  const saved = await Message.create({ shop: conv.shop, conversation: conv._id, from, text, options, link, externalId: ids.at(-1), error });
  // Long texts are sent in parts. Remember every id so their echoes are not mistaken for the owner typing.
  for (const id of ids.slice(0, -1)) sentParts.add(id);
  conv.lastMessageAt = new Date();
  conv.lastText = text.slice(0, 120);
  await conv.save();
  return saved;
}
export const sentParts = new Set();
