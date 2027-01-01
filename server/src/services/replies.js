// Every sentence the bot says about price, stock, orders and payment is here.
// AI never writes these, so it cannot invent a price or promise stock.
import { rupees } from './util.js';

const T = {
  manglish: {
    greet: (d) => `Hai! 👋 ${d.shop}-ilekku swagatham. Njan ivideyulla automatic assistant aanu.\nEthu product aanu vendathu? Post share cheytholu, allenkil peru type cheytholu.`,
    intro: (d) => `(Njan ${d.shop}-nte automatic assistant aanu 🤖)`,
    available: (d) => `Undallo! ✅ ${d.name}\nVila: ${d.price}\nEthu ${d.option} aanu vendathu?`,
    single: (d) => `Undallo! ✅ ${d.name}\nVila: ${d.price}\nOrder cheyyatte?`,
    price: (d) => `${d.name}-nte vila ${d.price} aanu. Ethu ${d.option} aanu vendathu?`,
    allSold: (d) => `Sorry, ${d.name} ippol stock theernnu 😔 Stock varumbol ariyikkatte?`,
    variantSold: (d) => `Sorry, ${d.name} — ${d.label} ippol stock illa 😔`,
    otherOptions: (d) => `Bakkiyulla ${d.option} ithaanu:`,
    noSuchVariant: (d) => `${d.label} ithil illa. Ullathu ithaanu:`,
    pickProduct: () => `Ethaanu udheshichathu? Onnu select cheyyamo?`,
    unknownPost: () => `Aa post ethu product aanennu enikku manassilayilla. Product-nte peru type cheyyamo? Shop-ilum njan ariyichittundu.`,
    held: (d) => `${d.name} (${d.label}) ningalkkayi ${d.min} minute maattivechittundu ⏳\nTotal: ${d.total}${d.ship ? ` (delivery ${d.ship} ulpede)` : ''}\n\nDelivery-kku ithu ore message-il ayakkamo:\nPeru, full address, pincode, phone number`,
    useSaved: (d) => `Kazhinja thavanathe address-ilekku thanne ayakkatte?\n${d.address}`,
    needAddress: (d) => `Ithu koodi venam: ${d.missing}. Ayakkamo?`,
    pay: (d) => `Order #${d.no}\n${d.name} (${d.label})\nTotal: ${d.total}\n\nIvide pay cheyyu 👇 ${d.min} minute-inullil cheyyane.\n${d.url}`,
    payUpi: (d) => `Order #${d.no}\n${d.name} (${d.label})\nTotal: ${d.total}\n\nUPI ID: ${d.upi}\nEe ID-yilekku ${d.total} ayachittu "Paid" button amarthu. Shop check cheythu confirm cheyyum.`,
    remind: (d) => `Order #${d.no}-nte payment kittiyilla. Kurachu samayam koodi maattivekkum. Enthenkilum problem undo?`,
    paid: (d) => `Payment kitti ✅ Order #${d.no} confirm aayi!\n${d.name} (${d.label})\n${d.address}\nAyakkumbol ariyikkam. Nandi 🙏`,
    review: (d) => `Ok! Order #${d.no}-nte payment shop check cheyyukayanu. Confirm aayal ivide ariyikkam.`,
    notPaidYet: (d) => `Order #${d.no}-nte payment ithuvare kittiyathayi kaanunnilla. Account-il ninnu paisa poyittundenkil "Paisa poyi" amarthu. Shop nerittu check cheyyum. Veendum pay cheyyenda.`,
    debited: () => `Vishamikkenda. Shop-il ariyichittundu, avar payment check cheythu ivide marupadi tharum. Athuvare veendum pay cheyyenda.`,
    payTrouble: () => `Payment-inu enthu patti?`,
    newLink: () => `Puthiya link tharam.`,
    expired: (d) => `Order #${d.no}-nte samayam kazhinju, athukondu cancel aayi. Ippolum venamenkil veendum order cheyyam 👇`,
    cancelled: (d) => `Order #${d.no} cancel cheythu. Vere enthenkilum veno?`,
    cancelPaid: () => `Payment kazhinja order aayathukondu cancel cheyyan shop-inu maathrame pattu. Avare ariyichittundu.`,
    noOrder: () => `Ningalude perilulla order onnum kaanunnilla. Ethu product aanu vendathu?`,
    lateNoStock: (d) => `Order #${d.no}-nte payment kitti, pakshe athinullil stock theernnu poyi. Sorry! Shop ningale udane contact cheythu paisa thirichu tharunna karyam parayum.`,
    human: () => `Sari, shop-ile aalkku message ethichittundu. Avar ivide thanne marupadi tharum 🙏`,
    waitlist: (d) => `Sari! ${d.name} (${d.label}) stock vannal ariyikkam 🔔`,
    restocked: (d) => `Santhosha vaartha! ${d.name} (${d.label}) veendum stock vannu 🎉`,
    notUnderstood: () => `Sorry, enikku athu sheriyayi manassilayilla. Product-nte post share cheyyamo, allenkil peru type cheyyamo?`,
    thanks: () => `Santhosham 🙏 Vere enthenkilum venamenkil parayane!`,
    info: { delivery: 'Delivery', returns: 'Return / exchange', location: 'Shop location', hours: 'Samayam' },
    status: { draft: 'address kittaan kaathirikkunnu', awaiting_payment: 'payment kittaan kaathirikkunnu', payment_review: 'payment check cheyyunnu', paid: 'confirm aayi, pack cheyyum', packed: 'pack cheythu', shipped: 'ayachu', delivered: 'deliver cheythu', expired: 'samayam kazhinju cancel aayi', cancelled: 'cancel cheythu', paid_no_stock: 'shop ningale contact cheyyum' },
    statusLine: (d) => `Order #${d.no}: ${d.name} (${d.label})\nStatus: ${d.status}${d.tracking ? `\nTracking: ${d.tracking}` : ''}`,
    fields: { name: 'peru', phone: '10 digit phone number', address: 'full address', pincode: '6 digit pincode' },
    calm: () => `Budhimuttu undaayathil kshamikkanam 🙏`,
    abuse: [() => `Enthenkilum prashnam undaayo? Kaaryam paranjolu, njan sahayikkam 🙏`, () => `Deshyam manassilakunnu. Pakshe namukku mariyadayode samsarikkam 🙏 Shop-ile aalodu nerittu parayanamenkil thazhe amarthiyal mathi.`, () => `Ee reethiyil samsarichal enikku sahayikkan pattilla. Shop-ile aalkku ariyichittundu. Product-o order-o ullathanenkil eppol venamenkilum chodikkam.`],
    crisis: () => `Ithu kettappol vishamam thonnunnu. Ningal ottakkalla 🙏 Ippol thanne aduppamulla oralodu samsarikku, allenkil Tele-MANAS 14416-il vilikku (24 manikkoorum, free, Malayalam-ilum undu). Udane apakadam undenkil 112 vilikku.\nShop-ile aaleyum njan ariyichittundu.`,
    who: (d) => `Njan ${d.shop}-nte automatic assistant aanu 🤖 Manushyan alla. Stock, vila, order, delivery okke njan parayam. Aalodu samsarikkanamenkil athum aakam.`,
    how: () => `Sukham thanne 😊 Chodichathil santhosham! Ningalkkum sukhamalle? Enthaanu nokkunnathu?`,
    catalog: () => `Ippol stock ullathu ithokke aanu. Ethaanu kaanendathu?`,
    emptyCatalog: () => `Ippol stock-il onnum illa 😔 Puthiyathu varumbol ariyan shop-ine follow cheytholu.`,
    discount: () => `Kaanikkunna vila shop fix cheythathaanu, athil enikku kurakkan pattilla 🙏 Offer undonnu shop-ile aalodu chodikkanamenkil thazhe amarthu.`,
    payWays: { manual_upi: 'Google Pay, PhonePe, Paytm pole ethu UPI app vazhiyum pay cheyyam. Order cheyyumbol UPI ID njan tharam.', razorpay: 'UPI, card, net banking okke pattum. Order cheyyumbol payment link njan ivide tharam.', demo: 'Order cheyyumbol payment link njan ivide tharam.' },
    howToOrder: () => `Valare easy aanu:\n1. Product-nte post share cheyyu, allenkil peru type cheyyu\n2. Size select cheyyu\n3. Address ayakku\n4. Pay cheyyu. Confirm aayal ivide ariyikkam ✅`,
    complaint: () => `Angane sambhavichathil kshamikkanam 🙏 Shop-ile aalkku ippol thanne ariyichittundu, avar ivide marupadi tharum. Order number-um prashnathinte photo-yum undenkil ayachal vegam nokkan pattum.`,
    askShop: () => `Athu shop-ile aalodu chodichittu parayam. Ariyichittundu, avar ivide marupadi tharum 🙏`,
    here: () => `Njan ivide undu! Late aayenkil sorry 🙏 Enthaanu vendathu?`,
    love: () => `Haha, santhosham 😄 Pakshe njan oru bot alle! Shopping-inu njan koode undu.`,
    joke: () => `Oru cheruppu matte cheruppinodu paranju: "Nee illenkil njan verum ottakkaalan!" 😄\nIni shopping aayalo?`,
    bye: () => `Sari, veendum kaanam! 👋 Enthenkilum venamenkil eppolum message ayakkam.`,
    later: () => `Dhaaralam samayam eduttholu 😊 Theerumanichal ivide paranjal mathi.`,
    compliment: () => `Valare nandi! 😊 Kettappol santhosham. Vere enthenkilum sahayam veno?`,
    laugh: () => `😄 Enthenkilum sahayam veno?`,
    offTopic: () => `Athil enikku valiya pidiyilla 😅 Pakshe ee shop-ile product, vila, order, delivery ellam njan parayam. Enthaanu vendathu?`,
    didYouMean: () => `Ithaano udheshichathu?`,
    pendingAddress: (d) => `(Order #${d.no} complete aakkan peru, address, pincode, phone number ayakkane.)`,
    pendingPay: (d) => `(Order #${d.no}-nte payment baaki undu.)`,
    btn: { catalog: 'Products kaanikku', order: 'Order cheyyam', notify: 'Ariyikku 🔔', human: 'Aalodu samsarikkanam', paid: 'Paid ✅', debited: 'Paisa poyi', failed: 'Payment fail aayi', retry: 'Puthiya link', cancel: 'Cancel', more: 'Bakki kaanikku', yes: 'Athe', change: 'Address maattanam' },
    list: 'Select cheyyu',
  },
};

export const words = (lang) => T[lang] || T.manglish;
export const languages = Object.keys(T);

export function addressLines(c) {
  return [c?.name, c?.address, c?.pincode && `PIN ${c.pincode}`, c?.phone && `Ph ${c.phone}`].filter(Boolean).join('\n');
}
export { rupees };
