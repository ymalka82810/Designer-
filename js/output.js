// תוצרים: תמונות, הדפסה, PDF, קובץ לבית דפוס, בדיקות לפני הדפסה, שליחה וגיבוי.
// חלק מקוד האתר (לפני כן app.js אחד). כל הקבצים חולקים את אותם משתנים גלובליים, ונטענים לפי הסדר ב-index.html.

// ---------- יצוא לתמונה ----------
// הצורות מצוירות מתוך ה-SVG, והטקסט נכתב ישירות על הקנבס כדי שהגופנים (גם אלה שנטענו) ייצאו נכון.
const BLEED = 30; // 3 מ"מ, הדרישה הרגילה של בתי דפוס
// state.bleed: 0 (בלי), 3 או 5 מ"מ. עיצובים ישנים שמרו true/1, וזה 3 מ"מ.
const BLEED_CHOICES = [3, 5];
const bleedMm = d => (!d.bleed ? 0 : d.bleed === 5 ? 5 : 3);
const bleedOf = d => bleedMm(d) * 10;
// האזור הבטוח לטקסט: לפחות 3 מ"מ מקו החיתוך, ולא פחות מהשוליים לחיתוך שנבחרו
// האזור הבטוח לטקסט: 5 מ"מ מקו החיתוך תמיד (ולא פחות מהשוליים לחיתוך)
const SAFE_EDGE_MM = 5;
const safeEdgeOf = d => Math.max(SAFE_EDGE_MM * 10, bleedOf(d));
async function sideCanvas(d, s, scale = 3, bleed = bleedOf(d), round = true, deg = 0, mark = true) {
  if (s.panels) return panelsCanvas(d, s, scale, bleed, round, deg);
  await fontsReady([d]);
  const { w: W, h: H } = sizeOf(d);
  const b = bleed;
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(cardSvg(d, s, { withText: false, rounded: false, bleed: b, mark }));
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.round((W + 2 * b) * scale);
  canvas.height = Math.round((H + 2 * b) * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.translate(b, b);
  const r = b || !round ? 0 : cornerRadius(d); // עם שוליים לחיתוך הפינות נחתכות בבית הדפוס
  if (r) {
    ctx.beginPath();
    ctx.roundRect(0, 0, W, H, r);
    ctx.clip();
  }
  ctx.drawImage(img, -b, -b, W + 2 * b, H + 2 * b);
  const fk = fitOf(s);
  if (fk !== 1) { ctx.translate(W / 2 * (1 - fk), H / 2 * (1 - fk)); ctx.scale(fk, fk); }
  ctx.textBaseline = 'alphabetic';
  ctx.direction = 'rtl';
  for (const key of fieldKeys(s)) {
    const st = fieldStyle(d, s, key);
    ctx.textAlign = st.align;
    ctx.font = cssFont(st.font, st.size);
    const lines = layoutText(s.fields[key].text, st).filter(ln => ln.text);
    if (isFx(st.color) && lines.length) {
      // צבע מיוחד: מעבר צבע לאורך כל הטקסט, ובנצנצים גם נקודות מעליו
      const tw = Math.max(...lines.map(ln => ctx.measureText(ln.text).width));
      const x0 = st.align === 'right' ? st.x - tw : st.align === 'left' ? st.x : st.x - tw / 2;
      ctx.fillStyle = fxCanvasStyle(ctx, st.color, x0, lines[0].y - st.size, x0 + tw, lines[lines.length - 1].y);
      for (const ln of lines) ctx.fillText(ln.text, st.x, ln.y);
      const sp = fxSparkle(ctx, st.color);
      if (sp) { ctx.fillStyle = sp; for (const ln of lines) ctx.fillText(ln.text, st.x, ln.y); }
      continue;
    }
    ctx.fillStyle = st.color;
    for (const ln of lines) ctx.fillText(ln.text, st.x, ln.y);
  }
  return deg ? rotateCanvas(canvas, deg) : canvas;
}
// שכבות הטבעה לבית הדפוס: דף לבן, ועליו בשחור כל מה שיוטבע בצבע המתכת הזה (kind), באותו מקום ובאותו גודל כמו בכרטיס.
// זהב: הטקסט של "הטבעת זהב" וכל מה שצבוע ב"זהב" מהצבעים המיוחדים. זהב ורוד, כסף ונחושת: כל אחד בשכבה משלו.
// כל מה שמעל המתכת ולא בצבע הזה (צורות, תמונות, טקסט) מצויר בלבן, כדי שההטבעה לא תעלה עליו.
const FOIL_KINDS = { gold: 'זהב', rosegold: 'זהב ורוד', silver: 'כסף', copper: 'נחושת' };
const fxKind = c => (isFx(c) && FOIL_KINDS[c.slice(3)] ? c.slice(3) : null);
function foilMaskSvg(d, s, kind, b) {
  let svg = cardSvg(d, s, { withText: false, rounded: false, bleed: b });
  svg = svg.replace(/(fill|stroke|stop-color)="([^"]*)"/g, (m, a, v) => {
    if (v === 'none' || v === 'transparent') return m;
    const k = /url\(#fx\d+-(\w+)\)/.exec(v);
    return `${a}="${k && k[1] === kind ? '#000000' : '#FFFFFF'}"`;
  }).replace(/ filter="url\(#bri\w+\)"/g, '').replace(/<image /g, '<image filter="url(#foilWhite)" ');
  const at = svg.indexOf('>', svg.indexOf('<svg')) + 1;
  return svg.slice(0, at) + '<defs><filter id="foilWhite"><feFlood flood-color="#FFFFFF"/><feComposite in2="SourceAlpha" operator="in"/></filter></defs>' + svg.slice(at);
}
async function foilCanvas(d, s, scale = 3, bleed = bleedOf(d), kind = 'gold') {
  if (kind === true) kind = 'gold';
  await fontsReady([d]);
  const { w: W, h: H } = sizeOf(d);
  const b = bleed;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round((W + 2 * b) * scale);
  canvas.height = Math.round((H + 2 * b) * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.translate(b, b);
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(foilMaskSvg(d, s, kind, b));
  await img.decode();
  ctx.drawImage(img, -b, -b, W + 2 * b, H + 2 * b);
  const fk = fitOf(s);
  if (fk !== 1) { ctx.translate(W / 2 * (1 - fk), H / 2 * (1 - fk)); ctx.scale(fk, fk); }
  ctx.textBaseline = 'alphabetic';
  ctx.direction = 'rtl';
  for (const key of fieldKeys(s)) {
    const st = fieldStyle(d, s, key);
    const on = (kind === foilMetal(d) && foilOn(d, s, key)) || fxKind(st.color) === kind;
    ctx.fillStyle = on ? '#000000' : '#FFFFFF';
    ctx.textAlign = st.align;
    ctx.font = cssFont(st.font, st.size);
    for (const ln of layoutText(s.fields[key].text, st)) if (ln.text) ctx.fillText(ln.text, st.x, ln.y);
  }
  // הטבעה היא כן או לא: כל נקודה שחורה לגמרי או לבנה לגמרי
  const im = ctx.getImageData(0, 0, canvas.width, canvas.height), px = im.data;
  for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = (px[i] + px[i + 1] + px[i + 2]) / 3 < 128 ? 0 : 255;
  ctx.putImageData(im, 0, 0);
  return canvas;
}
// אילו שכבות הטבעה צריך לצד הזה
function foilKinds(d, s) {
  if (s.panels) return [];
  const kinds = new Set();
  if (d.foil && fieldKeys(s).some(k => foilOn(d, s, k) && s.fields[k].text.trim())) kinds.add(foilMetal(d));
  const svg = cardSvg(d, s, { rounded: false });
  for (const m of svg.matchAll(/url\(#fx\d+-(\w+)\)/g)) if (FOIL_KINDS[m[1]]) kinds.add(m[1]);
  for (const k of fieldKeys(s)) { const fk = fxKind(fieldStyle(d, s, k).color); if (fk && s.fields[k].text.trim()) kinds.add(fk); }
  return Object.keys(FOIL_KINDS).filter(k => kinds.has(k));
}
const hasFoil = (d, s) => foilKinds(d, s).length > 0;
// צבעי מתכת מהצבעים המיוחדים שבעיצוב (בערכה או בצבע טקסט)
const metalsIn = d => [...new Set((JSON.stringify(d.palColors || {}) + JSON.stringify(d.cards || [])).match(/fx:(gold|rosegold|silver|copper)\b/g) || [])].map(x => x.slice(3));
// מסובבים ברבע סיבוב (לכרטיס שמונח על הדף לרוחב)
function rotateCanvas(canvas, deg) {
  const c2 = document.createElement('canvas');
  c2.width = canvas.height; c2.height = canvas.width;
  const x2 = c2.getContext('2d');
  x2.translate(c2.width / 2, c2.height / 2);
  x2.rotate((deg * Math.PI) / 180);
  x2.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  canvas.width = canvas.height = 0;
  return c2;
}
async function sideBlob(d, s, scale = 3, bleed = bleedOf(d), round = true) {
  const canvas = await sideCanvas(d, s, scale, bleed, round);
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}
const sidePng = async (d, s, scale) => URL.createObjectURL(await sideBlob(d, s, scale));

// ---------- כפתורים שעובדים כמה שניות: מראים מיד שמשהו קורה ----------
let busyBtn = null;
async function withBusy(btn, label, fn) {
  if (!btn || btn.classList.contains('busy')) return;
  const old = btn.innerHTML;
  btn.classList.add('busy');
  btn.disabled = true;
  btn.innerHTML = `<span class="spin"></span><span class="busy-label">${label}</span>`;
  busyBtn = btn;
  document.body.classList.add('working');
  // נותנים לדפדפן לצייר את המצב החדש לפני העבודה הכבדה
  await new Promise(r => requestAnimationFrame(() => setTimeout(r, 20)));
  try { return await fn(); }
  finally {
    btn.innerHTML = old;
    btn.disabled = false;
    btn.classList.remove('busy');
    busyBtn = null;
    document.body.classList.remove('working');
  }
}
// ---------- עבודות ארוכות (הורדה, הדפסה, PDF, שליחה): חלון התקדמות עם "ביטול" ----------
let job = null;
class Cancelled extends Error { constructor() { super('בוטל'); this.name = 'Cancelled'; } }
function setJob(title, text, frac) {
  document.getElementById('jobTitle').textContent = title;
  document.getElementById('jobText').textContent = text;
  const bar = document.querySelector('#job .job-bar');
  bar.classList.toggle('busy', frac == null);
  bar.querySelector('i').style.width = frac == null ? '' : Math.round(frac * 100) + '%';
}
async function runJob(title, fn) {
  if (job) return;
  job = { cancelled: false, title };
  const el = document.getElementById('job');
  setJob(title, 'רגע...', null);
  el.hidden = false;
  const cancelBtn = document.getElementById('jobCancel');
  cancelBtn.disabled = false;
  cancelBtn.onclick = () => { job.cancelled = true; cancelBtn.disabled = true; setJob('מבטל...', '', null); };
  document.body.classList.add('working');
  // נותנים למסך להציג את החלון לפני העבודה הכבדה
  await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
  try { return await fn(); }
  catch (e) {
    if (e.name === 'Cancelled') toast('בוטל');
    else { console.warn(e); toast('משהו לא הצליח. נסו שוב', 4000); }
    return null;
  } finally {
    job = null;
    el.hidden = true;
    document.body.classList.remove('working');
  }
}
function checkCancel() {
  if (job && job.cancelled) throw new Cancelled();
}
// "מכין 2 מתוך 6": בודק גם אם לחצו "ביטול"
function progress(i, total, what = 'מכין') {
  checkCancel();
  if (job) setJob(job.title, total > 1 ? `${what} ${i} מתוך ${total}` : 'רגע...', total > 1 ? (i - 1) / total : null);
  const el = busyBtn && busyBtn.querySelector('.busy-label');
  if (el && total > 1) el.textContent = `${what} ${i} מתוך ${total}...`;
}

function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// הורדה: כל הכרטיסים, כל צד שאינו ריק. כל תמונה יורדת כקובץ נפרד (בלי קובץ דחוס).
const facesOf = d => d.cards.reduce((t, c) => t + (noBack(d, c) ? 1 : 2), 0);
async function downloadAll() {
  const files = [];
  const D = out();
  const many = D.cards.length > 1;
  const total = facesOf(D);
  for (let i = 0; i < D.cards.length; i++) {
    const c = D.cards[i];
    for (const key of sidesOf(D, c)) {
      progress(files.length + 1, total);
      const blob = await sideBlob(D, c.sides[key]);
      const name = many ? `card-${String(i + 1).padStart(2, '0')}-${key}.png` : `card-${key}.png`;
      files.push({ name, blob });
    }
  }
  const stamp = Date.now() % 100000;
  if (files.length === 1) {
    saveFile(files[0].blob, `card-${state.size}-${stamp}.png`);
    toast('התמונה ירדה למחשב');
    return;
  }
  // כמה הורדות זו אחר זו, עם הפסקה קטנה כדי שהדפדפן לא יבלע אף אחת
  for (let i = 0; i < files.length; i++) {
    checkCancel();
    setJob('מוריד תמונות', `תמונה ${i + 1} מתוך ${files.length}`, (i + 1) / files.length);
    saveFile(files[i].blob, `${stamp}-${files[i].name}`);
    await new Promise(r => setTimeout(r, 450));
  }
  toast(`ירדו ${files.length} תמונות. אם הדפדפן שואל, מאשרים הורדה של כמה קבצים`, 5000);
}

// ---------- הדפסה ----------
// שלוש אפשרויות: כרטיס בכל דף, כמה כרטיסים על דף A4 עם שוליים בטוחים, או צפוף עד קצה הדף.
const A4 = [210, 297];
const SAFE_MARGIN = 6; // מ"מ: רוב המדפסות לא מדפיסות קרוב יותר לקצה

// כמה כרטיסים נכנסים בדף A4. בודקים כרטיסים ישרים, מסובבים ברבע סיבוב, וגם שילוב:
// שורות (או עמודות) של כרטיסים ישרים, ובמקום שנשאר כרטיסים מסובבים.
// מחזיר רשימת מקומות { x, y, w, h, rot } במ"מ, ממורכזת בדף.
function sheetLayout(mm, margin, allowMixed = true) {
  const AW = A4[0] - 2 * margin, AH = A4[1] - 2 * margin, eps = 0.01;
  const grid = (w, h, W, H, rot, x0 = 0, y0 = 0) => {
    const cols = Math.floor((W + eps) / w), rows = Math.floor((H + eps) / h), out = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push({ x: x0 + c * w, y: y0 + r * h, w, h, rot });
    return out;
  };
  let best = null;
  const consider = (slots, isGrid) => {
    // בתיקו מעדיפים סידור אחיד (כל הכרטיסים באותו כיוון), שנראה מסודר יותר וקל יותר לחתוך
    if (slots.length && (!best || slots.length > best.slots.length || (slots.length === best.slots.length && isGrid && !best.isGrid)))
      best = { slots, isGrid };
  };
  for (const rot of [false, true]) {
    const w = rot ? mm[1] : mm[0], h = rot ? mm[0] : mm[1];
    consider(grid(w, h, AW, AH, rot), true);
    if (!allowMixed) continue;
    // שורות של כרטיסים בכיוון אחד, ומתחתן כרטיסים בכיוון השני
    for (let rows = 1; rows * h <= AH + eps; rows++) {
      const top = grid(w, h, AW, rows * h, rot);
      consider([...top, ...grid(h, w, AW, AH - rows * h, !rot, 0, rows * h)], false);
    }
    // עמודות בכיוון אחד, ולצדן כרטיסים בכיוון השני
    for (let cols = 1; cols * w <= AW + eps; cols++) {
      const side = grid(w, h, cols * w, AH, rot);
      consider([...side, ...grid(h, w, AW - cols * w, AH, !rot, cols * w, 0)], false);
    }
  }
  if (!best) return null;
  // ממרכזים את כל הסידור בדף
  const maxX = Math.max(...best.slots.map(s => s.x + s.w)), maxY = Math.max(...best.slots.map(s => s.y + s.h));
  const ox = (A4[0] - maxX) / 2, oy = (A4[1] - maxY) / 2;
  const slots = best.slots.map(s => ({ ...s, x: s.x + ox, y: s.y + oy }));
  return { count: slots.length, slots, isGrid: best.isGrid };
}
// מחפשים את הסידור עם הכי הרבה כרטיסים בדף. בודקים, לפי הסדר (בתיקו מנצח הבטוח יותר):
// 1. שוליים בטוחים בדף, וכל כרטיס עם השוליים לחיתוך שלו
// 2. עד קצה הדף, וכל כרטיס עם השוליים לחיתוך שלו
// כשהשוליים לחיתוך דלוקים, כל כרטיס תמיד מקבל אותם (גם אם נכנסים פחות בדף): כרטיסים צמודים בלי שוליים
// משאירים פס לבן או חותכים את העיצוב ברגע שהחיתוך זז במילימטר.
function printOptions(d) {
  const bm = bleedOf(d) / 10;
  const card = sizeOf(d).mm;
  const tries = [{ margin: SAFE_MARGIN, bleed: bm }, { margin: 0, bleed: bm }];
  const bestOf = mixed => {
    let best = null;
    for (const t of tries) {
      const L = sheetLayout(card.map(v => v + 2 * t.bleed), t.margin, mixed);
      if (L && (!best || L.count > best.layout.count)) best = { layout: { ...L, bleed: t.bleed }, margin: t.margin };
    }
    return best;
  };
  const opts = [];
  // ברירת המחדל: הכי הרבה כרטיסים בסידור אחיד (כולם באותו כיוון)
  const uni = bestOf(false), mix = bestOf(true);
  if (uni && uni.layout.count > 1) opts.push({ id: 'max', label: `${uni.layout.count} על דף A4`, ...uni });
  // סידור מעורב (חלק מהכרטיסים מסובבים) רק אם הוא מכניס יותר
  if (mix && mix.layout.count > Math.max(1, uni ? uni.layout.count : 0))
    opts.push({ id: 'mixed', label: `${mix.layout.count} על דף, חלק מסובבים`, ...mix });
  // אם הסידור האחיד מגיע עד קצה הדף, מציעים גם סידור עם שוליים, שמתאים לכל מדפסת ביתית
  const safe = sheetLayout(card.map(v => v + 2 * bm), SAFE_MARGIN, false);
  if (uni && !uni.margin && safe && safe.count > 1 && safe.count < uni.layout.count)
    opts.push({ id: 'safe', label: `${safe.count} על דף, עם שוליים למדפסת ביתית`, layout: { ...safe, bleed: bm }, margin: SAFE_MARGIN });
  opts.push({ id: 'single', label: 'כרטיס בכל דף', hint: 'הדף בגודל הכרטיס' });
  return opts;
}
function buildPrintLayout() {
  const opts = printOptions(out());
  if (!opts.some(o => o.id === state.printMode)) state.printMode = opts[0].id; // ברירת המחדל: הכי הרבה בדף
  const box = document.getElementById('printLayout');
  // סידור על הדף ושוליים לחיתוך: תפריטים נפתחים, כמו בחירת הגודל
  dropdown(box, opts.map(o => ddOpt(o.id, o.label, '', '', { cls: 'print-opt', attrs: ` data-id="${o.id}"` })), state.printMode,
    id => { state.printMode = id; touch(); buildPrintLayout(); renderSeries(); });
  dropdown(document.getElementById('bleedBox'), [0, ...BLEED_CHOICES].map(v =>
    ddOpt(String(v), v ? `${v} מ"מ מכל צד` : 'בלי שוליים', v ? 'הרקע ממשיך מעבר לקו החיתוך' : 'מדפסת ביתית', '', { cls: 'bleed-opt', attrs: ` data-v="${v}"` })),
    String(bleedMm(state)), v => { state.bleed = Number(v); changed(); });
  // צבעוני או שחור-לבן (הדפסה בבית בלבד; הקובץ לבית דפוס תמיד בצבע)
  dropdown(document.getElementById('printColorBox'), [ddOpt('color', 'צבעוני', 'כמו שרואים במסך', '', { cls: 'pcolor-opt' }),
    ddOpt('bw', 'שחור-לבן', 'בלי צבעים: הכל בגווני אפור, רק בדיו שחור', '', { cls: 'pcolor-opt' })], printGray() ? 'bw' : 'color',
    v => { state.printColor = v; touch(); buildPrintLayout(); syncPrintBw(); });
  syncPrintBw();
  buildPrintAmount();
  showPrintChecks();
}
// הדפסה בשחור-לבן: כל הצבעים יורדים, ונשארים גווני אפור לפי הבהירות של כל צבע
const printGray = () => state.printColor === 'bw';
// בשלב ההדפסה הכרטיס במסך מוצג כמו שיודפס
function syncPrintBw() {
  const v = document.getElementById('view-edit');
  if (v) v.classList.toggle('print-bw', currentStep === 'out' && printGray());
}
function grayCanvas(canvas) {
  const ctx = canvas.getContext('2d');
  const im = ctx.getImageData(0, 0, canvas.width, canvas.height), px = im.data;
  for (let i = 0; i < px.length; i += 4) {
    const g = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
    px[i] = px[i + 1] = px[i + 2] = g;
  }
  ctx.putImageData(im, 0, 0);
  return canvas;
}

// מה מדפיסים וכמה פעמים: הכרטיס שמוצג או כל הסדרה, ומספר עותקים. בלי מספר שנבחר, כרטיס יחיד ממלא את הדף.
const MAX_COPIES = 200;
// היקף: 'card' (הכרטיס שמוצג), 'all' (כל הסדרה) או 'range' (מכרטיס printFrom עד printTo, ממוספרים מ-1)
function printScope() { return state.cards.length > 1 && ['card', 'range'].includes(state.printScope) ? state.printScope : 'all'; }
function printRange() {
  const n = state.cards.length;
  const clamp = v => Math.max(1, Math.min(n, Math.round(v) || 1));
  let a = clamp(state.printFrom || 1), b = clamp(state.printTo || n);
  if (a > b) [a, b] = [b, a];
  return [a, b];
}
function scopeOf(list) {
  const sc = printScope();
  if (sc === 'card') return [list[Math.min(cardIdx, list.length - 1)]];
  if (sc === 'range') { const [a, b] = printRange(); return list.slice(a - 1, b); }
  return list;
}
function printCards() { return scopeOf(out().cards); }
// הכרטיסים עצמם (לא הדף הפתוח של כרטיס מתקפל), לבדיקות לפני הדפסה
function srcPrintCards() { return scopeOf(state.cards); }
// כמה פעמים מדפיסים את הרשימה: המספר שנבחר, או (כרטיס יחיד בדף עם כמה כרטיסים) כמה שנכנסים בדף
function printCopies(mode = state.printMode) {
  if (state.printCopies) return Math.min(MAX_COPIES, state.printCopies);
  const opt = printOptions(out()).find(o => o.id === mode);
  return printCards().length === 1 && opt && opt.layout ? opt.layout.count : 1;
}
function buildPrintAmount() {
  const n = state.cards.length;
  document.getElementById('printScopeBox').hidden = n < 2;
  const scope = printScope();
  const [ra, rb] = printRange();
  dropdown(document.getElementById('printScope'), [ddOpt('card', `רק כרטיס ${cardIdx + 1}`, 'הכרטיס שמוצג עכשיו', '', { cls: 'scope-opt' }),
    ddOpt('all', `כל ${n} הכרטיסים`, 'כל הסדרה', '', { cls: 'scope-opt' }),
    ddOpt('range', scope === 'range' ? `כרטיסים ${ra} עד ${rb}` : 'טווח כרטיסים', 'מכרטיס מסוים עד כרטיס מסוים', '', { cls: 'scope-opt' })], scope,
    v => {
      state.printScope = v;
      if (v === 'range' && !state.printFrom) { state.printFrom = 1; state.printTo = n; }
      touch(); buildPrintLayout(); renderSeries();
    });
  // טווח: שני מספרים, מכרטיס ועד כרטיס
  let rg = document.getElementById('printRange');
  if (!rg) {
    rg = document.createElement('div');
    rg.id = 'printRange';
    rg.className = 'print-range';
    document.getElementById('printScope').after(rg);
  }
  rg.hidden = scope !== 'range';
  if (scope === 'range') {
    rg.innerHTML = `<span>מכרטיס</span><input id="rangeFrom" class="count-input" type="number" inputmode="numeric" min="1" max="${n}" value="${ra}" aria-label="מכרטיס">` +
      `<span>עד כרטיס</span><input id="rangeTo" class="count-input" type="number" inputmode="numeric" min="1" max="${n}" value="${rb}" aria-label="עד כרטיס">`;
    const setR = () => {
      state.printFrom = Number(rg.querySelector('#rangeFrom').value);
      state.printTo = Number(rg.querySelector('#rangeTo').value);
      const [a, b] = printRange();
      state.printFrom = a; state.printTo = b;
      touch(); buildPrintLayout(); renderSeries();
    };
    rg.querySelectorAll('input').forEach(i => { i.onchange = setR; i.onfocus = () => i.select(); });
  }
  const c = printCopies();
  document.getElementById('printCopies').innerHTML =
    `<button class="round-btn copies-btn" data-d="-1" aria-label="פחות עותקים"${c <= 1 ? ' disabled' : ''}>−</button>` +
    `<input id="copiesInput" class="count-input" type="number" inputmode="numeric" min="1" max="${MAX_COPIES}" value="${c}" aria-label="מספר עותקים">` +
    `<button class="round-btn copies-btn" data-d="1" aria-label="עוד עותק"${c >= MAX_COPIES ? ' disabled' : ''}>+</button>`;
  const set = v => {
    v = Math.max(1, Math.min(MAX_COPIES, Math.round(v) || 1));
    state.printCopies = v;
    touch(); buildPrintLayout(); renderSeries();
  };
  document.querySelectorAll('.copies-btn').forEach(b => (b.onclick = () => set(printCopies() + Number(b.dataset.d))));
  document.querySelector('#printCopies input').onchange = e => set(Number(e.target.value));
  const pages = printPlan().length;
  const per = printCards().length * c;
  document.getElementById('printSummary').textContent =
    `יודפסו ${per} ${per === 1 ? 'כרטיס' : 'כרטיסים'} על ${pages} ${pages === 1 ? 'דף' : 'דפים'}${printGray() ? ', בשחור-לבן' : ''}.`;
}

// ---------- הדפסה: תכנון הדפים ----------
// כל דף = { w, h (מ"מ), items: [{ s, x, y, w, h, deg, bleed, round }], marks }
function printPlan(mode = state.printMode, forShare = false) {
  // שליחה: הכרטיס כמו שרואים אותו (גם מתקפל: שער, בפנים, גב). הדפסה: הדף הפתוח
  const D = forShare ? state : out();
  // לשליחה ולקובץ PDF דיגיטלי: הכרטיס בגודל האמיתי, בלי שוליים לחיתוך
  const bm = forShare ? 0 : bleedOf(D) / 10;
  // לשליחה: כל הסדרה פעם אחת. להדפסה: לפי "מה להדפיס" ו"כמה עותקים"
  const cards = forShare ? D.cards : printCards();
  const copies = forShare ? 1 : printCopies(mode);
  const list = Array.from({ length: copies }, () => cards).flat();
  const opt = printOptions(D).find(o => o.id === mode) || { id: 'single' };
  const pages = [];
  if (opt.id === 'single') {
    const [w, h] = sizeOf(D).mm.map(v => v + 2 * bm);
    for (const c of list) for (const key of sidesOf(D, c))
      pages.push({ w, h, items: [{ s: c.sides[key], d: D, x: 0, y: 0, w, h, deg: 0, bleed: bm, round: true }], marks: null });
    return pages;
  }
  // כמה כרטיסים בדף. הגב מודפס בעמוד הבא בתמונת מראה, כך שבהדפסה דו-צדדית (היפוך לאורך הצד הארוך) כל גב נופל מאחורי הפנים שלו.
  const L = opt.layout;
  for (let i = 0; i < list.length; i += L.count) {
    const chunk = list.slice(i, i + L.count);
    const withBack = chunk.some(c => !noBack(D, c));
    for (const key of withBack ? ['front', 'back'] : ['front']) {
      const items = [];
      chunk.forEach((c, j) => {
        const s = c.sides[key];
        if (key === 'back' && sideIsEmpty(s)) return;
        const slot = L.slots[j];
        items.push({ s, x: key === 'front' ? slot.x : A4[0] - slot.x - slot.w, y: slot.y, w: slot.w, h: slot.h,
          deg: slot.rot ? (key === 'front' ? 90 : -90) : 0, bleed: L.bleed, round: false });
      });
      // בדף עם כמה כרטיסים הפינות מצוירות ישרות, וקו החיתוך המעוגל מסומן מעליהן
      pages.push({ w: A4[0], h: A4[1], items, marks: cropMarkData({ ...L, slots: L.slots.slice(0, chunk.length) }, key === 'back', cornerRadius(D) / 10) });
    }
  }
  return pages;
}

// סימני חיתוך: בכל פינה של כל כרטיס, קווים קצרים שיוצאים החוצה מקו החיתוך.
// הם מצוירים רק במקום שאין בו כרטיס אחר (בשוליים הלבנים של הדף או בשוליים לחיתוך, שנחתכים בכל מקרה).
// כרטיסים צמודים, או עם פינות מעוגלות, מקבלים גם קו דק בגבול שלהם.
function cropMarkData(L, mirror, radius = 0) {
  const b = L.bleed || 0, len = 4, gapFromTrim = b ? 0.5 : 1;
  const rects = L.slots.map(s => ({ x: mirror ? A4[0] - s.x - s.w : s.x, y: s.y, w: s.w, h: s.h }));
  const trims = rects.map(r => ({ x1: r.x + b, y1: r.y + b, x2: r.x + r.w - b, y2: r.y + r.h - b }));
  const insideCard = (x, y) => trims.some(t => x > t.x1 + 0.05 && x < t.x2 - 0.05 && y > t.y1 + 0.05 && y < t.y2 - 0.05);
  const onPage = (x, y) => x >= 0 && x <= A4[0] && y >= 0 && y <= A4[1];
  const lines = [], outlines = [];
  const ln = (x1, y1, x2, y2) => {
    // מקצרים את הקו עד שכולו מחוץ לכרטיסים ובתוך הדף
    for (let k = 0; k < 8; k++) {
      const ok = [0, 0.25, 0.5, 0.75, 1].every(f => { const x = x1 + (x2 - x1) * f, y = y1 + (y2 - y1) * f; return onPage(x, y) && !insideCard(x, y); });
      if (ok) break;
      x2 = x1 + (x2 - x1) * 0.6; y2 = y1 + (y2 - y1) * 0.6;
      if (Math.hypot(x2 - x1, y2 - y1) < 1) return;
    }
    if (Math.hypot(x2 - x1, y2 - y1) >= 1) lines.push([x1, y1, x2, y2]);
  };
  for (const t of trims) {
    for (const [cx, sx] of [[t.x1, -1], [t.x2, 1]]) for (const [cy, sy] of [[t.y1, -1], [t.y2, 1]]) {
      ln(cx, cy + sy * gapFromTrim, cx, cy + sy * (gapFromTrim + len));
      ln(cx + sx * gapFromTrim, cy, cx + sx * (gapFromTrim + len), cy);
    }
    // עם שוליים לחיתוך אין קו מתאר: בית הדפוס חותך לפי סימני החיתוך (ומעגל פינות בעצמו)
    if (!b) outlines.push({ x: t.x1, y: t.y1, w: t.x2 - t.x1, h: t.y2 - t.y1, r: radius });
  }
  return { lines, outlines };
}
function cropMarksSvg(m) {
  let svg = `<svg class="marks" viewBox="0 0 210 297" width="210mm" height="297mm">`;
  for (const [x1, y1, x2, y2] of m.lines) svg += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#777" stroke-width="0.2"/>`;
  for (const o of m.outlines) svg += `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="${o.r}" fill="none" stroke="#aaa" stroke-width="0.15"/>`;
  return svg + '</svg>';
}

// תמונות הדפסה: JPEG (מהיר לקידוד וקטן), וכרטיסים זהים מוכנים פעם אחת בלבד
async function printImages(pages, quality = 0.92, gray = false) {
  const cache = new Map();
  const sk = it => JSON.stringify(it.s, (k, v) => (k === 'd' ? undefined : v)) + it.deg + it.bleed + it.round + (it.d ? sizeOf(it.d).w : '') + (it.foil ? 'foil' + it.foil : '') + (gray ? 'gray' : '');
  const total = new Set(pages.flatMap(p => p.items.map(sk))).size;
  for (const p of pages) for (const it of p.items) {
    const key = sk(it);
    if (!cache.has(key)) {
      progress(cache.size + 1, total);
      const canvas = it.foil ? await foilCanvas(it.d || out(), it.s, PRINT_SCALE, it.bleed * 10, it.foil)
        : await sideCanvas(it.d || out(), it.s, PRINT_SCALE, it.bleed * 10, it.round, it.deg);
      if (gray && !it.foil) grayCanvas(canvas);
      const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', quality));
      canvas.width = canvas.height = 0; // משחררים זיכרון
      cache.set(key, { blob, w: Math.round(it.deg ? it.h : it.w), id: cache.size });
      await new Promise(r => setTimeout(r)); // נותנים למסך להתעדכן
    }
    it.img = cache.get(key);
  }
}

// ---------- קובץ PDF פשוט: תמונות JPEG וקווים ----------
async function makePdf(pages) {
  const enc = new TextEncoder();
  const parts = [], offsets = [];
  let size = 0;
  const push = p => { const b = typeof p === 'string' ? enc.encode(p) : p; parts.push(b); size += b.length; };
  const imgs = [...new Set(pages.flatMap(p => p.items.map(it => it.img)))];
  // מספרי עצמים: 1 קטלוג, 2 רשימת דפים, אחריהם התמונות, ואחריהן לכל דף: דף ותוכן
  const imgObj = new Map(imgs.map((im, i) => [im, 3 + i]));
  const firstPage = 3 + imgs.length;
  const obj = (n, body) => { offsets[n] = size; push(`${n} 0 obj\n`); for (const b of [].concat(body)) push(b); push('\nendobj\n'); };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${firstPage + i * 2} 0 R`).join(' ')}] >>`);
  let done = 0;
  for (const im of imgs) {
    progress(++done, imgs.length, 'יוצר PDF:');
    const bytes = new Uint8Array(await im.blob.arrayBuffer());
    const bmp = await createImageBitmap(im.blob);
    obj(imgObj.get(im), [`<< /Type /XObject /Subtype /Image /Width ${bmp.width} /Height ${bmp.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`, bytes, '\nendstream']);
    bmp.close();
  }
  const k = 72 / 25.4, f = v => (Math.round(v * k * 100) / 100).toString();
  pages.forEach((p, i) => {
    const H = p.h;
    let c = '';
    for (const it of p.items) c += `q ${f(it.w)} 0 0 ${f(it.h)} ${f(it.x)} ${f(H - it.y - it.h)} cm /Im${imgObj.get(it.img)} Do Q\n`;
    if (p.marks) {
      c += p.marks.black ? `0.5 w 0 G\n` : `0.57 w 0.47 G\n`;   // לבית דפוס: קו שחור דק
      for (const [x1, y1, x2, y2] of p.marks.lines) c += `${f(x1)} ${f(H - y1)} m ${f(x2)} ${f(H - y2)} l S\n`;
      c += `0.43 w 0.67 G\n`;
      for (const o of p.marks.outlines) c += roundRectPath(o.x, H - o.y - o.h, o.w, o.h, o.r, f) + ' S\n';
    }
    const xo = [...new Set(p.items.map(it => imgObj.get(it.img)))].map(n => `/Im${n} ${n} 0 R`).join(' ');
    obj(firstPage + i * 2, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(p.w)} ${f(p.h)}] /Resources << /XObject << ${xo} >> >> /Contents ${firstPage + i * 2 + 1} 0 R >>`);
    const cb = enc.encode(c);
    obj(firstPage + i * 2 + 1, [`<< /Length ${cb.length} >>\nstream\n`, cb, '\nendstream']);
  });
  const count = firstPage + pages.length * 2;
  const xref = size;
  let x = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let n = 1; n < count; n++) x += String(offsets[n]).padStart(10, '0') + ' 00000 n \n';
  push(x + `trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}
function roundRectPath(x, y, w, h, r, f) {
  if (!r) return `${f(x)} ${f(y)} ${f(w)} ${f(h)} re`;
  r = Math.min(r, w / 2, h / 2);
  const c = r * 0.5523;
  return `${f(x + r)} ${f(y)} m ${f(x + w - r)} ${f(y)} l ${f(x + w - r + c)} ${f(y)} ${f(x + w)} ${f(y + r - c)} ${f(x + w)} ${f(y + r)} c ` +
    `${f(x + w)} ${f(y + h - r)} l ${f(x + w)} ${f(y + h - r + c)} ${f(x + w - r + c)} ${f(y + h)} ${f(x + w - r)} ${f(y + h)} c ` +
    `${f(x + r)} ${f(y + h)} l ${f(x + r - c)} ${f(y + h)} ${f(x)} ${f(y + h - r + c)} ${f(x)} ${f(y + h - r)} c ` +
    `${f(x)} ${f(y + r)} l ${f(x)} ${f(y + r - c)} ${f(x + r - c)} ${f(y)} ${f(x + r)} ${f(y)} c h`;
}

// איכות ההדפסה: כ-330 נקודות לאינץ'. יותר מזה רק מכביד.
const PRINT_SCALE = 1.3;
// הדפסה מהדפדפן. בעבודה גדולה (הרבה תמונות) מכינים במקום זה קובץ PDF, כי הדפדפן נתקע עם הרבה תמונות.
const BIG_JOB = 16;
async function printCard() {
  const pages = printPlan();
  await printImages(pages, 0.92, printGray());
  const distinct = new Set(pages.flatMap(p => p.items.map(it => it.img))).size;
  const imagesOnPaper = pages.reduce((t, p) => t + p.items.length, 0);
  if (imagesOnPaper > BIG_JOB && distinct > 4) {
    toast('עבודה גדולה: מכין קובץ PDF להדפסה, שעובד מהר יותר', 5000);
    return downloadPdf(pages);
  }
  const area = document.getElementById('printArea');
  area.innerHTML = '';
  const urls = new Map();
  for (const p of pages) {
    const sheet = document.createElement('div');
    sheet.className = 'sheet';
    sheet.style.width = p.w + 'mm';
    sheet.style.height = p.h + 'mm';
    for (const it of p.items) {
      if (!urls.has(it.img)) urls.set(it.img, URL.createObjectURL(it.img.blob));
      const img = document.createElement('img');
      img.src = urls.get(it.img);
      Object.assign(img.style, { position: 'absolute', left: it.x + 'mm', top: it.y + 'mm', width: it.w + 'mm', height: it.h + 'mm' });
      sheet.appendChild(img);
    }
    if (p.marks) sheet.insertAdjacentHTML('beforeend', cropMarksSvg(p.marks));
    area.appendChild(sheet);
  }
  await Promise.all([...area.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
  checkCancel();
  document.getElementById('pageSize').textContent = `@page { size: ${pages[0].w}mm ${pages[0].h}mm; margin: 0; }`;
  // ההדפסה נפתחת אחרי שחלון "מכין להדפסה" נסגר, כדי שהוא לא ייכנס לדף המודפס
  return 'print';
}
async function startPrint() {
  const r = await runJob('מכין להדפסה', printCard);
  if (r !== 'print') return;
  await new Promise(r => requestAnimationFrame(() => setTimeout(r, 50)));
  // אחרי הכנה ארוכה הטלפון כבר לא מרשה לפתוח הדפסה בלי לחיצה, אז מבקשים לחיצה אחת
  const ua = navigator.userActivation;
  if (ua && !ua.isActive) {
    const go = await ask({ title: 'מוכן להדפסה ✓', text: 'בחלון שייפתח בוחרים מדפסה, או שמירה כ-PDF.', ok: 'הדפסה' });
    if (!go) return;
  }
  window.print();
}

async function downloadPdf(pages) {
  if (!pages) { pages = printPlan(); await printImages(pages, 0.92, printGray()); }
  const pdf = await makePdf(pages);
  checkCancel();
  saveFile(pdf, `cards-${state.size}-${Date.now() % 100000}.pdf`);
  toast('קובץ ה-PDF ירד. פותחים אותו ומדפיסים משם', 5000);
}

// ---------- קובץ לבית דפוס ----------
// מה שבתי דפוס מבקשים: PDF עם כרטיס אחד בכל עמוד, פנים ואחריו גב, פינות ישרות (את הפינות המעוגלות בית הדפוס חותך).
// הכרטיס מקבל גלישת צבע (5 מ"מ מכל צד, אלא אם נבחר אחרת), ומסביבו שוליים לבנים עם סימני חיתוך בקווי החיתוך,
// כמו בדוגמה שבית הדפוס שלח (2026-12-15). את מספר העותקים אומרים לבית הדפוס, ולכן כל כרטיס מופיע פעם אחת.
const shopBleedMm = d => bleedMm(d) || 5;
const SHOP_MARGIN = 10;   // מ"מ של דף לבן מעבר לגלישה, שבו עומדים סימני החיתוך
const SHOP_MARK_GAP = 1;  // הסימנים מתחילים מ"מ אחד אחרי קצה הגלישה, כדי שלא ייראו אחרי החיתוך
function shopMarks(pw, ph, bm) {
  const M = SHOP_MARGIN, t = M + bm;                         // קווי החיתוך: t מכל צד
  const xs = [t, pw - t], ys = [t, ph - t], start = bm + SHOP_MARK_GAP, end = M + bm - 0.5;
  const lines = [];
  for (const x of xs) { lines.push([x, t - start, x, t - end]); lines.push([x, ph - t + start, x, ph - t + end]); }
  for (const y of ys) { lines.push([t - start, y, t - end, y]); lines.push([pw - t + start, y, pw - t + end, y]); }
  return { lines, outlines: [], black: true };
}
function shopPlan() {
  const D = out();
  const bm = shopBleedMm(D);
  const [w, h] = sizeOf(D).mm.map(v => v + 2 * bm);
  const pw = w + 2 * SHOP_MARGIN, ph = h + 2 * SHOP_MARGIN;
  const pages = [];
  for (const c of printCards()) for (const key of sidesOf(D, c)) {
    const s = c.sides[key];
    pages.push({ w: pw, h: ph, items: [{ s, x: SHOP_MARGIN, y: SHOP_MARGIN, w, h, deg: 0, bleed: bm, round: false }], marks: shopMarks(pw, ph, bm) });
    // הטבעה מתכתית: אחרי הצד בא עמוד באותו גודל לכל מתכת, עם שכבת ההטבעה בלבד
    for (const kind of foilKinds(D, s))
      pages.push({ w: pw, h: ph, foil: kind, items: [{ s, x: SHOP_MARGIN, y: SHOP_MARGIN, w, h, deg: 0, bleed: bm, round: false, foil: kind }], marks: shopMarks(pw, ph, bm) });
  }
  return pages;
}
async function downloadShopPdf() {
  const pages = shopPlan();
  await printImages(pages, 0.95);
  const pdf = await makePdf(pages);
  checkCancel();
  const [w, h] = sizeOf(out()).mm;
  const bm = shopBleedMm(state);
  saveFile(pdf, `print-shop-${w}x${h}mm-bleed${bm}mm.pdf`);
  const foils = pages.filter(p => p.foil);
  const names = [...new Set(foils.map(p => FOIL_KINDS[p.foil]))].join(', ');
  toast(`הקובץ לבית הדפוס ירד: ${pages.length} ${pages.length === 1 ? 'עמוד' : 'עמודים'}, ${w}×${h} מ"מ, גלישה ${bm} מ"מ מכל צד וסימני חיתוך` +
    (foils.length ? `. ${foils.length} מהעמודים הם שכבות הטבעה (${names}; שחור = איפה להטביע), כל אחת אחרי הצד שלה. חשוב לבקש מבית הדפוס הטבעה` : ''), foils.length ? 9000 : 6000);
}

// ---------- בדיקה לפני הדפסה ----------
// מוצאים מראש דברים שיוצאים רע בדפוס: טקסט קטן מדי, בהיר מדי ביחס לרקע, קרוב מדי לקו החיתוך, או גופן שלא נטען.
const MIN_TEXT = 21; // גובה גופן 2.1 מ"מ, בערך 6 נקודות: מתחת לזה טקסט יוצא לא קריא
function luminance(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(fxBase(hex) || '').trim());
  if (!m) return null;
  const v = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
function contrastOf(a, b) {
  const la = luminance(a), lb = luminance(b);
  if (la == null || lb == null) return 21;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
async function printChecks(d = state, cards = srcPrintCards()) {
  const { w: W, h: H } = sizeOf(d);
  const SAFE_EDGE = safeEdgeOf(d);
  const small = new Set(), pale = new Set(), edge = new Set(), fold = new Set(), fonts = new Set();
  const many = d.cards.length > 1;
  const where = (c, key) => (many ? `כרטיס ${d.cards.indexOf(c) + 1}, ` : '') + sideName(d, key);
  for (const c of cards) for (const key of sidesOf(d, c)) {
    const s = c.sides[key];
    const bg = palColor(d, bgOf(s));
    for (const k of fieldKeys(s)) {
      if (!s.fields[k].text.trim()) continue;
      const st = fieldStyle(d, s, k);
      fonts.add(st.font);
      if (st.size < MIN_TEXT) small.add(where(c, key));
      if (contrastOf(st.color, bg) < 3) pale.add(where(c, key));
      if (textOutOfSafe(d, s, k)) edge.add(where(c, key));
      if (d.fold && textOnFold(d, key, s, k)) fold.add(where(c, key));
    }
  }
  const broken = [];
  for (const f of fonts) {
    await document.fonts.load(cssFont(f, 40), 'אבג abc').catch(() => {});
    if (!document.fonts.check(cssFont(f, 40), 'אבג')) broken.push(f);
  }
  const list = (set) => [...set].slice(0, 4).join('; ') + (set.size > 4 ? ' ועוד' : '');
  const out = [];
  out.push(small.size ? { ok: false, text: `טקסט קטן מדי, עלול לצאת לא קריא (${list(small)}). כדאי להגדיל.` } : { ok: true, text: 'גודל הטקסט מתאים להדפסה' });
  out.push(pale.size ? { ok: false, text: `טקסט בהיר מדי ביחס לרקע, יצא דהוי (${list(pale)}). כדאי צבע כהה יותר.` } : { ok: true, text: 'הטקסט כהה מספיק ביחס לרקע' });
  const mm = SAFE_EDGE / 10;
  out.push(edge.size ? { ok: false, fix: 'edges', text: `טקסט קרוב מדי לקצה, פחות מ-${mm} מ"מ מקו החיתוך (${list(edge)}).` } : { ok: true, text: `הטקסט רחוק לפחות ${mm} מ"מ מקו החיתוך` });
  if (d.fold) out.push(fold.size ? { ok: false, text: `טקסט על קו הקיפול או קרוב אליו, פחות מ-${FOLD_SAFE / 10} מ"מ (${list(fold)}). כדאי לגרור אותו אל מחוץ לפס המסומן.` }
    : { ok: true, text: `הטקסט רחוק לפחות ${FOLD_SAFE / 10} מ"מ מהקיפולים` });
  out.push(broken.length ? { ok: false, text: `הגופן לא נטען: ${broken.join(', ')}. בהדפסה הוא יוחלף בגופן אחר. כדאי לרענן את הדף או לבחור גופן אחר.` } : { ok: true, text: 'כל הגופנים נטענו' });
  if (d.corners) out.push({ ok: true, info: true, text: `פינות מעוגלות: בקובץ לבית דפוס הפינות ישרות, ומבקשים מבית הדפוס לעגל (רדיוס ${Math.round(cornerRadius(d) / 10)} מ"מ).` });
  return out;
}
let checksSeq = 0;
async function showPrintChecks() {
  const box = document.getElementById('printChecks');
  if (!box) return;
  const seq = ++checksSeq;
  const items = await printChecks();
  if (seq !== checksSeq) return;
  box.innerHTML = items.map(it => `<li class="${it.info ? 'pc-info' : it.ok ? 'pc-ok' : 'pc-warn'}"><span class="pc-mark">${it.info ? 'ℹ' : it.ok ? '✓' : '!'}</span>` +
    `<span>${escapeXml(it.text)}${it.fix ? `<button class="chip pc-fix" data-fix="${it.fix}">תיקון אוטומטי: להקטין הכל באותו יחס</button>` : ''}</span></li>`).join('');
  const fix = box.querySelector('.pc-fix[data-fix=edges]');
  if (fix) fix.onclick = () => {
    const n = fixTextEdges();
    changed();
    toast(n ? `העיצוב והטקסט הוקטנו יחד, והכל בתוך האזור הבטוח${n > 1 ? ` (ב-${n} צדדים)` : ''}. אפשר לבטל עם ↶` : 'לא נמצא מה לתקן');
  };
}

// האם טקסט יוצא מהאזור הבטוח (בודקים את האותיות עצמן, בלי הריווח של מסגרת הסימון)
function textExtent(d, s, k) {
  const b = fieldBox(d, s, k), pad = fieldStyle(d, s, k).size * 0.25;
  const f = fitOf(s), { w: W, h: H } = sizeOf(d);
  const tx = v => W / 2 + (v - W / 2) * f, ty = v => H / 2 + (v - H / 2) * f;
  return { x1: tx(b.x + pad), y1: ty(b.y + pad), x2: tx(b.x + b.w - pad), y2: ty(b.y + b.h - pad) };
}
function textOutOfSafe(d, s, k) {
  const { w: W, h: H } = sizeOf(d), m = safeEdgeOf(d);
  const e = textExtent(d, s, k);
  return e.x1 < m - 0.5 || e.y1 < m - 0.5 || e.x2 > W - m + 0.5 || e.y2 > H - m + 0.5;
}
// תיקון אוטומטי: מקטין את כל הצד (העיצוב, התמונות והטקסט) יחד ובאותו יחס, סביב מרכז הכרטיס,
// עד שכל הטקסט בתוך האזור הבטוח. שום מילה לא זזה לבד, כך שהסידור נשאר כמו שהיה. הרקע ממשיך עד הקצה.
function fixTextEdges(d = state, cards = srcPrintCards()) {
  keepVersion('לפני תיקון אוטומטי', d);
  const { w: W, h: H } = sizeOf(d), m = safeEdgeOf(d);
  const cx = W / 2, cy = H / 2;
  let fixed = 0;
  for (const c of cards) for (const key of Object.keys(c.sides)) {
    const s = c.sides[key];
    const keys = fieldKeys(s).filter(k => s.fields[k].text.trim());
    if (!keys.some(k => textOutOfSafe(d, s, k))) continue;
    // הגבולות של הטקסט בלי הקטנה
    const old = fitOf(s);
    delete s.fit;
    let k = 1;
    for (const key2 of keys) {
      const e = textExtent(d, s, key2);
      if (e.x1 < cx) k = Math.min(k, (cx - m) / (cx - e.x1));
      if (e.x2 > cx) k = Math.min(k, (W - m - cx) / (e.x2 - cx));
      if (e.y1 < cy) k = Math.min(k, (cy - m) / (cy - e.y1));
      if (e.y2 > cy) k = Math.min(k, (H - m - cy) / (e.y2 - cy));
    }
    k = Math.max(0.5, Math.floor(k * 0.99 * 1000) / 1000);
    if (k < 1) s.fit = k;
    if (fitOf(s) !== old) fixed++;
  }
  return fixed;
}

// ---------- שליחה (וואטסאפ, מייל וכו') ----------
// בטלפון נפתח חלון השיתוף של המכשיר. כרטיס אחד נשלח כתמונה (פנים, ואם יש גם גב).
// סדרה נשלחת כקובץ PDF אחד (כרטיס בכל עמוד), כי וואטסאפ לא מקבל עשרות תמונות בבת אחת.
// ההכנה לוקחת זמן, והדפדפן מרשה לפתוח את חלון השיתוף רק מיד אחרי לחיצה, ולכן בסוף ההכנה לוחצים "שליחה".
async function cardImageFiles(c, idx) {
  const files = [];
  const keys = sidesOf(state, c);
  for (const key of keys) {
    progress(files.length + 1, keys.length);
    const canvas = await sideCanvas(state, c.sides[key], 2, 0);
    const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.92));
    canvas.width = canvas.height = 0;
    // שם קובץ באנגלית: חלק מהטלפונים ומהאפליקציות נכשלים בשליחה של קובץ עם שם בעברית
    const name = (state.cards.length > 1 ? `card-${idx + 1}` : 'card') + (key === 'front' ? '' : '-' + key) + '.jpg';
    files.push(new File([blob], name, { type: 'image/jpeg' }));
  }
  return files;
}
// "קובץ PDF" (בשליחה ושיתוף): כל כרטיס בעמוד משלו, בגודל האמיתי ובפינות של העיצוב, בלי סימני חיתוך.
// לשליחה במייל, להעברה או לשמירה. זה שונה מ"הדפסה", שמסדרת כמה כרטיסים על דף A4 לחיתוך.
async function downloadCardsPdf() {
  const [file] = await seriesPdfFile();
  checkCancel();
  saveFile(file, `cards-${state.size}-${Date.now() % 100000}.pdf`);
  toast(state.cards.length > 1 ? `קובץ ה-PDF ירד: כל כרטיס בעמוד משלו, בגודל האמיתי` : 'קובץ ה-PDF ירד, בגודל האמיתי של הכרטיס', 5000);
}
async function seriesPdfFile() {
  const pages = printPlan('single', true);
  await printImages(pages);
  const pdf = await makePdf(pages);
  checkCancel();
  const name = `cards-${state.cards.length}.pdf`;
  return [new File([pdf], name, { type: 'application/pdf' })];
}
async function share() {
  const n = state.cards.length;
  let what = 'card';
  if (n > 1) {
    const r = await ask({
      title: 'מה לשלוח?',
      text: `בסדרה יש ${n} כרטיסים. אפשר לשלוח את כולם כקובץ PDF אחד, או רק את הכרטיס שמוצג עכשיו כתמונה.`,
      ok: `כל ${n} הכרטיסים (PDF)`, alt: `רק כרטיס ${cardIdx + 1} (תמונה)`, cancel: 'ביטול',
    });
    if (!r) return;
    what = r === 'alt' ? 'card' : 'pdf';
  }
  const files = await runJob('מכין לשליחה', () => what === 'pdf' ? seriesPdfFile() : cardImageFiles(curCard(), cardIdx));
  if (!files) return;
  const data = { files, title: designName(state) };
  if (!navigator.share || !navigator.canShare || !navigator.canShare(data)) {
    for (const f of files) saveFile(f, f.name);
    toast('בדפדפן הזה אין שליחה ישירה, אז הקובץ ירד. אפשר לשלוח אותו מהתיקייה', 5000);
    return;
  }
  const go = await ask({ title: 'מוכן לשליחה ✓', text: 'בחלון שייפתח בוחרים וואטסאפ, ואז את מי לשלוח אליו.', ok: 'שליחה' });
  if (!go) return;
  try {
    await navigator.share(data);
  } catch (e) {
    if (e.name === 'AbortError') return; // סגרו את חלון השיתוף
    console.warn('השליחה נכשלה', e);
    for (const f of files) saveFile(f, f.name);
    toast('השליחה לא הצליחה, אז הקובץ ירד. אפשר לשלוח אותו מהתיקייה', 5000);
  }
}

// ---------- גיבוי ושחזור ----------
let lastBackup = 0; // מתי נשמר קובץ הגיבוי האחרון (למחובר נשמר בענן)
const toB64 = buf => { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = str => Uint8Array.from(atob(str), c => c.charCodeAt(0)).buffer;

async function backup() {
  const fonts = Object.entries(uploadedFontData).map(([name, data]) => ({ name, data: toB64(data) }));
  const pics = images.map(im => ({ id: im.id, name: im.name, type: im.type, ar: im.ar, created: im.created, data: toB64(im.data) }));
  const data = { type: 'card-studio-backup', version: 1, created: Date.now(), designs, fonts, images: pics, palettes: customPalettes, templates: myTemplates };
  const date = new Date().toISOString().slice(0, 10);
  saveFile(new Blob([JSON.stringify(data)], { type: 'application/json' }), `card-studio-backup-${date}.json`);
  lastBackup = Date.now();
  if (account === 'user') Cloud.setMeta({ lastBackup }).catch(() => {});
  toast(`נשמר קובץ גיבוי עם ${designs.length} עיצובים`);
}
async function restoreBackup(file) {
  try {
    const data = JSON.parse(await file.text());
    if (data.type !== 'card-studio-backup' || !Array.isArray(data.designs)) throw new Error('bad');
    let added = 0, updated = 0;
    const changed = [];
    for (const raw of data.designs) {
      const d = upgrade(raw);
      d.saved = true;
      const cur = designs.find(x => x.id === d.id);
      if (!cur) { designs.push(d); changed.push(d); added++; }
      else if ((d.updated || 0) > (cur.updated || 0) && cur !== state) { Object.assign(cur, d); changed.push(cur); updated++; }
    }
    for (const im of data.images || []) {
      if (images.some(x => x.id === im.id)) continue;
      const buf = fromB64(im.data);
      const rec = { ...im, data: buf, url: bufToDataUrl(buf, im.type), parts: Math.max(1, Math.ceil(buf.byteLength / (700 * 1024))) };
      images.push(rec);
      if (account === 'user') await Cloud.saveImage(rec).catch(() => {});
    }
    for (const p of data.palettes || []) if (!customPalettes.some(x => x.id === p.id)) customPalettes.push(p);
    for (const t of data.templates || []) if (!myTemplates.some(x => x.id === t.id)) myTemplates.push(t);
    layerRowKey = '';
    if ((data.palettes || []).length) { buildPalettes(); saveSettings(); }
    for (const f of data.fonts || []) {
      const buf = fromB64(f.data);
      await addFontFace(f.name, buf).catch(() => {});
      await saveUploadedFont(f.name, buf).catch(() => {});
    }
    refreshGallery('mine', ...changed);
    buildFields();
    toast(added || updated ? `שוחזרו ${added} עיצובים חדשים${updated ? ` ועודכנו ${updated}` : ''}` : 'כל העיצובים שבגיבוי כבר נמצאים כאן', 4000);
  } catch (e) {
    toast('זה לא נראה כמו קובץ גיבוי של האתר');
  }
}
