// Every Shiv Hardware app's icon, in the Signs language (DESIGN.md): a blue
// square, one white sign for what the app does. Square corners, no gradients,
// no shadows. `node scripts/make-app-icons.mjs` writes each app's icon.svg and
// its PNGs from here, so this file is the one place an icon is drawn.
//
// Each drawing sits in a 100 x 100 square, the sign inside 16..84.

const BLUE = '#0054b4'
const W = '#ffffff'
const svg = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">\n  <rect width="100" height="100" fill="${BLUE}"/>\n${body.trim().replace(/^\s*/gm, '  ')}\n</svg>\n`

export const ICONS = {
  // The panel on the shop PC: a screen with its side list.
  panel: svg(`
    <!-- The shop PC's screen, its side list and rows. -->
    <path d="M16 22 H84 V68 H16 Z M21 27 V63 H79 V27 Z" fill="${W}" fill-rule="evenodd"/>
    <rect x="26" y="32" width="9" height="26" fill="${W}"/>
    <rect x="40" y="33" width="33" height="5" fill="${W}"/>
    <rect x="40" y="43" width="33" height="5" fill="${W}"/>
    <rect x="40" y="53" width="22" height="5" fill="${W}"/>
    <rect x="45" y="68" width="10" height="9" fill="${W}"/>
    <rect x="32" y="77" width="36" height="5" fill="${W}"/>
  `),
  // Quotations and guarantee cards: a page with its corner folded and a seal.
  counter: svg(`
    <!-- A quotation page, corner folded, with the guarantee seal. -->
    <path d="M24 16 H62 L78 32 V84 H24 Z" fill="${W}"/>
    <path d="M62 16 V32 H78" fill="none" stroke="${BLUE}" stroke-width="3.5"/>
    <rect x="31" y="30" width="24" height="4.5" fill="${BLUE}"/>
    <rect x="31" y="40" width="36" height="4.5" fill="${BLUE}"/>
    <rect x="31" y="50" width="36" height="4.5" fill="${BLUE}"/>
    <circle cx="61" cy="69" r="9" fill="none" stroke="${BLUE}" stroke-width="4.5"/>
  `),
  // A sale bill from the phone: a till slip with a torn foot.
  bill: svg(`
    <!-- A sale slip with its torn foot, the total ruled off. -->
    <path d="M28 16 H72 V80 L66.5 74 L61 80 L55.5 74 L50 80 L44.5 74 L39 80 L33.5 74 L28 80 Z" fill="${W}"/>
    <rect x="35" y="26" width="30" height="4.5" fill="${BLUE}"/>
    <rect x="35" y="36" width="30" height="4.5" fill="${BLUE}"/>
    <rect x="35" y="46" width="20" height="4.5" fill="${BLUE}"/>
    <rect x="35" y="58" width="30" height="6" fill="${BLUE}"/>
  `),
  // The cash register: the rupee sign.
  cash: svg(`
    <!-- The rupee sign. -->
    <path d="M28 21 H72 M28 36 H72 M28 21 H42 C62 21 62 51 42 51 H32 L62 81" fill="none" stroke="${W}" stroke-width="8" stroke-linejoin="miter"/>
  `),
  // The accounts: an open account book.
  khata: svg(`
    <!-- An open account book, its pages ruled. -->
    <path d="M16 26 L47 31 V80 L16 75 Z" fill="${W}"/>
    <path d="M84 26 L53 31 V80 L84 75 Z" fill="${W}"/>
    <path d="M22 40 L41 43 M22 50 L41 53 M22 60 L41 63 M78 40 L59 43 M78 50 L59 53 M78 60 L59 63" stroke="${BLUE}" stroke-width="4"/>
  `),
  // Gopal and Bandhu's workshop: a hammer.
  workshop: svg(`
    <!-- A claw hammer, head up. -->
    <path d="M20 18 H33 V22 H60 C70 22 79 27 84 38 C77 34 70 33 63 34 H33 V38 H20 Z" fill="${W}"/>
    <rect x="41" y="34" width="13" height="50" fill="${W}"/>
  `),
  // The shop's side of the workshop: an order sheet on its clipboard.
  'workshop-counter': svg(`
    <!-- A work order on its clipboard. -->
    <rect x="22" y="20" width="56" height="64" fill="${W}"/>
    <rect x="36" y="14" width="28" height="14" fill="${W}" stroke="${BLUE}" stroke-width="4"/>
    <rect x="30" y="38" width="40" height="4.5" fill="${BLUE}"/>
    <rect x="30" y="49" width="40" height="4.5" fill="${BLUE}"/>
    <rect x="30" y="60" width="40" height="4.5" fill="${BLUE}"/>
    <rect x="30" y="71" width="24" height="4.5" fill="${BLUE}"/>
  `),
  // Site measurements: a tape measure, tape drawn out.
  mechanic: svg(`
    <!-- A tape measure with its tape pulled out. -->
    <rect x="14" y="26" width="48" height="48" fill="${W}"/>
    <circle cx="38" cy="50" r="13" fill="${BLUE}"/>
    <circle cx="38" cy="50" r="5" fill="${W}"/>
    <rect x="62" y="64" width="20" height="10" fill="${W}"/>
    <rect x="80" y="58" width="6" height="16" fill="${W}"/>
    <rect x="67" y="64" width="2.5" height="5" fill="${BLUE}"/>
    <rect x="74" y="64" width="2.5" height="5" fill="${BLUE}"/>
  `),
  // Stock counts on the phone: cartons stacked.
  inventory: svg(`
    <!-- Three cartons stacked, each taped. -->
    <rect x="18" y="52" width="30" height="28" fill="${W}"/>
    <rect x="52" y="52" width="30" height="28" fill="${W}"/>
    <rect x="35" y="20" width="30" height="28" fill="${W}"/>
    <rect x="29" y="52" width="8" height="10" fill="${BLUE}"/>
    <rect x="63" y="52" width="8" height="10" fill="${BLUE}"/>
    <rect x="46" y="20" width="8" height="10" fill="${BLUE}"/>
  `),
  // The stock panel on the laptop: the catalogue as goods on a rack.
  stock: svg(`
    <!-- A rack of two shelves with goods on them. -->
    <rect x="16" y="16" width="6" height="68" fill="${W}"/>
    <rect x="78" y="16" width="6" height="68" fill="${W}"/>
    <rect x="16" y="45" width="68" height="5" fill="${W}"/>
    <rect x="16" y="77" width="68" height="5" fill="${W}"/>
    <rect x="27" y="29" width="22" height="16" fill="${W}"/>
    <rect x="53" y="33" width="20" height="12" fill="${W}"/>
    <rect x="27" y="63" width="16" height="14" fill="${W}"/>
    <rect x="47" y="61" width="26" height="16" fill="${W}"/>
  `),
  // Work orders, each one job: the job's folder.
  orders: svg(`
    <!-- A job folder with its tab, the papers inside. -->
    <path d="M16 24 H40 L46 30 H84 V80 H16 Z" fill="${W}"/>
    <rect x="16" y="40" width="68" height="4.5" fill="${BLUE}"/>
    <rect x="26" y="34" width="48" height="6" fill="${W}"/>
  `),
  // Find the closest laminate: a fan of colour samples.
  mica: svg(`
    <!-- A fan of laminate samples, held at the foot. -->
    <g fill="${W}" stroke="${BLUE}" stroke-width="4">
      <rect x="39" y="18" width="22" height="64" transform="rotate(-30 50 74)"/>
      <rect x="39" y="18" width="22" height="64" transform="rotate(30 50 74)"/>
      <rect x="39" y="18" width="22" height="64"/>
    </g>
    <circle cx="50" cy="72" r="4" fill="${BLUE}"/>
  `),
  // Staff attendance: a calendar page, the day ticked.
  attendance: svg(`
    <!-- A calendar page with its rings, today ticked. -->
    <rect x="18" y="24" width="64" height="58" fill="${W}"/>
    <rect x="18" y="35" width="64" height="4" fill="${BLUE}"/>
    <rect x="30" y="16" width="7" height="15" fill="${W}" stroke="${BLUE}" stroke-width="3"/>
    <rect x="63" y="16" width="7" height="15" fill="${W}" stroke="${BLUE}" stroke-width="3"/>
    <path d="M34 60 L45 71 L67 49" fill="none" stroke="${BLUE}" stroke-width="8"/>
  `),
  // Photographing bill pages for the vouchers: a camera, the bill in its lens.
  voucher: svg(`
    <!-- A camera, and the bill it is pointed at in its lens. -->
    <path d="M20 34 H35 L40 26 H60 L65 34 H80 V74 H20 Z" fill="${W}"/>
    <circle cx="50" cy="53" r="15" fill="${BLUE}"/>
    <rect x="43" y="44" width="14" height="18" fill="${W}"/>
    <rect x="46" y="48" width="8" height="2.5" fill="${BLUE}"/>
    <rect x="46" y="53" width="8" height="2.5" fill="${BLUE}"/>
    <rect x="46" y="58" width="5" height="2.5" fill="${BLUE}"/>
  `),
  // Naming the bill backlog: slips with their name tabs stepped along.
  sort: svg(`
    <!-- A stack of bill slips, each with its name tab stepped along: sorted. -->
    <path d="M22 21 H39 V28 H78 V38 H22 Z" fill="${W}"/>
    <path d="M41.5 41 H58.5 V48 H78 V58 H22 V48 H41.5 Z" fill="${W}"/>
    <path d="M61 61 H78 V78 H22 V68 H61 Z" fill="${W}"/>
  `),
  // Print at the shop from anywhere: a printer, a page coming out.
  print: svg(`
    <!-- A printer, a page going in and one coming out. -->
    <rect x="30" y="16" width="40" height="18" fill="${W}"/>
    <rect x="14" y="37" width="72" height="30" fill="${W}"/>
    <rect x="26" y="57" width="48" height="5" fill="${BLUE}"/>
    <rect x="72" y="43" width="7" height="6" fill="${BLUE}"/>
    <rect x="30" y="62" width="40" height="22" fill="${W}"/>
    <rect x="36" y="69" width="28" height="4" fill="${BLUE}"/>
    <rect x="36" y="77" width="18" height="4" fill="${BLUE}"/>
  `),
  // The makers' rates: a price tag.
  prices: svg(`
    <!-- A price tag on its string hole. -->
    <path d="M14 28 H62 L84 50 L62 72 H14 Z" fill="${W}"/>
    <circle cx="66" cy="50" r="5.5" fill="${BLUE}"/>
    <rect x="22" y="40" width="30" height="5" fill="${BLUE}"/>
    <rect x="22" y="53" width="20" height="5" fill="${BLUE}"/>
  `),
  // The last three days of bill photos: the grid the app shows.
  gallery: svg(`
    <!-- Six bill photos laid out in a grid, as the app shows a day's bills. -->
    <rect x="21" y="22" width="16" height="23" fill="${W}"/>
    <rect x="42" y="22" width="16" height="23" fill="${W}"/>
    <rect x="63" y="22" width="16" height="23" fill="${W}"/>
    <rect x="21" y="55" width="16" height="23" fill="${W}"/>
    <rect x="42" y="55" width="16" height="23" fill="${W}"/>
    <rect x="63" y="55" width="16" height="23" fill="${W}"/>
  `),
  // Shoot a bill's pages into one picture: a bill in the camera's frame.
  billshoot: svg(`
    <!-- A bill page inside the four corners of a camera's frame. -->
    <path d="M16 32 V16 H32 M68 16 H84 V32 M84 68 V84 H68 M32 84 H16 V68" fill="none" stroke="${W}" stroke-width="6"/>
    <rect x="34" y="27" width="32" height="46" fill="${W}"/>
    <rect x="40" y="35" width="20" height="4" fill="${BLUE}"/>
    <rect x="40" y="44" width="20" height="4" fill="${BLUE}"/>
    <rect x="40" y="53" width="20" height="4" fill="${BLUE}"/>
    <rect x="40" y="62" width="12" height="4" fill="${BLUE}"/>
  `),
  // Pay a QR photo in a UPI app: a QR code.
  pay: svg(`
    <!-- A payment QR code: its three corner marks and a few dots. -->
    <g fill="${W}">
      <path d="M16 16 H42 V42 H16 Z M22 22 V36 H36 V22 Z" fill-rule="evenodd"/>
      <path d="M58 16 H84 V42 H58 Z M64 22 V36 H78 V22 Z" fill-rule="evenodd"/>
      <path d="M16 58 H42 V84 H16 Z M22 64 V78 H36 V64 Z" fill-rule="evenodd"/>
      <rect x="26" y="26" width="6" height="6"/>
      <rect x="68" y="26" width="6" height="6"/>
      <rect x="26" y="68" width="6" height="6"/>
      <rect x="58" y="58" width="9" height="9"/>
      <rect x="75" y="58" width="9" height="9"/>
      <rect x="67" y="67" width="8" height="8"/>
      <rect x="58" y="75" width="9" height="9"/>
      <rect x="75" y="75" width="9" height="9"/>
      <rect x="47" y="16" width="6" height="12"/>
      <rect x="47" y="47" width="6" height="6"/>
    </g>
  `),
  // Is the shop making money: bars that rise.
  money: svg(`
    <!-- Three bars rising on a base line. -->
    <rect x="20" y="56" width="14" height="22" fill="${W}"/>
    <rect x="43" y="40" width="14" height="38" fill="${W}"/>
    <rect x="66" y="20" width="14" height="58" fill="${W}"/>
    <rect x="14" y="80" width="72" height="5" fill="${W}"/>
  `),
  // A new customer: a person, added.
  intro: svg(`
    <!-- A person, with a plus: a new customer saved. -->
    <circle cx="40" cy="36" r="13" fill="${W}"/>
    <path d="M16 80 V70 C16 58 26 54 40 54 C54 54 64 58 64 70 V80 Z" fill="${W}"/>
    <rect x="71" y="38" width="7" height="27" fill="${W}"/>
    <rect x="61" y="48" width="27" height="7" fill="${W}"/>
  `),
}

// Where each icon goes. `dir` is the app's public folder; `files` are the PNGs
// it already has (only those are written, so no app gets files it never used).
export const APPS = [
  { key: 'panel', name: 'Panel', url: 'https://shiv-panel.vercel.app', dir: 'public', ico: 'favicon.ico', files: [] },
  { key: 'counter', name: 'Counter (Shiv Quotation)', url: 'https://shivhardware-counter.vercel.app', dir: 'public/counter' },
  { key: 'bill', name: 'Shiv Bill', url: 'https://shivhardware-bill.vercel.app', dir: 'bill-web/public' },
  { key: 'cash', name: 'Cashier', url: 'https://shivhardware-cash.vercel.app', dir: 'cash-web/public' },
  { key: 'khata', name: 'Shiv Accounts', url: 'https://shivhardware-khata.vercel.app', dir: 'khata-web/public' },
  { key: 'money', name: 'Shiv Money', url: 'https://shivhardware-money.vercel.app', dir: 'money-web/public' },
  { key: 'workshop', name: 'Workshop', url: 'https://shivhardware-workshop.vercel.app', dir: 'workshop-web/public/workshop' },
  { key: 'workshop-counter', name: 'Workshop Counter', url: 'https://shivhardware-workshop-counter.vercel.app', dir: 'workshop-web/public/counter' },
  { key: 'orders', name: 'Orders', url: 'https://shivhardware-orders.vercel.app', dir: 'order-web/public' },
  { key: 'mechanic', name: 'Shiv Mechanic', url: 'https://shivhardware-mechanic.vercel.app', dir: 'mechanic-web/public' },
  { key: 'inventory', name: 'Inventory', url: 'https://shivhardware-inventory.vercel.app', dir: 'inventory-web/public' },
  { key: 'stock', name: 'Stock', url: 'https://shivhardware-stock.vercel.app', dir: 'stock-web/public' },
  { key: 'prices', name: 'Price List', url: 'https://shivhardware-prices.vercel.app', dir: 'prices-web/public' },
  { key: 'mica', name: 'Mica Match', url: 'https://shivhardware-mica.vercel.app', dir: 'mica-web/public' },
  { key: 'voucher', name: 'Voucher Photos', url: 'https://shivhardware-voucher.vercel.app', dir: 'voucher-web/public' },
  { key: 'sort', name: 'Name Bills (Sort)', url: 'https://shivhardware-sort.vercel.app', dir: 'sort-web/public' },
  { key: 'gallery', name: 'Bill Photos', url: 'https://shivhardware-gallery.vercel.app', dir: 'gallery-web/public' },
  { key: 'billshoot', name: 'Bill Shoot', url: 'https://shivhardware-billshoot.vercel.app', dir: 'billshoot-web/public' },
  { key: 'print', name: 'Shiv Print', url: 'https://shivhardware-print.vercel.app', dir: 'print-web/public' },
  { key: 'pay', name: 'QR Pay', url: 'https://shivhardware-pay.vercel.app', dir: 'pay-web/public' },
  { key: 'attendance', name: 'Attendance', url: 'https://shivhardware-attendance.vercel.app', dir: 'attendance-web/public' },
  { key: 'intro', name: 'Shiv Intro', url: 'https://shivhardware-intro.vercel.app', dir: 'intro-web/public' },
]
