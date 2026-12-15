// גדלים ותבניות הכרטיסים
//
// מערכת הצירים: יחידה אחת = 0.1 מ"מ. כרטיס A6 לאורך הוא 1050 × 1480.
// כל תבנית מקבלת רוחב וגובה (w, h) ומציירת את עצמה בהתאם, כך שהיא מתאימה לכל גודל.
// k = יחס הגודל לעומת כרטיס A6 (לפי הצלע הקצרה), כדי שעיגולים וקווים יגדלו יחד עם הכרטיס.

const SIZES = [
  { id: 'a6', name: 'A6 לאורך', mm: [105, 148], note: 'גלויה רגילה' },
  { id: 'a6l', name: 'A6 לרוחב', mm: [148, 105], note: 'גלויה רגילה' },
  { id: '10x15', name: '10×15 לאורך', mm: [100, 150], note: 'גודל תמונה' },
  { id: '15x10', name: '15×10 לרוחב', mm: [150, 100], note: 'גודל תמונה' },
  { id: 'sq', name: 'מרובע 15×15', mm: [150, 150], note: '' },
  { id: 'a5', name: 'A5 לאורך', mm: [148, 210], note: 'חצי דף A4' },
  { id: 'a5l', name: 'A5 לרוחב', mm: [210, 148], note: 'חצי דף A4' },
  { id: 'bc', name: 'כרטיס ביקור', mm: [90, 50], note: '' },
  { id: 'bm', name: 'סימנייה', mm: [50, 150], note: '' },
  { id: 'lbl', name: 'תווית מרובעת', mm: [70, 70], note: '' },
  { id: 'dl', name: 'הזמנה צרה לאורך', mm: [99, 210], note: 'שליש דף A4 (DL)' },
  { id: 'dll', name: 'הזמנה צרה לרוחב', mm: [210, 99], note: 'שליש דף A4 (DL)' },
  { id: 'a7', name: 'כרטיס קטן A7', mm: [74, 105], note: 'לזר פרחים או למתנה' },
  { id: 'tag', name: 'תג למתנה', mm: [55, 90], note: '' },
  { id: 'place', name: 'כרטיס ישיבה', mm: [90, 50], note: 'מקופל: דף של 9×10' },
];
// גודל אחר: העיצוב שומר את המידות שלו ב-d.mm
const CUSTOM_MM = { min: 30, max: 297 };

// סוגי כרטיסים: לכל סוג יש גודל מומלץ, שמות לשדות וטקסט לדוגמה
const KINDS = [
  { id: 'greeting', name: 'ברכה', size: 'a6', hints: ['כותרת', 'ברכה', 'חתימה'],
    texts: ['חג שמח', 'מאחלים לכם\nשנה של בריאות, שמחה ונחת', 'באהבה, משפחת כהן'] },
  { id: 'invite', name: 'הזמנה', size: 'a5', hints: ['כותרת', 'פרטי האירוע', 'כתובת או חתימה'],
    texts: ['הנכם מוזמנים', 'לשמוח איתנו\nביום ראשון, בשעה 19:00', 'רחוב הדקל 5, ירושלים'] },
  { id: 'thanks', name: 'תודה', size: 'sq', hints: ['כותרת', 'תוכן', 'חתימה'],
    texts: ['תודה רבה!', 'על הכול, מכל הלב', 'משפחת כהן'] },
  { id: 'business', name: 'כרטיס ביקור', size: 'bc', hints: ['שם', 'עיסוק וטלפון', 'כתובת או אתר'],
    texts: ['ישראל ישראלי', 'עיצוב והדפסה · 050-0000000', 'רחוב הדקל 5, ירושלים'] },
  { id: 'bookmark', name: 'סימנייה', size: 'bm', hints: ['כותרת', 'משפט', 'שורה תחתונה'],
    texts: ['קריאה נעימה', 'ספר טוב\nהוא חבר טוב', ''] },
  { id: 'label', name: 'תווית או מדבקה', size: 'lbl', oneSided: true, hints: ['כותרת', 'פרטים', 'שורה תחתונה'],
    texts: ['ריבת תות', 'תוצרת בית', '2026'] },
  { id: 'place', name: 'כרטיס ישיבה', size: 'place', fold: 'tent', hints: ['שם', 'פרט נוסף', 'שורה תחתונה'],
    texts: ['משפחת כהן', 'שולחן 5', ''] },
  { id: 'free', name: 'אחר (חופשי)', size: 'a6', hints: ['', '', ''],
    texts: ['כותרת', 'טקסט חופשי', ''] },
];

// ברכות מוכנות לפי סוג הכרטיס: [שם לכפתור, כותרת, תוכן]. החתימה נשארת כמו שכתבו.
const READY_TEXTS = {
  greeting: [
    ['ראש השנה', 'שנה טובה', 'מאחלים לכם\nשנה טובה ומתוקה,\nשנה של בריאות ושמחה'],
    ['חנוכה', 'חנוכה שמח', 'שהאור של הנרות\nימלא את הבית שלכם בשמחה'],
    ['פסח', 'חג פסח שמח', 'חג חירות שמח\nומלא בשמחה ובנחת'],
    ['סוכות', 'חג סוכות שמח', 'מועדים לשמחה,\nחגים וזמנים לששון'],
    ['יום הולדת', 'יום הולדת שמח', 'עד מאה ועשרים!\nהמון בריאות, אהבה ושמחה'],
    ['מזל טוב', 'מזל טוב', 'שמחים בשמחתכם\nומאחלים הרבה אושר ונחת'],
    ['החלמה', 'רפואה שלמה', 'מאחלים לך\nהחלמה מהירה ובריאות טובה'],
    ['שבת שלום', 'שבת שלום', 'שבת של מנוחה,\nשלווה ושמחה'],
  ],
  invite: [
    ['יום הולדת', 'הנכם מוזמנים', 'לחגוג איתנו יום הולדת\nביום ראשון, בשעה 19:00'],
    ['בר מצווה', 'בשמחה רבה', 'אנו מזמינים אתכם\nלשמוח איתנו בבר המצווה של בננו'],
    ['ערב משפחתי', 'ערב משפחתי', 'נשמח לראותכם\nבערב של אוכל טוב וחברים'],
  ],
  thanks: [
    ['תודה מכל הלב', 'תודה רבה!', 'על הכול, מכל הלב'],
    ['על המתנה', 'תודה על המתנה', 'שמחנו מאוד\nותודה שחשבתם עלינו'],
    ['על העזרה', 'תודה על העזרה', 'בלעדיכם זה לא היה קורה'],
  ],
};

// צירופי גופנים להגרלה (כותרת, טקסט, שורה תחתונה)
const FONT_COMBOS = [
  ['Suez One', 'Heebo', 'Frank Ruhl Libre'],
  ['Frank Ruhl Libre', 'Frank Ruhl Libre', 'Amatic SC'],
  ['Amatic SC', 'Heebo', 'Amatic SC'],
  ['Suez One', 'Frank Ruhl Libre', 'Heebo'],
  ['Frank Ruhl Libre', 'Heebo', 'Heebo'],
];

const PALETTE = {
  cream: '#FBF3E6',
  sand: '#EFD9B8',
  peach: '#F2B27A',
  orange: '#D9822B',
  rust: '#B8592A',
  brown: '#8B5A3C',
  dark: '#4E3223',
};
const P = PALETTE;

// פלטות צבע: כל פלטה מחליפה את שבעת צבעי הבסיס של התבניות (באותו סדר תפקידים)
const PALETTES = [
  { id: 'warm', name: 'חום-כתום', colors: PALETTE },
  { id: 'olive', name: 'זית', colors: { cream: '#F6F3E8', sand: '#DEDBBF', peach: '#BAC08C', orange: '#7E8C4B', rust: '#5D6A33', brown: '#6E5C3F', dark: '#33361F' } },
  { id: 'sea', name: 'ירוק ים', colors: { cream: '#F1F6F4', sand: '#CFE3DC', peach: '#8FC1B5', orange: '#3E8E7E', rust: '#2B6B5F', brown: '#5A6E66', dark: '#1F3B35' } },
  { id: 'slate', name: 'כחול-אפור', colors: { cream: '#F2F4F5', sand: '#D3DCE0', peach: '#9DB4C0', orange: '#5C7E92', rust: '#3E5C70', brown: '#5B6670', dark: '#263440' } },
  { id: 'gold', name: 'חול וזהב', colors: { cream: '#FBF7EE', sand: '#EDE0C4', peach: '#E3C88E', orange: '#C9A050', rust: '#A67C2E', brown: '#7A6448', dark: '#3D3426' } },
  { id: 'mono', name: 'שחור-לבן', colors: { cream: '#FFFFFF', sand: '#E6E6E6', peach: '#C2C2C2', orange: '#8C8C8C', rust: '#5E5E5E', brown: '#767676', dark: '#222222' } },
];

// עזרים קטנים לציור
const n = v => Math.round(v * 10) / 10;
const circle = (cx, cy, r, fill, stroke = 'none', sw = 0) =>
  `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="${fill}" stroke="${stroke}" stroke-width="${n(sw)}"/>`;
const ring = (cx, cy, r, stroke, sw) => circle(cx, cy, r, 'none', stroke, sw);
const line = (x1, y1, x2, y2, stroke, sw) =>
  `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${stroke}" stroke-width="${n(sw)}" stroke-linecap="round"/>`;

const scaleOf = (w, h) => Math.min(w, h) / 1050;
const isLandscape = (w, h) => w > h * 1.05;
// "קומפקטי" = כרטיס לרוחב או מרובע, שבו יש פחות גובה לצורות ולטקסט
const isCompact = (w, h) => h < w * 1.2;
const isSquare = (w, h) => isCompact(w, h) && !isLandscape(w, h);

// מיקום שלושת הטקסטים סביב נקודת מרכז: כותרת למעלה, ברכה באמצע, חתימה למטה
function textBlock(cx, cy, width, ts, fonts, colors) {
  return {
    title: { x: cx, y: cy - 210 * ts, w: width, size: 110 * ts, font: fonts[0], color: colors[0] },
    body: { x: cx, y: cy, w: width, size: 52 * ts, font: fonts[1], color: colors[1] },
    sign: { x: cx, y: cy + 220 * ts, w: width * 0.92, size: 48 * ts, font: fonts[2], color: colors[2] },
  };
}
const FONTS_A = ['Suez One', 'Heebo', 'Frank Ruhl Libre'];
const FONTS_B = ['Frank Ruhl Libre', 'Heebo', 'Frank Ruhl Libre'];
const COLORS_A = [P.dark, P.brown, P.rust];

const TEMPLATES = [
  {
    id: 'ripples',
    name: 'אדוות',
    bg: P.cream,
    shapes(w, h) {
      const k = scaleOf(w, h);
      let s = '';
      const cols = [P.orange, P.brown, P.peach, P.rust, P.sand];
      for (let i = 0; i < 9; i++) s += ring(w + 20 * k, -20 * k, (120 + i * 55) * k, cols[i % 5], (i % 2 ? 6 : 14) * k);
      for (let i = 0; i < 6; i++) s += ring(-30 * k, h + 30 * k, (80 + i * 50) * k, cols[(i + 2) % 5], (i % 2 ? 5 : 12) * k);
      s += circle(w - 150 * k, h * 0.52, 18 * k, P.orange);
      s += circle(160 * k, h * 0.38, 10 * k, P.brown);
      return s;
    },
    text(w, h) {
      const k = scaleOf(w, h);
      if (isLandscape(w, h)) return textBlock(w * 0.45, h * 0.58, w * 0.55, k * 0.9, FONTS_A, COLORS_A);
      return textBlock(w / 2, h * 0.63, w * 0.7, k, FONTS_A, COLORS_A);
    },
  },
  {
    id: 'sunrise',
    name: 'שמש עולה',
    bg: P.cream,
    shapes(w, h) {
      const k = scaleOf(w, h) * (isCompact(w, h) ? 0.6 : 1);
      let s = '';
      const cx = w / 2, cy = h + 40 * k;
      for (let i = 0; i < 13; i++) {
        const a = Math.PI + (Math.PI * (i + 0.5)) / 13;
        const r1 = 400 * k, r2 = (560 + (i % 2) * 60) * k;
        s += line(cx + r1 * Math.cos(a), cy + r1 * Math.sin(a), cx + r2 * Math.cos(a), cy + r2 * Math.sin(a), i % 2 ? P.peach : P.orange, 10 * k);
      }
      s += circle(cx, cy, 340 * k, P.orange);
      s += circle(cx, cy, 250 * k, P.rust);
      s += circle(cx, cy, 160 * k, P.brown);
      const k0 = scaleOf(w, h), ly = isCompact(w, h) ? 110 * k0 : h * 0.175;
      s += line(160 * k0, ly, w - 160 * k0, ly, P.brown, 4 * k0);
      s += circle(w / 2, ly, 14 * k0, P.orange);
      return s;
    },
    text(w, h) {
      const k = scaleOf(w, h);
      if (isCompact(w, h)) return textBlock(w / 2, 220 * k + 210 * k * 0.85, w * 0.7, k * 0.85, FONTS_A, COLORS_A);
      return textBlock(w / 2, h * 0.175 + 380 * k, w * 0.75, k, FONTS_A, COLORS_A);
    },
  },
  {
    id: 'frame',
    name: 'מסגרת ונקודות',
    bg: P.cream,
    shapes(w, h) {
      const k = scaleOf(w, h);
      let s = '';
      s += `<rect x="${n(60 * k)}" y="${n(60 * k)}" width="${n(w - 120 * k)}" height="${n(h - 120 * k)}" fill="none" stroke="${P.brown}" stroke-width="${n(6 * k)}"/>`;
      s += `<rect x="${n(90 * k)}" y="${n(90 * k)}" width="${n(w - 180 * k)}" height="${n(h - 180 * k)}" fill="none" stroke="${P.orange}" stroke-width="${n(3 * k)}"/>`;
      const c = 75 * k;
      for (const [x, y] of [[c, c], [w - c, c], [c, h - c], [w - c, h - c]]) {
        s += circle(x, y, 38 * k, P.orange);
        s += circle(x, y, 18 * k, P.cream);
        s += circle(x, y, 8 * k, P.brown);
      }
      const dy = isCompact(w, h) ? 170 * k : 230 * k;
      for (let i = -3; i <= 3; i++) {
        const r = (i === 0 ? 12 : 7) * k;
        s += circle(w / 2 + i * 40 * k, dy, r, i === 0 ? P.orange : P.peach);
        s += circle(w / 2 + i * 40 * k, h - dy, r, i === 0 ? P.orange : P.peach);
      }
      return s;
    },
    text(w, h) {
      const k = scaleOf(w, h);
      const ts = isLandscape(w, h) ? k * 0.9 : k;
      return textBlock(w / 2, h / 2 + 10 * k, w - 300 * k, ts, FONTS_B, COLORS_A);
    },
  },
  {
    id: 'floating',
    name: 'עיגולים צפים',
    bg: P.sand,
    shapes(w, h) {
      const k = scaleOf(w, h);
      const fy = isCompact(w, h) ? 0.75 : 1; // בכרטיס לרוחב העיגולים העליונים צפופים יותר
      let s = '';
      // [x כחלק מהרוחב, y מלמעלה, רדיוס, צבע]
      const top = [
        [0.16, 180, 90, P.orange], [0.40, 120, 40, P.brown], [0.58, 230, 120, P.peach],
        [0.84, 140, 60, P.rust], [0.29, 360, 55, P.cream], [0.83, 380, 35, P.orange],
        [0.11, 470, 28, P.brown], [0.50, 470, 20, P.rust], [0.91, 560, 22, P.brown],
      ];
      for (const [fx, y, r, c] of top) s += circle(w * fx, y * k * fy, r * k * fy, c);
      s += ring(w * 0.58, 230 * k * fy, 160 * k * fy, P.brown, 3 * k);
      // [x כחלק מהרוחב, מרחק מלמטה, רדיוס, צבע]
      const bottom = [[0.14, 180, 70, P.peach], [0.86, 160, 110, P.orange], [0.61, 90, 34, P.brown]];
      for (const [fx, y, r, c] of bottom) s += circle(w * fx, h - y * k, r * k, c);
      return s;
    },
    text(w, h) {
      const k = scaleOf(w, h);
      if (isCompact(w, h)) return textBlock(w / 2, h * 0.66, w * 0.55, k * 0.85, FONTS_A, [P.dark, P.dark, P.rust]);
      return textBlock(w / 2, h * 0.64, w * 0.75, k, FONTS_A, [P.dark, P.dark, P.rust]);
    },
  },
  {
    id: 'hanging',
    name: 'חרוזים תלויים',
    bg: P.cream,
    shapes(w, h) {
      const k = scaleOf(w, h);
      const fy = isCompact(w, h) ? 0.7 : 1;
      let s = '';
      const items = [
        [0.14, 260, 40, P.orange], [0.25, 380, 28, P.brown], [0.35, 200, 50, P.peach],
        [0.46, 330, 34, P.rust], [0.54, 450, 24, P.orange], [0.65, 240, 46, P.brown],
        [0.75, 360, 30, P.peach], [0.86, 220, 38, P.orange],
      ];
      for (const [fx, y, r, c] of items) {
        const x = w * fx, cy = y * k * fy, rr = r * k * (fy + 1) / 2;
        s += line(x, 0, x, cy - rr, P.brown, 3 * k);
        s += circle(x, cy, rr, c);
      }
      s += line(160 * k, h - 200 * k * fy, w - 160 * k, h - 200 * k * fy, P.orange, 6 * k);
      s += line(260 * k, h - 170 * k * fy, w - 260 * k, h - 170 * k * fy, P.brown, 3 * k);
      return s;
    },
    text(w, h) {
      const k = scaleOf(w, h);
      if (isCompact(w, h)) {
        const top = 480 * k * 0.7, bottom = h - 200 * k * 0.7;
        return textBlock(w / 2, (top + bottom) / 2 + 20 * k, w * 0.7, k * 0.8, FONTS_A, COLORS_A);
      }
      const top = 480 * k, bottom = h - 200 * k;
      return textBlock(w / 2, (top + bottom) / 2 + 20 * k, w * 0.75, k, FONTS_A, COLORS_A);
    },
  },
  {
    id: 'arches',
    name: 'קשתות',
    bg: P.cream,
    shapes(w, h) {
      const land = isLandscape(w, h);
      const k = scaleOf(w, h) * (land ? 0.85 : isSquare(w, h) ? 0.8 : 1);
      let s = '';
      const cols = [P.dark, P.brown, P.rust, P.orange, P.peach, P.sand];
      const cx = land ? w * 0.27 : w / 2;
      const cy = land ? h / 2 + 190 * k : 560 * k;
      for (let i = 0; i < cols.length; i++) {
        const r = (380 - i * 55) * k;
        s += `<path d="M ${n(cx - r)} ${n(cy)} A ${n(r)} ${n(r)} 0 0 1 ${n(cx + r)} ${n(cy)}" fill="none" stroke="${cols[i]}" stroke-width="${n(40 * k)}" stroke-linecap="round"/>`;
      }
      s += circle(cx, cy, 60 * k, P.orange);
      s += line(cx - 420 * k, cy + 60 * k, cx + 420 * k, cy + 60 * k, P.brown, 4 * k);
      return s;
    },
    text(w, h) {
      const k = scaleOf(w, h);
      if (isLandscape(w, h)) return textBlock(w * 0.73, h / 2, w * 0.42, k * 0.8, FONTS_A, COLORS_A);
      if (isSquare(w, h)) {
        const top = 640 * k * 0.8 + 80 * k;
        return textBlock(w / 2, top + 215 * k * 0.85, w * 0.78, k * 0.85, FONTS_A, COLORS_A);
      }
      const top = 640 * k;
      return textBlock(w / 2, (top + h) / 2 + 10 * k, w * 0.78, k, FONTS_A, COLORS_A);
    },
  },
];

// ---------- טקסטורות א-סימטריות ----------
// כל טקסטורה מתרכזת בפינה הימנית העליונה. כדי להעביר אותה לפינה אחרת מסובבים אותה (כפתור הסיבוב באתר).
// ה-seed קובע רק את הפיזור הפנימי ואת הצבעים.

function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (rnd, arr) => arr[Math.floor(rnd() * arr.length)];
const WARM = [P.orange, P.rust, P.peach, P.brown];

// קומפוזיציה של קווים ישרים בעובי משתנה, בהשראת הקומפוזיציות החופשיות של מונדריאן.
// הקווים מתרכזים בחלק העליון ובצד ימין, כדי להשאיר מקום לטקסט.
TEMPLATES.push({
  id: 'grid',
  name: 'קווים ומלבנים',
  bg: P.cream,
  shapes(w, h) {
    const k = scaleOf(w, h);
    const X = f => w * f, Y = f => h * f;
    const rect = (x1, y1, x2, y2, c) => `<rect x="${n(X(x1))}" y="${n(Y(y1))}" width="${n(X(x2 - x1))}" height="${n(Y(y2 - y1))}" fill="${c}"/>`;
    const hl = (y, x1, x2, sw) => line(X(x1), Y(y), X(x2), Y(y), P.dark, sw * k);
    const vl = (x, y1, y2, sw) => line(X(x), Y(y1), X(x), Y(y2), P.dark, sw * k);
    let s = '';
    // משטחי צבע מעטים
    s += rect(0.62, 0, 0.84, 0.14, P.orange);
    s += rect(0.30, 0.24, 0.62, 0.38, P.peach);
    s += rect(0.84, 0.38, 0.92, 0.56, P.rust);
    s += rect(0.84, 0.78, 1, 1, P.sand);
    // קווים
    s += hl(0.38, 0.06, 1, 16);
    s += hl(0.14, 0.62, 1, 9);
    s += hl(0.24, 0.30, 0.62, 6);
    s += hl(0.78, 0.84, 1, 10);
    s += hl(0.56, 0.84, 0.92, 5);
    s += vl(0.62, 0, 0.38, 13);
    s += vl(0.30, 0, 0.38, 6);
    s += vl(0.84, 0, 0.9, 10);
    s += vl(0.92, 0.38, 0.56, 5);
    return s.replace(/stroke-linecap="round"/g, 'stroke-linecap="square"');
  },
  text(w, h) {
    const k = scaleOf(w, h);
    if (isCompact(w, h)) return textBlock(w * 0.42, h * 0.7, w * 0.62, k * 0.75, FONTS_A, COLORS_A);
    return textBlock(w * 0.42, h * 0.66, w * 0.68, k * 0.9, FONTS_A, COLORS_A);
  },
});

// ---------- קווים אנכיים ואופקיים שלא נחתכים ----------
// כל קבוצת קווים יושבת באזור משלה, ולכן אף קו לא חוצה קו אחר.
const LINE_COLS = [P.dark, P.brown, P.orange, P.rust];

// קבוצת קווים מקבילים בתוך מלבן. dir: 'h' אופקיים או 'v' אנכיים.
// align: לאיזה צד הקווים צמודים ('start' או 'end'), והאורכים יורדים בהדרגה.
function lineGroup(x, y, gw, gh, dir, count, k, align = 'start', ci = 0) {
  let s = '';
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const sw = (3 + ((i * 7 + ci * 3) % 5) * 2.2) * k;
    const frac = 1 - 0.55 * Math.pow((i % 4) / 3, 1.2) * (i % 2 ? 0.7 : 1);
    const col = LINE_COLS[(i + ci) % LINE_COLS.length];
    if (dir === 'h') {
      const yy = y + t * gh, len = gw * frac;
      const x1 = align === 'end' ? x + gw - len : x;
      s += line(x1, yy, x1 + len, yy, col, sw);
    } else {
      const xx = x + t * gw, len = gh * frac;
      const y1 = align === 'end' ? y + gh - len : y;
      s += line(xx, y1, xx, y1 + len, col, sw);
    }
  }
  return s;
}

// ארבע קבוצות סביב נקודה, כמו גלגל: אופקי, אנכי, אופקי, אנכי. האזורים לא חופפים, עם חור קטן במרכז.
function pinwheel(cx, cy, size, k) {
  const box = (x1, y1, x2, y2, dir, count, align, ci) =>
    lineGroup(cx + x1 * size, cy + y1 * size, (x2 - x1) * size, (y2 - y1) * size, dir, count, k, align, ci);
  return box(-0.5, -0.5, 0.1, -0.1, 'h', 6, 'start', 0)   // למעלה משמאל: אופקיים
    + box(0.18, -0.5, 0.5, 0.1, 'v', 5, 'start', 1)        // למעלה מימין: אנכיים
    + box(-0.1, 0.18, 0.5, 0.5, 'h', 6, 'end', 2)          // למטה מימין: אופקיים
    + box(-0.5, -0.02, -0.18, 0.5, 'v', 5, 'end', 3);      // למטה משמאל: אנכיים
}

TEMPLATES.push({
  id: 'pinwheel',
  name: 'קווים במרכז',
  bg: P.cream,
  shapes(w, h) {
    const k = scaleOf(w, h);
    if (isLandscape(w, h)) return pinwheel(w * 0.28, h / 2, Math.min(h * 0.62, w * 0.42), k);
    if (isSquare(w, h)) return pinwheel(w / 2, h * 0.3, Math.min(w, h) * 0.42, k);
    return pinwheel(w / 2, h * 0.3, w * 0.6, k);
  },
  text(w, h) {
    const k = scaleOf(w, h);
    if (isLandscape(w, h)) return textBlock(w * 0.72, h / 2, w * 0.44, k * 0.8, FONTS_A, COLORS_A);
    if (isSquare(w, h)) return textBlock(w / 2, h * 0.76, w * 0.78, k * 0.75, FONTS_A, COLORS_A);
    return textBlock(w / 2, h * 0.7, w * 0.76, k * 0.95, FONTS_A, COLORS_A);
  },
});

// ---------- קווים בודדים מפוזרים (לפי שרטוט יד) ----------
// קווים קצרים, אופקיים ואנכיים, עם הרבה אוויר ביניהם. אף קו לא נוגע בקו אחר.
// הקואורדינטות נלקחו משרטוט על דף (בפיקסלים של התמונה), ומותאמות לכל גודל.
const SKETCH = {
  box: [846, 770, 1405, 1652],
  lines: [
    [1063, 770, 1063, 945], [917, 938, 1010, 938], [1347, 1033, 1347, 1217], [1200, 1081, 1305, 1081],
    [1130, 1147, 1257, 1147], [850, 1202, 850, 1472], [1275, 1270, 1405, 1270], [1073, 1297, 1120, 1297],
    [1187, 1270, 1187, 1402], [958, 1471, 1047, 1471], [1351, 1552, 1351, 1652],
  ],
  accents: [3, 8], // קווים בכתום
};

// מצייר את השרטוט בתוך מלבן ששומר על היחס שלו. x,y = הפינה הימנית-עליונה של המלבן, height = גובה.
function drawSketch(rightX, topY, height, k) {
  const [bx1, by1, bx2, by2] = SKETCH.box;
  const sc = height / (by2 - by1), width = (bx2 - bx1) * sc;
  const ox = rightX - width;
  return SKETCH.lines.map(([x1, y1, x2, y2], i) =>
    line(ox + (x1 - bx1) * sc, topY + (y1 - by1) * sc, ox + (x2 - bx1) * sc, topY + (y2 - by1) * sc,
      SKETCH.accents.includes(i) ? P.orange : P.dark, 6 * k)).join('');
}
const sketchWidth = height => height * (SKETCH.box[2] - SKETCH.box[0]) / (SKETCH.box[3] - SKETCH.box[1]);

TEMPLATES.push({
  id: 'sketch',
  name: 'קווים בודדים',
  bg: P.cream,
  shapes(w, h) {
    const k = scaleOf(w, h);
    if (isLandscape(w, h)) return drawSketch(w - w * 0.08, h * 0.1, h * 0.8, k);
    if (isSquare(w, h)) return drawSketch(w - w * 0.1, h * 0.06, h * 0.52, k);
    const hh = Math.min(h * 0.53, (w * 0.5) / sketchWidth(1));
    return drawSketch(w - w * 0.08, h * 0.06, hh, k);
  },
  text(w, h) {
    const k = scaleOf(w, h);
    if (isLandscape(w, h)) return textBlock(w * 0.36, h / 2, w * 0.5, k * 0.8, FONTS_A, COLORS_A);
    if (isSquare(w, h)) return textBlock(w / 2, h * 0.78, w * 0.78, k * 0.72, FONTS_A, COLORS_A);
    return textBlock(w / 2, h * 0.78, w * 0.76, k * 0.85, FONTS_A, COLORS_A);
  },
});

TEMPLATES.push({
  id: 'sketch-center',
  name: 'קווים בודדים במרכז',
  bg: P.cream,
  shapes(w, h) {
    const k = scaleOf(w, h);
    if (isLandscape(w, h)) { const hh = h * 0.72; return drawSketch(w * 0.28 + sketchWidth(hh) / 2, h * 0.14, hh, k); }
    const hh = isSquare(w, h) ? h * 0.46 : Math.min(h * 0.45, w * 0.6 / sketchWidth(1));
    return drawSketch(w / 2 + sketchWidth(hh) / 2, h * 0.07, hh, k);
  },
  text(w, h) {
    const k = scaleOf(w, h);
    if (isLandscape(w, h)) return textBlock(w * 0.7, h / 2, w * 0.46, k * 0.8, FONTS_A, COLORS_A);
    if (isSquare(w, h)) return textBlock(w / 2, h * 0.76, w * 0.78, k * 0.75, FONTS_A, COLORS_A);
    return textBlock(w / 2, h * 0.74, w * 0.76, k * 0.9, FONTS_A, COLORS_A);
  },
});

// קווים בודדים מפוזרים סביב השוליים, והמרכז נשאר פנוי לטקסט
const SCATTER = [
  ['h', 0.08, 0.07, 0.22], ['v', 0.30, 0.04, 0.15], ['h', 0.40, 0.12, 0.58], ['v', 0.70, 0.05, 0.20],
  ['h', 0.78, 0.24, 0.92], ['v', 0.90, 0.32, 0.46], ['h', 0.06, 0.22, 0.14], ['v', 0.07, 0.33, 0.52],
  ['v', 0.93, 0.58, 0.66], ['h', 0.80, 0.78, 0.94], ['v', 0.12, 0.66, 0.74], ['h', 0.05, 0.86, 0.20],
  ['v', 0.34, 0.84, 0.96], ['h', 0.48, 0.92, 0.62], ['v', 0.74, 0.86, 0.95], ['h', 0.84, 0.93, 0.95],
];
TEMPLATES.push({
  id: 'scatter',
  name: 'קווים סביב',
  bg: P.cream,
  shapes(w, h) {
    const k = scaleOf(w, h);
    // ['h', x1, y, x2] או ['v', x, y1, y2], כחלק מהרוחב והגובה
    return SCATTER.map(([d, a, b, c], i) => {
      const col = i % 5 === 2 ? P.orange : P.dark;
      return d === 'h' ? line(w * a, h * b, w * c, h * b, col, 6 * k) : line(w * a, h * b, w * a, h * c, col, 6 * k);
    }).join('');
  },
  text(w, h) {
    const k = scaleOf(w, h);
    return textBlock(w / 2, h / 2 + 10 * k, w * 0.66, isCompact(w, h) ? k * 0.75 : k * 0.9, FONTS_A, COLORS_A);
  },
});

// ורד בקו אחד עם לב במרכז (לפי ציורים של המשתמש)
// הצורות כתובות סביב מרכז ראש הוורד (0,0) ברדיוס של כ-100, ומועתקות לכרטיס בפונקציית מיקום
const ROSE_HEAD = [
  ['M-98,-15 C-108,45 -65,98 0,100 C65,100 104,50 98,-12', 'rust'],
  ['M-98,-15 C-95,-55 -70,-78 -40,-80 C-25,-96 -5,-100 10,-88 C35,-100 70,-88 82,-60 C98,-48 104,-30 98,-12', 'rust'],
  ['M-72,10 C-70,52 -30,76 10,72 C55,68 80,38 74,0', 'orange'],
  ['M-72,10 C-80,-30 -55,-60 -15,-58 C-5,-68 25,-70 40,-55 C65,-48 80,-25 74,0', 'orange'],
  ['M-44,2 C-46,36 -12,52 20,44 C50,36 58,6 47,-18 C36,-42 0,-47 -22,-31 C-37,-19 -34,8 -16,19', 'rust'],
];
const ROSE_HEART = 'M8,16 C-12,4 -14,-12 -3,-14 C3,-15 7,-10 8,-6 C9,-10 13,-15 19,-14 C30,-12 28,4 8,16 Z';
const ROSE_TALL = [
  ['M-40,92 C-30,112 -15,118 0,120 C15,118 30,112 40,92', 'brown'],
  ['M0,120 C-12,220 18,300 2,400 C-10,480 14,560 0,640', 'brown'],
  ['M6,262 C40,215 100,200 140,210 C115,255 60,280 6,262 Z', 'brown'],
  ['M6,262 C55,240 95,225 140,210', 'brown', 0.6],
  ['M-2,432 C-40,385 -100,375 -140,388 C-110,435 -55,450 -2,432 Z', 'brown'],
  ['M-2,432 C-55,415 -95,400 -140,388', 'brown', 0.6],
  ['M0,640 C-4,690 -40,715 -70,705 C-95,695 -85,668 -62,672', 'brown'],
];
const ROSE_BOX = [-145, -102, 145, 718];
function rosePath(d, f, col, sw, fill = 'none') {
  const dd = d.replace(/(-?[\d.]+),(-?[\d.]+)/g, (m, x, y) => { const [X, Y] = f(+x, +y); return `${n(X)},${n(Y)}`; });
  return `<path d="${dd}" fill="${fill}" stroke="${col}" stroke-width="${n(sw)}" stroke-linecap="round" stroke-linejoin="round"/>`;
}
function drawRoseHead(f, sw) {
  return ROSE_HEAD.map(([d, c]) => rosePath(d, f, P[c], sw)).join('') + rosePath(ROSE_HEART, f, 'none', 0, P.orange);
}
// ורד גבוה עם שני עלים, ממוקם לפי מרכז אופקי, ראש וגובה
function drawRoseTall(cx, top, height, k) {
  const sc = height / (ROSE_BOX[3] - ROSE_BOX[1]);
  const f = (x, y) => [cx + x * sc, top + (y - ROSE_BOX[1]) * sc];
  const sw = Math.max(3 * k, 9 * sc);
  return drawRoseHead(f, sw) + ROSE_TALL.map(([d, c, t]) => rosePath(d, f, P[c], sw * (t || 1))).join('');
}
const roseTallWidth = height => height * (ROSE_BOX[2] - ROSE_BOX[0]) / (ROSE_BOX[3] - ROSE_BOX[1]);

TEMPLATES.push({
  id: 'rose',
  name: 'ורד ולב',
  bg: P.cream,
  shapes(w, h) {
    const k = scaleOf(w, h);
    if (isLandscape(w, h)) return drawRoseTall(w * 0.2, h * 0.08, h * 0.84, k);
    if (isSquare(w, h)) return drawRoseTall(w * 0.2, h * 0.1, h * 0.8, k);
    const hh = Math.min(h * 0.5, w * 0.42 / roseTallWidth(1));
    return drawRoseTall(w / 2, h * 0.05, hh, k);
  },
  text(w, h) {
    const k = scaleOf(w, h);
    if (isLandscape(w, h)) return textBlock(w * 0.62, h / 2, w * 0.56, k * 0.8, FONTS_A, COLORS_A);
    if (isSquare(w, h)) return textBlock(w * 0.62, h / 2, w * 0.56, k * 0.62, FONTS_A, COLORS_A);
    return textBlock(w / 2, h * 0.76, w * 0.76, k * 0.85, FONTS_A, COLORS_A);
  },
});

// ורד קטן שהגבעול שלו ממשיך לקו גלי ארוך לאורך הכרטיס
function drawRosePath(w, h, k, hx, hy, r, baseY) {
  const sc = r / 100;
  const f = (x, y) => [hx + x * sc, hy + y * sc];
  const sw = Math.max(3 * k, 9 * sc), col = P.brown;
  let s = drawRoseHead(f, sw);
  const sy = hy + r * 0.98;
  const bx = hx - r * 0.35;
  // גבעול שיורד בעיקול אל קו הבסיס, ומשם קו גלי עד הצד השני
  const end = w - 0.07 * w, span = end - bx, a = r * 0.22;
  let d = `M${n(hx)},${n(sy)} C${n(hx - r * 0.35)},${n(sy + (baseY - sy) * 0.3)} ${n(hx + r * 0.1)},${n(sy + (baseY - sy) * 0.65)} ${n(bx)},${n(baseY)}`;
  d += ` C${n(bx + span * 0.08)},${n(baseY - a * 3)} ${n(bx + span * 0.22)},${n(baseY - a * 3)} ${n(bx + span * 0.3)},${n(baseY - a)}`;
  d += ` C${n(bx + span * 0.38)},${n(baseY + a)} ${n(bx + span * 0.5)},${n(baseY + a * 0.6)} ${n(bx + span * 0.62)},${n(baseY - a * 0.6)}`;
  d += ` C${n(bx + span * 0.74)},${n(baseY - a * 1.6)} ${n(bx + span * 0.86)},${n(baseY + a * 1.4)} ${n(end)},${n(baseY + a * 0.2)}`;
  s += `<path d="${d}" fill="none" stroke="${col}" stroke-width="${n(sw)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  // עלה על הגבעול
  const ly = sy + (baseY - sy) * 0.42, lx = hx - r * 0.12;
  const leaf = 'M0,0 C30,-40 85,-52 120,-44 C98,-8 50,12 0,0 Z';
  const lf = (x, y) => [lx + x * sc * 0.9, ly + y * sc * 0.9];
  s += rosePath(leaf, lf, col, sw) + rosePath('M0,0 C45,-18 85,-32 120,-44', lf, col, sw * 0.6);
  return s;
}

TEMPLATES.push({
  id: 'rose-path',
  name: 'ורד ושביל',
  bg: P.cream,
  shapes(w, h) {
    const k = scaleOf(w, h);
    if (isLandscape(w, h)) { const r = h * 0.15; return drawRosePath(w, h, k, w * 0.16, h * 0.4, r, h * 0.84); }
    if (isSquare(w, h)) { const r = h * 0.12; return drawRosePath(w, h, k, w * 0.2, h * 0.56, r, h * 0.88); }
    const r = Math.min(w * 0.16, h * 0.1);
    return drawRosePath(w, h, k, w * 0.26, h * 0.66, r, h * 0.88);
  },
  text(w, h) {
    const k = scaleOf(w, h);
    if (isLandscape(w, h)) return textBlock(w * 0.62, h * 0.42, w * 0.56, k * 0.78, FONTS_A, COLORS_A);
    if (isSquare(w, h)) return textBlock(w / 2, h * 0.32, w * 0.78, k * 0.68, FONTS_A, COLORS_A);
    return textBlock(w / 2, h * 0.32, w * 0.76, k * 0.9, FONTS_A, COLORS_A);
  },
});

// קווים קצרים ועיגולים קטנים בקבוצה אחת (לפי ציור של המשתמש). קואורדינטות מקומיות 1000×460
const MARKS = {
  lines: [
    [0, 15, 140, 10, 'dark', 9], [260, 20, 260, 95, 'dark', 9], [610, 70, 610, 205, 'dark', 12], [680, 98, 770, 98, 'orange', 9],
    [250, 272, 335, 272, 'dark', 9], [450, 265, 450, 415, 'dark', 10], [890, 235, 890, 300, 'dark', 8], [110, 420, 195, 420, 'orange', 8],
    [750, 440, 835, 440, 'dark', 8], [960, 60, 960, 120, 'rust', 7],
  ],
  rings: [
    [450, 160, 42, 'rust', 8], [790, 48, 36, 'dark', 8], [790, 48, 22, 'dark', 6], [660, 282, 22, 'orange', 7],
    [870, 392, 18, 'dark', 6], [120, 250, 14, 'rust', 6], [990, 190, 10, 'orange', 5], [330, 400, 9, 'dark', 5],
  ],
};
function drawMarks(x0, y0, width) {
  const sc = width / 1000;
  return MARKS.lines.map(([a, b, c, d, col, sw]) => line(x0 + a * sc, y0 + b * sc, x0 + c * sc, y0 + d * sc, P[col], sw * sc * 1.6)).join('') +
    MARKS.rings.map(([cx, cy, r, col, sw]) => ring(x0 + cx * sc, y0 + cy * sc, r * sc * 1.3, P[col], sw * sc * 1.6)).join('');
}

TEMPLATES.push({
  id: 'marks',
  name: 'קווים ועיגולים',
  bg: P.cream,
  shapes(w, h) {
    if (isLandscape(w, h)) return drawMarks(w * 0.06, h * 0.12, w * 0.46);
    if (isSquare(w, h)) return drawMarks(w * 0.15, h * 0.08, w * 0.7);
    return drawMarks(w * 0.1, h * 0.09, w * 0.8);
  },
  text(w, h) {
    const k = scaleOf(w, h);
    if (isLandscape(w, h)) return textBlock(w * 0.68, h * 0.56, w * 0.5, k * 0.78, FONTS_A, COLORS_A);
    if (isSquare(w, h)) return textBlock(w / 2, h * 0.71, w * 0.78, k * 0.68, FONTS_A, COLORS_A);
    return textBlock(w / 2, h * 0.64, w * 0.76, k * 0.88, FONTS_A, COLORS_A);
  },
});

// פינה של קווקווים (לפי ציור של המשתמש, בגרסה עשירה יותר). קואורדינטות מקומיות 1000×1000, צמוד לפינה הימנית העליונה
function hatchLines() {
  const L = [];
  // אלכסון ארוך ואלכסון דק לצדו
  L.push([20, 110, 200, 300, 'dark', 9], [70, 60, 160, 155, 'rust', 5]);
  // עמודת קווקווים שיורדת באלכסון, ועמודה קצרה לצדה
  for (let i = 0; i < 10; i++) { const x = 330 - i * 6, y = 40 + i * 52; L.push([x, y, x + 40, y + 34, 'dark', 7]); }
  for (let i = 0; i < 6; i++) { const x = 400 - i * 6, y = 120 + i * 52; L.push([x, y, x + 30, y + 26, 'orange', 6]); }
  // קו אנכי, מקף, ושורת קווקווים לרוחב
  L.push([500, 330, 500, 560, 'dark', 9], [560, 545, 660, 545, 'dark', 9]);
  for (let i = 0; i < 9; i++) { const x = 690 + i * 36; L.push([x, 495, x + 26, 580, i % 4 === 3 ? 'orange' : 'dark', 7]); }
  // שלושה קווים קצרים מתחת, ועוד שלושה אנכיים בצד
  for (let i = 0; i < 3; i++) L.push([400, 680 + i * 40, 530, 680 + i * 40, i === 1 ? 'rust' : 'dark', 7]);
  for (let i = 0; i < 3; i++) L.push([840 + i * 34, 650, 840 + i * 34, 760, 'dark', 6]);
  return L;
}
const HATCH = hatchLines();
const HATCH_DOTS = [[620, 330, 20, 'orange'], [600, 820, 9, 'dark'], [650, 820, 9, 'dark'], [700, 820, 9, 'rust'], [750, 820, 9, 'dark'], [180, 470, 12, 'dark']];
function drawHatch(x0, y0, size) {
  const sc = size / 1000;
  return HATCH.map(([a, b, c, d, col, sw]) => line(x0 + a * sc, y0 + b * sc, x0 + c * sc, y0 + d * sc, P[col], sw * sc * 1.5)).join('') +
    HATCH_DOTS.map(([cx, cy, r, col]) => ring(x0 + cx * sc, y0 + cy * sc, r * sc * 1.4, P[col], 6 * sc * 1.5)).join('');
}

TEMPLATES.push({
  id: 'hatch',
  name: 'פינת קווקווים',
  bg: P.cream,
  shapes(w, h) {
    const m = Math.min(w, h) * 0.06;
    if (isLandscape(w, h)) { const S = h * 0.86; return drawHatch(w - m - S, m, S); }
    if (isSquare(w, h)) { const S = w * 0.54; return drawHatch(w - m - S, m, S); }
    const S = w * 0.76;
    return drawHatch(w - m - S, m, S);
  },
  text(w, h) {
    const k = scaleOf(w, h);
    if (isLandscape(w, h)) return textBlock(w * 0.3, h * 0.52, w * 0.46, k * 0.8, FONTS_A, COLORS_A);
    if (isSquare(w, h)) return textBlock(w * 0.42, h * 0.76, w * 0.66, k * 0.62, FONTS_A, COLORS_A);
    return textBlock(w / 2, h * 0.74, w * 0.76, k * 0.86, FONTS_A, COLORS_A);
  },
});

const TEXTURES = [
  {
    id: 'speckle',
    name: 'גרגרים',
    shapes(w, h, seed) {
      const k = scaleOf(w, h), rnd = seededRandom((seed || 0) * 7 + 11);
      let s = '';
      for (let i = 0; i < 520; i++) {
        const u = Math.pow(rnd(), 2.2), v = Math.pow(rnd(), 2.2);
        const x = w - u * w, y = v * h;
        const d = Math.min(1, Math.hypot(u, v));
        const r = (2 + rnd() * 8) * k * (1 - 0.65 * d);
        s += circle(x, y, r, pick(rnd, WARM));
      }
      return s;
    },
  },
  {
    id: 'flow',
    name: 'קווים זורמים',
    shapes(w, h, seed) {
      const k = scaleOf(w, h), rnd = seededRandom((seed || 0) * 7 + 23);
      let s = '';
      const m = Math.min(w, h);
      for (let i = 0; i < 9; i++) {
        const a = m * (0.1 + i * 0.045 + rnd() * 0.02);
        const x0 = w - a * (1.1 + rnd() * 0.5), y1 = a * (1.0 + rnd() * 0.6);
        const c1x = x0 + a * (0.1 + rnd() * 0.3), c1y = a * (0.4 + rnd() * 0.4);
        const c2x = w - a * (0.5 + rnd() * 0.3), c2y = y1 - a * (0.1 + rnd() * 0.3);
        s += `<path d="M ${n(x0)} -5 C ${n(c1x)} ${n(c1y)} ${n(c2x)} ${n(c2y)} ${n(w + 5)} ${n(y1)}" fill="none" ` +
          `stroke="${pick(rnd, WARM)}" stroke-width="${n((3 + rnd() * 11) * k)}" stroke-linecap="round"/>`;
      }
      return s;
    },
  },
  {
    id: 'cluster',
    name: 'אשכול עיגולים',
    shapes(w, h, seed) {
      const k = scaleOf(w, h), rnd = seededRandom((seed || 0) * 7 + 37);
      const m = Math.min(w, h);
      let s = '';
      for (let i = 0; i < 22; i++) {
        const d = Math.pow(rnd(), 0.8) * m * 0.6;
        const ang = Math.PI / 2 + rnd() * Math.PI / 2; // רבע עיגול לכיוון מרכז הכרטיס
        const x = w + Math.cos(ang) * d, y = -Math.sin(ang) * d * -1;
        const r = Math.max(8, 110 - (d / m) * 170) * k * (0.6 + rnd() * 0.6);
        s += rnd() < 0.7 ? circle(x, y, r, pick(rnd, WARM)) : ring(x, y, r, pick(rnd, WARM), 4 * k);
      }
      return s;
    },
  },
  {
    id: 'fadegrid',
    name: 'נקודות דועכות',
    shapes(w, h, seed) {
      const k = scaleOf(w, h), rnd = seededRandom((seed || 0) * 7 + 41);
      const step = 55 * k, diag = Math.hypot(w, h);
      const col = pick(rnd, [P.orange, P.rust, P.brown]);
      const reach = 1.3 + rnd() * 0.8;
      let s = '';
      for (let y = step / 2; y < h; y += step) {
        for (let x = step / 2; x < w; x += step) {
          const t = Math.hypot(w - x, y) / diag;
          const r = (1 - t * reach) * 13 * k;
          if (r > 1.5) s += circle(x, y, r, col);
        }
      }
      return s;
    },
  },
  {
    id: 'brush',
    name: 'קשתות שבורות',
    shapes(w, h, seed) {
      const k = scaleOf(w, h), rnd = seededRandom((seed || 0) * 7 + 53);
      const cx = w - 120 * k, cy = 140 * k;
      let s = '';
      for (let i = 0; i < 10; i++) {
        const r = (70 + i * 48 + rnd() * 20) * k;
        const a0 = Math.PI * (0.4 + rnd() * 0.9), sweep = 0.5 + rnd() * 1.6;
        const a1 = a0 + sweep;
        const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0);
        const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
        s += `<path d="M ${n(x0)} ${n(y0)} A ${n(r)} ${n(r)} 0 ${sweep > Math.PI ? 1 : 0} 1 ${n(x1)} ${n(y1)}" fill="none" ` +
          `stroke="${pick(rnd, WARM)}" stroke-width="${n((5 + rnd() * 14) * k)}" stroke-linecap="round"/>`;
      }
      return s;
    },
  },
  {
    id: 'fadelines',
    name: 'קווים דועכים',
    shapes(w, h, seed) {
      // כמו "נקודות דועכות", אבל בקווים קצרים: ליד הפינה הם ארוכים ועבים, ורחוק ממנה הם נעלמים
      const k = scaleOf(w, h);
      const step = 62 * k, diag = Math.hypot(w, h);
      const col = [P.orange, P.rust, P.brown][(seed || 0) % 3];
      let s = '';
      for (let y = step / 2; y < h; y += step) {
        for (let x = step / 2; x < w; x += step) {
          const t = 1 - (Math.hypot(w - x, y) / diag) * 2.4;
          if (t <= 0.04) continue;
          const len = t * step * 0.85, sw = Math.max(1.5 * k, t * 9 * k);
          s += line(x - len / 2, y, x + len / 2, y, col, sw);
        }
      }
      return s;
    },
  },
  {
    id: 'cornerlines',
    name: 'קווים בפינה',
    shapes(w, h) {
      // שלושה אזורים צמודים לפינה: אופקיים בפינה עצמה, אנכיים משמאלם, ואנכיים קצרים מתחתם
      const k = scaleOf(w, h), m = 50 * k, u = Math.min(w, h) / 1050;
      let s = '';
      s += lineGroup(w - m - 290 * u, m, 290 * u, 260 * u, 'h', 7, k, 'end', 0);
      s += lineGroup(w - m - 620 * u, m, 280 * u, 330 * u, 'v', 7, k, 'start', 1);
      s += lineGroup(w - m - 290 * u, m + 310 * u, 290 * u, 190 * u, 'v', 6, k, 'start', 2);
      return s;
    },
  },
  {
    id: 'stripes',
    name: 'פסים אלכסוניים',
    shapes(w, h, seed) {
      const k = scaleOf(w, h), rnd = seededRandom((seed || 0) * 7 + 67);
      let s = '';
      let o = 30 * k;
      for (let i = 0; i < 16 && o < Math.min(w, h) * 0.75; i++) {
        const sw = (3 + rnd() * 16) * k;
        if (rnd() > 0.15) s += line(w - o, -10, w + 10, o, pick(rnd, WARM), sw);
        o += (24 + rnd() * 30) * k + sw;
      }
      return s;
    },
  },
];

const LAYERS = [
  ...TEMPLATES.map(t => ({ ...t, group: 'tpl' })),
  ...TEXTURES.map(t => ({ ...t, group: 'tex' })),
];

// מיקום טקסט כשאין תבנית עם מיקום משלה (למשל רק טקסטורות)
function defaultText(w, h) {
  const k = scaleOf(w, h);
  const ts = isCompact(w, h) ? k * 0.85 : k;
  return textBlock(w / 2, h / 2, w * 0.7, ts, FONTS_A, COLORS_A);
}
