// תבניות הכרטיסים
// כל כרטיס בגודל A6 לאורך (105×148 מ"מ). מערכת הצירים: 1050 רוחב × 1480 גובה.
// כל תבנית מגדירה: רקע, צורות (SVG), ומיקום לכל אחד משלושת הטקסטים.
// כדי להוסיף תבנית: מעתיקים אחת קיימת, משנים id ושם, ומשחקים עם הצורות.

const PALETTE = {
  cream: '#FBF3E6',
  sand: '#EFD9B8',
  peach: '#F2B27A',
  orange: '#D9822B',
  rust: '#B8592A',
  brown: '#8B5A3C',
  dark: '#4E3223',
};

const W = 1050;
const H = 1480;

// עזרים קטנים לציור
const circle = (cx, cy, r, fill, stroke = 'none', sw = 0) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const ring = (cx, cy, r, stroke, sw) => circle(cx, cy, r, 'none', stroke, sw);
const line = (x1, y1, x2, y2, stroke, sw, cap = 'round') =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="${cap}"/>`;

const P = PALETTE;

const TEMPLATES = [
  {
    id: 'ripples',
    name: 'אדוות',
    bg: P.cream,
    shapes() {
      let s = '';
      const cols = [P.orange, P.brown, P.peach, P.rust, P.sand];
      for (let i = 0; i < 9; i++) s += ring(W + 20, -20, 120 + i * 55, cols[i % cols.length], i % 2 ? 6 : 14);
      for (let i = 0; i < 6; i++) s += ring(-30, H + 30, 80 + i * 50, cols[(i + 2) % cols.length], i % 2 ? 5 : 12);
      s += circle(W - 150, 760, 18, P.orange);
      s += circle(160, 560, 10, P.brown);
      return s;
    },
    text: {
      title: { y: 760, w: 760, size: 110, font: 'Suez One', color: P.dark },
      body: { y: 960, w: 760, size: 52, font: 'Heebo', color: P.brown },
      sign: { y: 1180, w: 700, size: 48, font: 'Frank Ruhl Libre', color: P.rust },
    },
  },
  {
    id: 'sunrise',
    name: 'שמש עולה',
    bg: P.cream,
    shapes() {
      let s = '';
      const cx = W / 2, cy = H + 40;
      for (let i = 0; i < 13; i++) {
        const a = Math.PI + (Math.PI * (i + 0.5)) / 13;
        const r1 = 400, r2 = 560 + (i % 2) * 60;
        s += line(cx + r1 * Math.cos(a), cy + r1 * Math.sin(a), cx + r2 * Math.cos(a), cy + r2 * Math.sin(a), i % 2 ? P.peach : P.orange, 10);
      }
      s += circle(cx, cy, 340, P.orange);
      s += circle(cx, cy, 250, P.rust);
      s += circle(cx, cy, 160, P.brown);
      s += line(160, 260, W - 160, 260, P.brown, 4);
      s += circle(W / 2, 260, 14, P.orange);
      return s;
    },
    text: {
      title: { y: 420, w: 800, size: 110, font: 'Suez One', color: P.dark },
      body: { y: 640, w: 780, size: 52, font: 'Heebo', color: P.brown },
      sign: { y: 860, w: 700, size: 48, font: 'Frank Ruhl Libre', color: P.rust },
    },
  },
  {
    id: 'frame',
    name: 'מסגרת ונקודות',
    bg: P.cream,
    shapes() {
      let s = '';
      s += `<rect x="60" y="60" width="${W - 120}" height="${H - 120}" fill="none" stroke="${P.brown}" stroke-width="6"/>`;
      s += `<rect x="90" y="90" width="${W - 180}" height="${H - 180}" fill="none" stroke="${P.orange}" stroke-width="3"/>`;
      for (const [x, y] of [[75, 75], [W - 75, 75], [75, H - 75], [W - 75, H - 75]]) {
        s += circle(x, y, 38, P.orange);
        s += circle(x, y, 18, P.cream);
        s += circle(x, y, 8, P.brown);
      }
      for (let i = -3; i <= 3; i++) {
        const r = i === 0 ? 12 : 7;
        s += circle(W / 2 + i * 40, 230, r, i === 0 ? P.orange : P.peach);
        s += circle(W / 2 + i * 40, H - 230, r, i === 0 ? P.orange : P.peach);
      }
      return s;
    },
    text: {
      title: { y: 520, w: 760, size: 110, font: 'Frank Ruhl Libre', color: P.dark },
      body: { y: 780, w: 740, size: 52, font: 'Heebo', color: P.brown },
      sign: { y: 1060, w: 700, size: 48, font: 'Frank Ruhl Libre', color: P.rust },
    },
  },
  {
    id: 'floating',
    name: 'עיגולים צפים',
    bg: P.sand,
    shapes() {
      let s = '';
      const dots = [
        [170, 180, 90, P.orange], [420, 120, 40, P.brown], [610, 230, 120, P.peach],
        [880, 140, 60, P.rust], [300, 360, 55, P.cream], [870, 380, 35, P.orange],
        [120, 470, 28, P.brown], [520, 470, 20, P.rust], [960, 560, 22, P.brown],
        [150, 1300, 70, P.peach], [900, 1320, 110, P.orange], [640, 1390, 34, P.brown],
      ];
      for (const [x, y, r, c] of dots) s += circle(x, y, r, c);
      s += ring(610, 230, 160, P.brown, 3);
      s += line(260, 830, W - 260, 830, P.brown, 5);
      return s;
    },
    text: {
      title: { y: 700, w: 820, size: 110, font: 'Suez One', color: P.dark },
      body: { y: 970, w: 780, size: 52, font: 'Heebo', color: P.dark },
      sign: { y: 1170, w: 700, size: 48, font: 'Frank Ruhl Libre', color: P.rust },
    },
  },
  {
    id: 'hanging',
    name: 'חרוזים תלויים',
    bg: P.cream,
    shapes() {
      let s = '';
      const items = [
        [150, 260, 40, P.orange], [260, 380, 28, P.brown], [370, 200, 50, P.peach],
        [480, 330, 34, P.rust], [570, 450, 24, P.orange], [680, 240, 46, P.brown],
        [790, 360, 30, P.peach], [900, 220, 38, P.orange],
      ];
      for (const [x, y, r, c] of items) {
        s += line(x, 0, x, y - r, P.brown, 3);
        s += circle(x, y, r, c);
      }
      s += line(160, H - 200, W - 160, H - 200, P.orange, 6);
      s += line(260, H - 170, W - 260, H - 170, P.brown, 3);
      return s;
    },
    text: {
      title: { y: 720, w: 820, size: 110, font: 'Suez One', color: P.dark },
      body: { y: 950, w: 780, size: 52, font: 'Heebo', color: P.brown },
      sign: { y: 1150, w: 700, size: 48, font: 'Frank Ruhl Libre', color: P.rust },
    },
  },
  {
    id: 'arches',
    name: 'קשתות',
    bg: P.cream,
    shapes() {
      let s = '';
      const cols = [P.dark, P.brown, P.rust, P.orange, P.peach, P.sand];
      const cx = W / 2, cy = 560;
      for (let i = 0; i < cols.length; i++) {
        const r = 380 - i * 55;
        s += `<path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="${cols[i]}" stroke-width="40" stroke-linecap="round"/>`;
      }
      s += circle(cx, cy, 60, P.orange);
      s += line(120, cy + 60, W - 120, cy + 60, P.brown, 4);
      return s;
    },
    text: {
      title: { y: 820, w: 820, size: 110, font: 'Suez One', color: P.dark },
      body: { y: 1050, w: 780, size: 52, font: 'Heebo', color: P.brown },
      sign: { y: 1260, w: 700, size: 48, font: 'Frank Ruhl Libre', color: P.rust },
    },
  },
];
