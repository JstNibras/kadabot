// Understanding without AI. Handles the common messages instantly and for free.
const norm = (s) => s.toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{M}\p{N}.]+/gu, ' ').trim();
export const tokens = (s) => norm(s).split(' ').map((t) => t.replace(/^\.+|\.+$/g, '')).filter(Boolean);

const RULES = [
  ['human', /\b(human|agent|owner|customer care|real person|talk to|aalodu|aalod|samsarikk\w*)\b|ആളോട്|ഉടമ|സംസാരിക്കണം/i],
  ['money_debited', /\b(debited|deducted)\b|\b(paisa|money|amount|cash)\b.*\b(poyi|cut|gone|pidich\w*)\b|(പണം|പൈസ).*പോയി/i],
  ['payment_failed', /\b(payment|pay|link|gpay|upi|phonepe)\b.*\b(fail\w*|problem|issue|error|expired?|patt?unn?illa|pattiyilla|nadakk\w*|aay?illa|aakunn?illa|not working|open aa\w*)\b|(പേയ്മെന്റ്|പേയ്‌മെന്റ്|payment|link|ലിങ്ക്).*(പറ്റുന്നില്ല|ആയില്ല|ആകുന്നില്ല|ഫെയിൽ|fail|നടക്കുന്നില്ല)/i],
  ['paid', /^\s*(paid|done|payment (done|cheythu|aayi|kazhinju)|pay cheythu|paid cheythu|ayachu|ayachittundu|paisa ayachu)\b|^\s*((പണം|പൈസ) )?(അയച്ചു|അടച്ചു|അയച്ചിട്ടുണ്ട്)/i],
  ['cancel', /\b(cancel|venda|vendaa)\b|വേണ്ട(?![\p{L}\p{M}])|ക്യാൻസൽ|റദ്ദാക്ക/iu],
  ['order_status', /\b(track\w*|order status|where is my)\b|\b(order|parcel|sadhanam)\b.*\b(status|evide|eppo\w*|when|ayacho|ayachille|kittiyilla|vannilla)\b|(ഓർഡർ|order|parcel|പാഴ്സൽ|സാധനം).*(എവിടെ|എപ്പോ|കിട്ടിയില്ല|വന്നില്ല|എത്തിയില്ല|status)/i],
  ['returns', /\b(return|exchange|refund|replace\w*)\b|മാറ്റി|മാറ്റാ|റിട്ടേൺ|തിരിച്ചു?\s*(തര|എടു)|എക്സ്ചേഞ്ച്/i],
  ['delivery', /\b(delivery|deliver|shipping|courier|cod|cash on delivery|ethra divasam|eppo(?:l|zha)? kittum|enn?u kittum)\b|ഡെലിവറി|എത്ര ദിവസം|എപ്പോൾ കിട്ടും|എപ്പോ കിട്ടും|കൊറിയർ/i],
  ['location', /\b(location|shop evide|kada evide|where is (the|your) shop|where are you located|shop evideya\w*|kada evideya\w*|sthalam evide\w*)\b|^\s*(ningal|shop|kada)?\s*evide(ya|yaa|yanu|yaanu)?[\s?]*$|(കട|ഷോപ്പ്|സ്ഥലം) എവിടെ|ലൊക്കേഷൻ/i],
  ['hours', /\b(open|timing|closing|samayam)\b|സമയം/i],
  ['greeting', /^\s*(hi+|hello|hai+|hey+|helo|namaskaram|ഹായ്|നമസ്കാരം|good (morning|evening|afternoon)|ഹലോ|ഹേയ്|സുപ്രഭാതം|assalamu alaikum)(\s+(chetta|chechi|bro|da|sir|madam|there|dear|ikka|ചേട്ടാ|ചേച്ചി|bot))?[\s!.,👋😊🙏]*$/iu],
  ['thanks', /^\s*(thanks?( you)?|thank u|tnx|ok(ay)?|nandi|sheri|sari|നന്ദി|ശരി|ഓക്കെ|താങ്ക്സ്|👍|🙏)(\s+(chetta|chechi|bro|da|sir|madam|bot|ചേട്ടാ|ചേച്ചി))?[\s!.👍🙏❤️😊]*$/iu],
];
export function ruleIntent(text) {
  return RULES.find(([, re]) => re.test(text))?.[0] || null;
}

// Words that mean the same thing, so "ചെരുപ്പ് ഉണ്ടോ" finds a product called "Leather Sandal".
const SAME = [
  ['shoe', 'shoes', 'shoos', 'ഷൂ', 'ഷൂസ്'], ['sneaker', 'sneakers', 'സ്നീക്കർ'], ['sandal', 'sandals', 'chappal', 'cheruppu', 'cherupp', 'slipper', 'slippers', 'ചെരുപ്പ്', 'ചെരിപ്പ്', 'സാൻഡൽ'],
  ['shirt', 'shirts', 'ഷർട്ട്'], ['tshirt', 'tshirts', 'tee', 'tees', 'ടീഷർട്ട്', 'ടിഷർട്ട്'], ['dress', 'dresses', 'uduppu', 'ഡ്രസ്', 'ഡ്രസ്സ്', 'ഉടുപ്പ്'], ['saree', 'sarees', 'സാരി'], ['churidar', 'chudidar', 'ചുരിദാർ'], ['kurti', 'kurta', 'കുർത്തി', 'കുർത്ത'],
  ['pants', 'pant', 'jeans', 'പാന്റ്', 'ജീൻസ്'], ['mundu', 'മുണ്ട്'], ['bag', 'bags', 'ബാഗ്'], ['watch', 'watches', 'വാച്ച്'], ['ring', 'mothiram', 'മോതിരം'], ['necklace', 'chain', 'mala', 'മാല'], ['earring', 'earrings', 'kammal', 'കമ്മൽ'], ['bangle', 'bangles', 'vala', 'വള'],
  ['black', 'karuppu', 'karutha', 'കറുപ്പ്', 'കറുത്ത', 'ബ്ലാക്ക്'], ['white', 'vella', 'velutha', 'വെള്ള', 'വെളുത്ത', 'വൈറ്റ്'], ['red', 'chuvappu', 'chuvanna', 'ചുവപ്പ്', 'ചുവന്ന'], ['blue', 'neela', 'നീല'], ['green', 'pacha', 'പച്ച'], ['yellow', 'manja', 'മഞ്ഞ'], ['brown', 'തവിട്ട്', 'ബ്രൗൺ'],
].map((g) => new Set(g));
const same = (word) => { const g = SAME.find((x) => x.has(word)); return g ? [word, ...g] : [word]; };

const STOP = new Set('is this available do you have the a an in of for size rate price how much what undo undallo indo undoo ethra etra vila venam veno vendi ee ith ithu ithinte athu aa oru njan enikku enikk stock und please pls bro chetta chechi sir can i get want need buy order cheyyanam cheyyam ഉണ്ടോ ഉണ്ട് ഇത് ഈ വില വിലയെത്ര എത്ര എത്രയാ എത്രയാണ് വേണം ഒരു എനിക്ക് stockundo ondo onde und unde venamayirunnu kittumo tharamo parayamo collection kaanikku kaanikkamo show me your any stockil shop ano aano aanu model colour color'.split(' '));

export function findProducts(text, products) {
  const want = tokens(text).filter((t) => !STOP.has(t) && t.length > 1);
  if (!want.length) return [];
  const scored = products.map((p) => {
    const name = tokens(p.name);
    const all = new Set([...name, ...(p.keywords || []).flatMap(tokens)]);
    const hits = want.filter((t) => same(t).some((s) => all.has(s)) || (t.length > 3 && [...all].some((x) => x.length > 3 && (x.startsWith(t) || t.startsWith(x)))));
    // Matching the whole name beats matching a single common word.
    return { p, score: hits.length + (name.every((n) => want.includes(n)) ? 0.5 : 0) };
  }).filter((x) => x.score >= 1);
  const top = Math.max(0, ...scored.map((x) => x.score));
  return scored.filter((x) => x.score === top).map((x) => x.p);
}

const oneLetterOff = (a, b) => {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y;
};
/** Spelling mistakes ("runer", "sandel"). Only good enough to ask "did you mean this?", never to assume it. */
export function findSimilar(text, products) {
  const want = tokens(text).filter((t) => !STOP.has(t) && t.length >= 5);
  return products.filter((p) => [...tokens(p.name), ...(p.keywords || []).flatMap(tokens)].some((n) => n.length >= 5 && want.some((t) => t !== n && oneLetterOff(t, n))));
}

/** { exact } one clear variant, { some } several possible, { missing } a named size that does not exist. */
export function findVariant(text, product, choosing = false) {
  const said = new Set(tokens(text).flatMap(same));
  const parts = (v) => tokens(v.label);
  const full = product.variants.filter((v) => parts(v).every((t) => said.has(t)));
  if (full.length === 1) return { exact: full[0] };
  if (full.length > 1) {
    const most = Math.max(...full.map((v) => parts(v).length));
    const best = full.filter((v) => parts(v).length === most);
    return best.length === 1 ? { exact: best[0] } : { some: best };
  }
  // Words shared by every variant (or by the product name) say nothing about which one is wanted.
  const nameWords = new Set(tokens(product.name));
  const some = product.variants.filter((v) => parts(v).some((t) => said.has(t) && !nameWords.has(t)));
  if (some.length === 1) return { exact: some[0] };
  if (some.length) return { some };
  const named = text.match(/\bsize\s*[:-]?\s*(\d{1,3}(?:\.\d)?|xxs|xs|s|m|l|xl|xxl|xxxl|\dxl)\b/i)?.[1] || (choosing && text.trim().match(/^(\d{1,2}(?:\.\d)?|xxs|xs|s|m|l|xl|xxl|xxxl|\dxl)\b/i)?.[1]);
  return named ? { missing: named.toUpperCase() } : {};
}

const LABEL = /^\s*(name|peru|per|address|addr|pin ?code|pin|phone|mobile|mob|ph|number|no|പേര്|വിലാസം|ഫോൺ)\s*[:=-]\s*/i;
export function parseContact(text, old = {}) {
  const c = { name: old.name, phone: old.phone, address: old.address, pincode: old.pincode };
  let rest = text;
  const phone = rest.match(/(?<!\d)(?:\+?91[\s-]?|0)?([6-9]\d{4}[\s-]?\d{5})(?!\d)/);
  if (phone) { c.phone = phone[1].replace(/\D/g, ''); rest = rest.replace(phone[0], '\n'); }
  const pin = rest.match(/(?<!\d)([1-9]\d{2}\s?\d{3})(?!\d)/);
  if (pin) { c.pincode = pin[1].replace(/\s/g, ''); rest = rest.replace(pin[0], '\n'); }

  const plain = [];
  for (const line of rest.split('\n')) {
    const label = line.match(LABEL)?.[1]?.toLowerCase();
    const value = line.replace(LABEL, '').trim().replace(/^[,.\s-]+|[,\s-]+$/g, '');
    if (/^(name|peru|per|പേര്)$/.test(label || '') && value) c.name = value;
    else if (/^(address|addr|വിലാസം)$/.test(label || '') && value) c.address = value;
    else if (value && !/^(pin ?code|pin|phone|mobile|mob|ph|number|no|kerala)?[:.\s-]*$/i.test(value)) plain.push(value.replace(/[\s,]*\b(pin ?code|pin|phone|mobile|mob|ph|number)\b[\s:.-]*$/i, ''));
  }
  let pieces = plain.join(', ').split(',').map((s) => s.trim()).filter(Boolean);
  const nameLike = (s) => s.length >= 2 && !/\d/.test(s) && s.split(/\s+/).length <= 4;
  if (!c.name && pieces.length && nameLike(pieces[0])) c.name = pieces.shift();
  if (pieces.length) {
    const more = pieces.join(', ');
    // A short extra line completes the address already given; a long one replaces it.
    if (!c.address) c.address = more;
    else if (!plain.length || more.length < 8) c.address = `${c.address}, ${more}`;
    else if (!old.address) c.address = `${c.address}, ${more}`;
    else c.address = more;
  }
  const missing = [];
  if (!c.name) missing.push('name');
  if (!c.address || c.address.length < 8) missing.push('address');
  if (!c.pincode) missing.push('pincode');
  if (!c.phone) missing.push('phone');
  return { contact: c, missing, found: Boolean(phone || pin) };
}
