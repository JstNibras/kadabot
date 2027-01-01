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
