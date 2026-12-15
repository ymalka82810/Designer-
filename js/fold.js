// כרטיסים מתקפלים. נטען לפני שאר קבצי js ומשתמש בפונקציות שלו רק בזמן ריצה.
//
// d.fold:
//   'book' - כרטיס שנפתח כמו ספר (הקיפול בצד ימין, כמו ספר בעברית). שלושה צדדים לעריכה: שער (front), בפנים (inside), גב (back).
//            בדף הפתוח: מבחוץ [שער | גב], ומבפנים [בפנים | ריק] (בפנים = הדף השמאלי כשפותחים את הכרטיס).
//   'tent' - כרטיס שולחני שעומד (הקיפול למעלה). שני הצדדים החיצוניים נראים, כל אחד מכיוון אחר.
//            בדף הפתוח: למעלה הגב הפוך (180°), למטה הפנים. צד גב ריק = אותו דבר כמו הפנים.
// הגודל שנבחר הוא גודל הכרטיס המקופל (פאנל אחד). להדפסה, לקבצים ולשליחה בונים עיצוב "שטוח" של הדף הפתוח (flatDesign),
// וכל מנגנון ההדפסה הרגיל (כמה בדף, גלישה, דו צדדי, בית דפוס) עובד עליו בלי שינוי.

const FOLDS = [
  { id: '', label: 'בלי קיפול', small: 'דף אחד' },
  { id: 'book', label: 'מתקפל כמו ספר', small: 'שער, בפנים וגב' },
  { id: 'tent', label: 'כרטיס שולחני', small: 'עומד על השולחן' },
];
const SIDE_NAMES = { front: 'פנים', back: 'גב', inside: 'בפנים' };
const BOOK_NAMES = { front: 'שער', inside: 'בפנים', back: 'גב' };
const sideName = (d, key) => (d.fold === 'book' ? BOOK_NAMES : SIDE_NAMES)[key] || key;
const editSides = d => (d.fold === 'book' ? ['front', 'inside', 'back'] : d.oneSided ? ['front'] : ['front', 'back']);

function ensureInside(d) {
  if (d.fold !== 'book') return;
  for (const c of d.cards) if (!c.sides.inside) c.sides.inside = newSide([], []);
}

function setFold(id) {
  if ((state.fold || '') === id) return;
  keepVersion('לפני שינוי הקיפול');
  if (id) state.fold = id; else delete state.fold;
  if (id) delete state.oneSided;
  ensureInside(state);
  if (sideKey === 'inside' && id !== 'book') sideKey = 'front';
  buildFields();
  buildColors();
  changed();
  if (id === 'book') toast('כרטיס מתקפל: עורכים את השער, את הפנים ואת הגב. בהדפסה הוא יוצא כדף פתוח שמקפלים באמצע', 5000);
  if (id === 'tent') toast('כרטיס שולחני: אם הגב ריק, אותו דבר יודפס משני הצדדים', 4500);
}

function buildFoldPicker() {
  const box = document.getElementById('folds');
  if (!box) return;
  box.innerHTML = FOLDS.map(f => `<button class="chip fold-btn${(state.fold || '') === f.id ? ' active' : ''}" data-fold="${f.id}">` +
    `<span class="fold-ico fold-${f.id || 'flat'}"></span>${f.label}<small>${f.small}</small></button>`).join('');
  box.querySelectorAll('.fold-btn').forEach(b => (b.onclick = () => setFold(b.dataset.fold)));
}

// ---------- הדף הפתוח ----------
function sheetMm(d) {
  const [w, h] = sizeOf(d).mm;
  return d.fold === 'book' ? [w * 2, h] : d.fold === 'tent' ? [w, h * 2] : [w, h];
}
function panelSide(d, list) {
  const s = newSide([], []);
  s.panels = list.map(([ps, x, y, rot]) => ({ d, s: ps, x, y, rot }));
  return s;
}
function flatCard(d, c) {
  const { w: W, h: H } = sizeOf(d);
  const blank = newSide([], []);
  if (d.fold === 'book') {
    return { sides: {
      front: panelSide(d, [[c.sides.front, 0, 0, 0], [c.sides.back, W, 0, 0]]),
      back: panelSide(d, [[c.sides.inside || blank, 0, 0, 0], [blank, W, 0, 0]]),
    } };
  }
  const outer = sideIsEmpty(c.sides.back) ? c.sides.front : c.sides.back;
  return { sides: { front: panelSide(d, [[outer, 0, 0, 180], [c.sides.front, 0, H, 0]]), back: blank } };
}
// העיצוב להדפסה: הדף הפתוח, עם כל ההגדרות של ההדפסה מהעיצוב המקורי
function flatDesign(d) {
  if (!d.fold) return d;
  const flat = { ...d, id: d.id + '-sheet', saved: false, size: 'custom', mm: sheetMm(d),
    oneSided: d.fold === 'tent', cards: d.cards.map(c => flatCard(d, c)) };
  delete flat.fold;
  return flat;
}
// מה מדפיסים: העיצוב עצמו, או הדף הפתוח של כרטיס מתקפל
const out = () => flatDesign(state);

// ציור של צד שמורכב מכמה פאנלים (רק לתצוגה; בהדפסה הציור עובר דרך panelsCanvas)
function panelsSvg(d, s, opts = {}) {
  const { w: W, h: H } = sizeOf(d);
  const b = opts.bleed || 0;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-b} ${-b} ${W + 2 * b} ${H + 2 * b}" width="${W + 2 * b}" height="${H + 2 * b}">` +
    `<rect x="${-b}" y="${-b}" width="${W + 2 * b}" height="${H + 2 * b}" fill="#FFFFFF"/>`;
  for (const p of s.panels) {
    const { w: pw, h: ph } = sizeOf(p.d);
    const inner = cardSvg(p.d, p.s, { ...opts, rounded: false, bleed: 0, guide: false, focus: null, sel: -1 })
      .replace('<svg ', `<svg x="${p.x}" y="${p.y}" `);
    svg += p.rot ? `<g transform="rotate(${p.rot} ${p.x + pw / 2} ${p.y + ph / 2})">${inner}</g>` : inner;
  }
  return svg + '</svg>';
}

// הדף הפתוח כתמונה: כל פאנל מצויר בנפרד (עם הטקסט), ומונח במקומו. גלישה רק בקצוות החיצוניים של הדף.
async function panelsCanvas(d, s, scale, bleed, round, deg) {
  const { w: W, h: H } = sizeOf(d);
  const b = bleed;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round((W + 2 * b) * scale);
  canvas.height = Math.round((H + 2 * b) * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.translate(b, b);
  const r = b || !round ? 0 : cornerRadius(d);
  if (r) { ctx.beginPath(); ctx.roundRect(0, 0, W, H, r); ctx.clip(); }
  for (const p of s.panels) {
    const { w: pw, h: ph } = sizeOf(p.d);
    const pc = await sideCanvas(p.d, p.s, scale, b, false, 0);
    ctx.save();
    // כל פאנל נשאר בתחום שלו. רק בקצה החיצוני של הדף הוא ממשיך אל הגלישה
    const x1 = p.x <= 0 ? -b : p.x, y1 = p.y <= 0 ? -b : p.y;
    const x2 = p.x + pw >= W ? W + b : p.x + pw, y2 = p.y + ph >= H ? H + b : p.y + ph;
    ctx.beginPath(); ctx.rect(x1, y1, x2 - x1, y2 - y1); ctx.clip();
    ctx.translate(p.x + pw / 2, p.y + ph / 2);
    if (p.rot) ctx.rotate((p.rot * Math.PI) / 180);
    ctx.drawImage(pc, -pw / 2 - b, -ph / 2 - b, pw + 2 * b, ph + 2 * b);
    ctx.restore();
    pc.width = pc.height = 0;
  }
  return deg ? rotateCanvas(canvas, deg) : canvas;
}
