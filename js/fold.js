// כרטיסים מתקפלים. נטען לפני שאר קבצי js ומשתמש בפונקציות שלו רק בזמן ריצה.
//
// d.fold:
//   'book' - כרטיס שנפתח כמו ספר (הקיפול בצד ימין, כמו ספר בעברית). שלושה צדדים לעריכה: שער (front), בפנים (inside), גב (back).
//            בדף הפתוח: מבחוץ [שער | גב], ומבפנים [בפנים | ריק] (בפנים = הדף השמאלי כשפותחים את הכרטיס).
//   'tent' - כרטיס שולחני שעומד (הקיפול למעלה). שני הצדדים החיצוניים נראים, כל אחד מכיוון אחר.
//            בדף הפתוח: למעלה הגב הפוך (180°), למטה הפנים. צד גב ריק = אותו דבר כמו הפנים.
//   'tri'  - דף שמתקפל לשלושה חלקים (כמו עלון). עורכים את הדף הפתוח כולו: בחוץ (front) ובפנים (back),
//            ולכן sizeOf מחזיר כאן רוחב של שלושה חלקים, והדף להדפסה הוא העיצוב עצמו.
//            בחוץ, משמאל לימין: שער | גב | הדש. בפנים: הדש שנכנס פנימה | אמצע | ימין (מאחורי השער).
//            הטקסט מסודר בתוך חלק אחד (s.panel: 0 משמאל, 1 באמצע, 2 מימין), כדי שלא ייפול על הקיפולים.
//   'zig'  - כמו 'tri', אבל מתקפל כמו אקורדיון (זיגזג). הדף זהה, ורק התפקיד של כל חלק שונה:
//            בחוץ: שער | אמצע | קצה. בפנים: גב (הצד האחורי של הכרטיס הסגור) | אמצע | מאחורי השער.
// הגודל שנבחר הוא גודל הכרטיס המקופל (פאנל אחד). להדפסה, לקבצים ולשליחה בונים עיצוב "שטוח" של הדף הפתוח (flatDesign),
// וכל מנגנון ההדפסה הרגיל (כמה בדף, גלישה, דו צדדי, בית דפוס) עובד עליו בלי שינוי.

const FOLDS = [
  { id: '', label: 'בלי קיפול', small: 'דף אחד' },
  { id: 'book', label: 'מתקפל כמו ספר', small: 'שער, בפנים וגב' },
  { id: 'tent', label: 'כרטיס שולחני', small: 'עומד על השולחן' },
  { id: 'tri', label: 'מתקפל לשלוש', small: 'שני הצדדים פנימה' },
  { id: 'zig', label: 'אקורדיון לשלוש', small: 'מתקפל בזיגזג' },
];
const SIDE_NAMES = { front: 'פנים', back: 'גב', inside: 'בפנים' };
const BOOK_NAMES = { front: 'שער', inside: 'בפנים', back: 'גב' };
const TRI_NAMES = { front: 'בחוץ', back: 'בפנים' };
// דף פתוח של שלושה חלקים (שני הצדדים פנימה או אקורדיון)
const isTri = d => d.fold === 'tri' || d.fold === 'zig';
const sideName = (d, key) => (d.fold === 'book' ? BOOK_NAMES : isTri(d) ? TRI_NAMES : SIDE_NAMES)[key] || key;
// שמות שלושת החלקים בכל צד של כרטיס מתקפל לשלוש, משמאל לימין (0, 1, 2)
const TRI_PANELS = {
  tri: { front: ['שער', 'גב', 'דש'], back: ['מתקפל פנימה', 'אמצע', 'ימין'] },
  zig: { front: ['שער', 'אמצע', 'קצה'], back: ['גב', 'אמצע', 'מאחורי השער'] },
};
const panelNames = (d, key) => (TRI_PANELS[d.fold] || TRI_PANELS.tri)[key] || TRI_PANELS.tri.front;
// באיזה חלק נמצא הטקסט. בלי בחירה: באמצע
const panelOf = s => (s && [0, 1, 2].includes(s.panel) ? s.panel : 1);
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
  if (id === 'tri' || id === 'zig') {
    // בחוץ הטקסט עובר לשער (החלק השמאלי), בפנים הוא נשאר באמצע
    for (const c of state.cards) if (c.sides.front.panel == null) c.sides.front.panel = 0;
    // דף פתוח שלא נכנס ב-A4 עובר לגודל שליש A4, כך שהדף הפתוח הוא בדיוק A4 לרוחב
    const [w, h] = sizeOf(state).mm;
    if (Math.max(w, h) > 297 || Math.min(w, h) > 210) { state.size = 'dl'; toast('הגודל הוחלף לשליש A4, כדי שהדף הפתוח ייכנס בדף A4', 4500); }
  }
  if (sideKey === 'inside' && id !== 'book') sideKey = 'front';
  buildFields();
  buildColors();
  changed();
  if (id === 'book') toast('כרטיס מתקפל: עורכים את השער, את הפנים ואת הגב. בהדפסה הוא יוצא כדף פתוח שמקפלים באמצע', 5000);
  if (id === 'tent') toast('כרטיס שולחני: אם הגב ריק, אותו דבר יודפס משני הצדדים', 4500);
  if (id === 'tri') toast('מתקפל לשלוש, שני הצדדים פנימה: עורכים את הדף הפתוח, בחוץ ובפנים. הקווקווים מראים איפה מקפלים', 5000);
  if (id === 'zig') toast('אקורדיון: עורכים את הדף הפתוח, בחוץ ובפנים. הגב של הכרטיס הסגור נמצא בצד "בפנים", משמאל', 5500);
}

// ---------- קווי קיפול ואזור בטוח (רק במסך) ----------
// הטקסט צריך להיות לפחות 5 מ"מ מכל קיפול: על הקיפול עצמו הוא נשבר או נסדק
const FOLD_SAFE = 50;
// קווי הקיפול בצד שעורכים: x = קו לאורך, y = קו לרוחב (ביחידות של הצד עצמו)
function foldLines(d, key) {
  const { w: W, h: H } = sizeOf(d);
  if (d.fold === 'book') return { x: [key === 'back' ? 0 : W], y: [] };
  if (d.fold === 'tent') return { x: [], y: [0] };
  if (isTri(d)) return { x: [W / 3, (2 * W) / 3], y: [] };
  return { x: [], y: [] };
}
// הפסים שהטקסט לא אמור להיכנס אליהם (בתוך הכרטיס)
function foldZones(d, key) {
  const { w: W, h: H } = sizeOf(d), L = foldLines(d, key), S = FOLD_SAFE;
  return [...L.x.map(x => ({ x1: Math.max(0, x - S), x2: Math.min(W, x + S), y1: 0, y2: H })),
    ...L.y.map(y => ({ x1: 0, x2: W, y1: Math.max(0, y - S), y2: Math.min(H, y + S) }))];
}
function foldGuideSvg(d, key) {
  if (!d.fold) return '';
  const { w: W, h: H } = sizeOf(d), k = scaleOf(W, H), L = foldLines(d, key);
  const sw = 3 * k, dash = `${n(14 * k)} ${n(10 * k)}`, c = '#2A7FBF';
  let g = '<g class="fold-guide" pointer-events="none">';
  for (const z of foldZones(d, key))
    g += `<rect x="${n(z.x1)}" y="${n(z.y1)}" width="${n(z.x2 - z.x1)}" height="${n(z.y2 - z.y1)}" fill="${c}" fill-opacity="0.13"/>`;
  // קו שנמצא בדיוק על קצה הכרטיס זז פנימה בחצי עובי, כדי שיראו אותו
  const inX = x => Math.min(W - sw / 2, Math.max(sw / 2, x)), inY = y => Math.min(H - sw / 2, Math.max(sw / 2, y));
  for (const x of L.x) g += `<line x1="${n(inX(x))}" y1="0" x2="${n(inX(x))}" y2="${H}" stroke="${c}" stroke-opacity="0.8" stroke-width="${n(sw)}" stroke-dasharray="${dash}"/>`;
  for (const y of L.y) g += `<line x1="0" y1="${n(inY(y))}" x2="${W}" y2="${n(inY(y))}" stroke="${c}" stroke-opacity="0.8" stroke-width="${n(sw)}" stroke-dasharray="${dash}"/>`;
  // המילה "קיפול" בתוך הפס, ליד קיפול שנמצא בקצה הכרטיס
  const fs = 24 * k, lbl = `font-family="sans-serif" font-size="${n(fs)}" fill="${c}" fill-opacity="0.85" text-anchor="middle" direction="rtl"`;
  if (!isTri(d)) {
    for (const x of L.x) {
      const cx = x <= 0 ? FOLD_SAFE / 2 : x >= W ? W - FOLD_SAFE / 2 : x;
      g += `<text ${lbl} transform="translate(${n(cx + fs * 0.35)} ${n(H / 2)}) rotate(-90)">קיפול</text>`;
    }
    for (const y of L.y) g += `<text ${lbl} x="${n(W / 2)}" y="${n((y <= 0 ? FOLD_SAFE / 2 : y) + fs * 0.35)}">קיפול</text>`;
  }
  // שמות החלקים בכרטיס שמתקפל לשלוש
  if (isTri(d)) {
    panelNames(d, key).forEach((name, i) => {
      g += `<text x="${n((W / 3) * (i + 0.5))}" y="${n(fs * 1.5)}" text-anchor="middle" direction="rtl" font-family="sans-serif" ` +
        `font-size="${n(fs)}" fill="${c}" fill-opacity="0.75">${escapeXml(name)}</text>`;
    });
  }
  return g + '</g>';
}
// האם טקסט נכנס לאזור של קיפול
function textOnFold(d, key, s, k) {
  const e = textExtent(d, s, k);
  return foldZones(d, key).some(z => e.x1 < z.x2 && e.x2 > z.x1 && e.y1 < z.y2 && e.y2 > z.y1);
}
// אחרי גרירה: טקסט שנפל על קיפול זז קצת, אל הצד שבו רוב הטקסט כבר נמצא (רק את הטקסט שגררו עכשיו)
function nudgeOffFold(d, key, s, k) {
  if (!d.fold || !textOnFold(d, key, s, k)) return false;
  const { w: W, h: H } = sizeOf(d), f = fitOf(s), S = FOLD_SAFE;
  const L = foldLines(d, key), e = textExtent(d, s, k);
  let dx = 0, dy = 0;
  for (const x of L.x) {
    if (!(e.x1 < x + S && e.x2 > x - S)) continue;
    const toRight = x <= 0 || (x < W && (e.x1 + e.x2) / 2 >= x);
    dx = toRight ? x + S - e.x1 : x - S - e.x2;
  }
  for (const y of L.y) {
    if (!(e.y1 < y + S && e.y2 > y - S)) continue;
    const down = y <= 0 || (y < H && (e.y1 + e.y2) / 2 >= y);
    dy = down ? y + S - e.y1 : y - S - e.y2;
  }
  if (!dx && !dy) return false;
  const fld = s.fields[k];
  fld.dx = (fld.dx || 0) + dx / f;
  fld.dy = (fld.dy || 0) + dy / f;
  // אם הטקסט רחב מדי ועדיין נוגע בקיפול אחר, לא מזיזים בכלל
  if (textOnFold(d, key, s, k)) { fld.dx -= dx / f; fld.dy -= dy / f; return false; }
  return true;
}

// בחירת החלק שבו נמצא הטקסט (רק בכרטיס מתקפל לשלוש)
function buildPanelPicker(d, key, s) {
  const box = document.getElementById('panelBtns');
  if (!box) return;
  const on = isTri(d);
  box.hidden = !on;
  if (box.previousElementSibling && box.previousElementSibling.classList.contains('label-line')) box.previousElementSibling.hidden = !on;
  if (!on) return;
  const names = panelNames(d, key), cur = panelOf(s);
  // מימין לשמאל, כמו על הכרטיס
  // תפריט נפתח, מימין לשמאל כמו על הכרטיס
  const opts = [2, 1, 0].map(i => ddOpt(String(i), names[i], '',
    `<span class="panel-ico">${[2, 1, 0].map(j => `<i${j === i ? ' class="on"' : ''}></i>`).join('')}</span>`, { cls: 'panel-btn', attrs: ` data-p="${i}"` }));
  dropdown(box, opts, String(cur), v => { side().panel = Number(v); changed(); });
}

function buildFoldPicker() {
  const box = document.getElementById('folds');
  if (!box) return;
  // תפריט נפתח, כמו בחירת הגודל
  const opts = FOLDS.map(f => ({ value: f.id, label: f.label,
    html: `<span class="fold-ico fold-${f.id || 'flat'}"></span><span class="dd-text"><b>${f.label}</b><small>${f.small}</small></span>` }));
  dropdown(box, opts, state.fold || '', v => setFold(v));
}

// ---------- הדף הפתוח ----------
function sheetMm(d) {
  const [w, h] = sizeOf(d).mm; // בכרטיס מתקפל לשלוש זה כבר הדף הפתוח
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
  // בכרטיס מתקפל לשלוש עורכים את הדף הפתוח עצמו, ולכן מדפיסים אותו כמו שהוא
  if (!d.fold || isTri(d)) return d;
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
    const inner = cardSvg(p.d, p.s, { ...opts, rounded: false, bleed: 0, guide: false, focus: null, sel: -1, mark: false })
      .replace('<svg ', `<svg x="${p.x}" y="${p.y}" `);
    svg += p.rot ? `<g transform="rotate(${p.rot} ${p.x + pw / 2} ${p.y + ph / 2})">${inner}</g>` : inner;
  }
  if (opts.mark !== false) svg += watermarkSvg(d, W, H);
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
    const pc = await sideCanvas(p.d, p.s, scale, b, false, 0, false);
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
  // לוגו האתר: פעם אחת לכל הדף הפתוח, בפינה הימנית התחתונה
  const mk = watermarkSvg(d, W, H);
  if (mk) {
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${mk}</svg>`);
    await img.decode();
    ctx.drawImage(img, 0, 0, W, H);
  }
  return deg ? rotateCanvas(canvas, deg) : canvas;
}
