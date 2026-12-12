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
];

// סוגי כרטיסים: לכל סוג יש גודל מומלץ, שמות לשדות וטקסט לדוגמה
const KINDS = [
  { id: 'greeting', name: 'ברכה', size: 'a6', labels: ['כותרת', 'ברכה', 'חתימה'],
    texts: ['חג שמח', 'מאחלים לכם\nשנה של בריאות, שמחה ונחת', 'באהבה, משפחת כהן'] },
  { id: 'invite', name: 'הזמנה', size: 'a5', labels: ['כותרת', 'פרטי האירוע', 'כתובת או חתימה'],
    texts: ['הנכם מוזמנים', 'לשמוח איתנו\nביום ראשון, בשעה 19:00', 'רחוב הדקל 5, ירושלים'] },
  { id: 'thanks', name: 'תודה', size: 'sq', labels: ['כותרת', 'תוכן', 'חתימה'],
    texts: ['תודה רבה!', 'על הכול, מכל הלב', 'משפחת כהן'] },
  { id: 'business', name: 'כרטיס ביקור', size: 'bc', labels: ['שם', 'עיסוק וטלפון', 'כתובת או אתר'],
    texts: ['ישראל ישראלי', 'עיצוב והדפסה · 050-0000000', 'רחוב הדקל 5, ירושלים'] },
  { id: 'bookmark', name: 'סימנייה', size: 'bm', labels: ['כותרת', 'משפט', 'שורה תחתונה'],
    texts: ['קריאה נעימה', 'ספר טוב\nהוא חבר טוב', ''] },
  { id: 'label', name: 'תווית או מדבקה', size: 'lbl', labels: ['כותרת', 'פרטים', 'שורה תחתונה'],
    texts: ['ריבת תות', 'תוצרת בית', '2026'] },
  { id: 'free', name: 'אחר (חופשי)', size: 'a6', labels: ['שורה עליונה', 'טקסט', 'שורה תחתונה'],
    texts: ['כותרת', 'טקסט חופשי', ''] },
];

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
