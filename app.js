// הלוגיקה של האתר: אזורים (עיצוב, העיצובים שלי, פח), פנים וגב, שכבות עיצוב, שמירה, הגרלה, הדפסה והורדה.

const FIELD_KEYS = ['title', 'body', 'sign'];
const FIELD_ROWS = { title: 1, body: 3, sign: 1 };
// שמות קבועים לשלושת הטקסטים. אפשר להוסיף כותרות ואזורי טקסט נוספים (שדות עם type), שמוצגים אחרי השלושה
const FIELD_NAMES = { title: 'כותרת', body: 'טקסט', sign: 'שורה תחתונה' };
const fieldKeys = s => [...FIELD_KEYS, ...Object.keys(s.fields).filter(k => !FIELD_KEYS.includes(k))];
const isExtra = key => !FIELD_KEYS.includes(key);
// הסוג של השדה קובע את העיצוב שלו בתבנית: כותרת נוספת כמו הכותרת, טקסט נוסף כמו הטקסט
const baseKeyOf = (s, key) => FIELD_KEYS.includes(key) ? key : (s.fields[key].type === 'title' ? 'title' : 'body');
function fieldLabel(s, key) {
  if (!isExtra(key)) return FIELD_NAMES[key];
  const type = s.fields[key].type;
  const n = fieldKeys(s).filter(k => isExtra(k) && s.fields[k].type === type).indexOf(key) + 2;
  return (type === 'title' ? 'כותרת ' : 'טקסט ') + n;
}
const SIDES = { front: 'פנים', back: 'גב' };
const TEXT_COLORS = [null, PALETTE.dark, PALETTE.brown, PALETTE.rust, PALETTE.orange, '#FFFFFF'];
const CORNERS = [
  { label: 'ישרות', r: 0 },
  { label: 'מעוגלות קצת', r: 35 },
  { label: 'מעוגלות הרבה', r: 85 },
];
const LINE_HEIGHT = 1.35;
const TRASH_DAYS = 30; // אחרי כמה ימים עיצוב בפח נמחק לגמרי

// ---------- עיצובים ושמירה ----------
// עיצוב = { id, created, updated, deleted, saved, kind, size, corners, sides: { front, back } }
// צד = { layers: [מזהי עיצובים], seed, color, fields: { title, body, sign } }
const newId = () => 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function newSide(layers, texts) {
  const fields = {};
  FIELD_KEYS.forEach((key, i) => (fields[key] = { text: texts[i] || '', font: null, scale: 1 }));
  return { layers, seed: 0, color: null, fields };
}

// עיצוב = { id, name, created, updated, deleted, saved, kind, size, corners, cards: [כרטיס] }
// עיצוב עם יותר מכרטיס אחד הוא "סדרה". כל הכרטיסים בסדרה חולקים סוג, גודל ופינות.
// כרטיס = { sides: { front, back } }
function newCard(kind) {
  // כרטיס חדש מתחיל בלי עיצוב, ואז האתר מציע ליצור עיצוב מתאים
  return { sides: { front: newSide([], kind.texts), back: newSide([], []) } };
}

function newDesign(kindId = 'greeting') {
  const kind = KINDS.find(k => k.id === kindId) || KINDS[0];
  return {
    id: newId(), name: '', created: Date.now(), updated: Date.now(), deleted: null, saved: false,
    kind: kind.id, size: kind.size, corners: 0, cards: [newCard(kind)], ...(kind.oneSided ? { oneSided: true } : {}), ...(kind.fold ? { fold: kind.fold } : {}),
  };
}

// עיצובים מגרסאות קודמות של האתר עוברים למבנה החדש
function upgrade(d) {
  if (d.cards) return d;
  if (d.sides) {
    d.cards = [{ sides: d.sides }];
    delete d.sides;
    return d;
  }
  const fresh = newDesign(d.kind);
  fresh.cards[0].sides.front = { layers: [d.tpl || 'ripples'], seed: d.seed || 0, color: d.color || null, fields: d.fields || fresh.cards[0].sides.front.fields };
  return Object.assign(fresh, { id: d.id || fresh.id, created: d.created || Date.now(), updated: d.updated || Date.now(),
    deleted: d.deleted || null, saved: true, kind: d.kind || 'greeting', size: d.size || 'a6' });
}

// העיצובים לא נשמרים בדפדפן: למשתמש מחובר הם נטענים מהענן (cloud.js), ולאורח הם קיימים רק עד שסוגרים את הדף
let designs = [];
let state = newDesign();
let account = null; // null = עוד לא נבחר, 'guest' = אורח, 'user' = מחובר עם גוגל
let focusField = null; // הטקסט שעורכים עכשיו, מסומן על הכרטיס
let sideKey = 'front'; // הצד שעורכים עכשיו
let cardIdx = 0; // הכרטיס שעורכים עכשיו (בסדרה)
const curCard = () => state.cards[Math.min(cardIdx, state.cards.length - 1)];
const side = () => curCard().sides[editSides(state).includes(sideKey) ? sideKey : 'front'];
const uploadedFonts = [];
const uploadedFontData = {}; // שם גופן -> הקובץ, לקובץ הגיבוי

// ---------- שמירה בענן ----------
// כל שינוי מסמן את העיצוב כ"לשמירה", והשמירה עצמה יוצאת שנייה אחרי השינוי האחרון
const dirty = new Set();
let lastSaveError = 0;
function persist(...list) {
  if (account !== 'user') return;
  // בעיצוב ששותף איתי בלי הרשאת עריכה לא שומרים כלום
  for (const d of list.length ? list : [state]) if (d && d.saved && canSave(d.id)) dirty.add(d.id);
  clearTimeout(persist.t);
  persist.t = setTimeout(flushSaves, 1000);
}
async function flushSaves() {
  clearTimeout(persist.t);
  if (account !== 'user' || !dirty.size) return;
  const ids = [...dirty];
  dirty.clear();
  await Promise.all(ids.map(async id => {
    const d = designs.find(x => x.id === id);
    const sh = !d && sharedItems.find(x => x.design.id === id);
    if (!d && !sh) return;
    try {
      const target = d || sh.design;
      const owner = d ? Cloud.user.uid : sh.share.owner;
      // עיצוב משותף: לפני השמירה ממזגים שינויים שהשותף שמר בינתיים, כדי לא למחוק אותם
      const shared = isSharedDesign(target.id);
      if (shared) {
        await mergeBeforeSave(owner, target);
        target.parentRev = syncRev[target.id] || null;
        target.rev = newId();
      }
      if (d) await Cloud.saveDesign(d); else await Cloud.saveShared(sh.share.owner, sh.design);
      if (shared) { syncBase[target.id] = plainJson(target); syncRev[target.id] = target.rev; knownRev(target.rev, syncBase[target.id]); }
    }
    catch (e) {
      console.warn('השמירה בענן נכשלה', e);
      dirty.add(id);
      if (Date.now() - lastSaveError > 15000) { lastSaveError = Date.now(); toast('השמירה בענן לא הצליחה. ננסה שוב עוד רגע', 4000); }
      clearTimeout(persist.t);
      persist.t = setTimeout(flushSaves, 8000);
    }
  }));
}
function removeFromCloud(ids) {
  if (account !== 'user') return;
  for (const id of ids) { dirty.delete(id); Cloud.deleteDesign(id).catch(e => console.warn('המחיקה בענן נכשלה', e)); }
}

// נקרא אחרי כל שינוי בעיצוב הפתוח: שומר אותו אוטומטית
function touch(quiet = false) {
  if (sharedCtx && sharedCtx.role !== 'edit') return;
  state.updated = Date.now();
  if (!state.saved) { state.saved = true; designs.unshift(state); }
  persist();
  updateCounts();
  const el = document.getElementById('savedNote');
  // אורח: שום דבר לא נשמר אחרי סגירת הדף, אז לא כותבים "נשמר"
  el.textContent = account === 'guest' ? 'אורח: לא נשמר' : 'נשמר ✓';
  if (account === 'guest') showGuestNudge();
  // בלחיצה על "שמירה" ההודעה פורחת מהכפתור, ולכן לא מציגים אותה גם בצד
  if (quiet) { clearTimeout(touch.t); el.classList.remove('on'); return; }
  // כשהתזכורת לאורח פתוחה היא כבר אומרת את זה, ולא מציגים עוד הודעה מעליה
  if (!document.getElementById('guestNudge').hidden) return;
  el.classList.add('on');
  clearTimeout(touch.t);
  touch.t = setTimeout(() => el.classList.remove('on'), 1500);
}

// ---------- גופנים ----------
function allFonts() {
  return [
    ...BUILTIN_FONTS,
    ...MY_FONTS.map(f => ({ name: f.name, label: f.name })),
    ...uploadedFonts.map(n => ({ name: n, label: n + ' (מהמחשב)' })),
  ];
}

async function loadMyFonts() {
  for (const f of MY_FONTS) {
    try {
      const face = new FontFace(f.name, `url("${f.file}")`);
      document.fonts.add(await face.load());
    } catch (e) { console.warn('לא הצלחתי לטעון גופן', f, e); }
  }
}

// גופנים שנטענו מהמחשב נשמרים בענן של המשתמש המחובר (לא בדפדפן)
async function saveUploadedFont(name, data) {
  if (account === 'user') await Cloud.saveFont(name, data);
}
async function restoreUploadedFonts() {
  if (account !== 'user') return;
  try {
    for (const { name, data } of await Cloud.loadFonts()) await addFontFace(name, data);
  } catch (e) { console.warn('לא הצלחתי לשחזר גופנים', e); }
}
async function addFontFace(name, data) {
  const face = new FontFace(name, data);
  document.fonts.add(await face.load());
  uploadedFontData[name] = data;
  if (!uploadedFonts.includes(name)) uploadedFonts.push(name);
}

// ---------- מידות, שכבות ומיקום הטקסט ----------
const measureCtx = document.createElement('canvas').getContext('2d');

const customSize = d => ({ id: 'custom', name: 'גודל אחר', mm: d.mm || [100, 150], note: '' });
const knownSize = d => d.size === 'custom' || SIZES.some(s => s.id === d.size);
function sizeOf(d) {
  const sz = d.size === 'custom' ? customSize(d) : SIZES.find(s => s.id === d.size) || SIZES[0];
  return { ...sz, w: sz.mm[0] * 10, h: sz.mm[1] * 10 };
}
const kindOf = d => KINDS.find(k => k.id === d.kind) || KINDS[0];
const layersOf = s => s.layers.map(id => LAYERS.find(l => l.id === id)).filter(Boolean);
// התבנית הראשונה שנבחרה בצד קובעת את מיקום הטקסט ואת צבע הרקע
const leadOf = s => layersOf(s).find(l => l.text);
const bgOf = s => layersOf(s).find(l => l.bg)?.bg || P.cream;
const cornerRadius = d => (CORNERS[d.corners || 0]?.r || 0) * scaleOf(sizeOf(d).w, sizeOf(d).h);

function rawFieldStyle(d, s, key) {
  const { w, h } = sizeOf(d);
  const lead = leadOf(s);
  // תבנית מסובבת: הטקסט עובר למרכז, כי המקום שתוכנן לו כבר לא פנוי
  const base = (lead && !rotOf(s, lead.id) ? lead.text(w, h) : defaultText(w, h))[baseKeyOf(s, key)];
  const f = s.fields[key];
  // יישור ומיקום: כל שלושת הטקסטים זזים יחד, והיישור הוא לפי רוחב הכותרת
  const block = (lead && !rotOf(s, lead.id) ? lead.text(w, h) : defaultText(w, h)).title;
  const align = s.align || 'center';
  const x = align === 'right' ? block.x + block.w / 2 : align === 'left' ? block.x - block.w / 2 : base.x;
  return {
    font: f.font || base.font,
    // טקסט לא יורד מתחת ל-2.4 מ"מ (כ-7 נקודות), אחרת בכרטיס קטן (כרטיס ביקור, סימנייה) הוא יוצא לא קריא בהדפסה
    size: Math.round(Math.max(base.size, MIN_BASE_TEXT) * (f.scale || 1)),
    color: palColor(d, s.color || base.color),
    x: x + (f.dx || 0), y: base.y + (s.textDy || 0) * h * TEXT_STEP + (f.dy || 0), w: base.w, align,
  };
}
const MIN_BASE_TEXT = 24;

// ---------- טקסט שמתאים את עצמו ----------
// טקסט שלא נכנס למקום שלו קטן מעצמו: מילה ארוכה מרוחב השורה, כותרת או שורה תחתונה שנשברות ליותר משתי שורות,
// או טקסט ארוך שהיה עולה על הכותרת או על השורה התחתונה. לא קטן מתחת ל-55% ולא מתחת לגודל שקריא בהדפסה.
const FIT_MIN = 0.55;
const fitCache = new Map();
function fieldStyle(d, s, key) {
  const st = rawFieldStyle(d, s, key);
  const text = (s.fields[key].text || '').trim();
  if (!text) return st;
  const { h } = sizeOf(d);
  const base = baseKeyOf(s, key);
  const maxLines = base === 'body' ? Infinity : 2;
  let maxH = Infinity;
  if (key === 'body') {
    // המקום בין הכותרת לשורה התחתונה (או קצה הכרטיס, אם הן ריקות או הוזזו לצד השני)
    let top = h * 0.06, bottom = h * 0.94;
    if (s.fields.title && s.fields.title.text.trim()) {
      const t = rawFieldStyle(d, s, 'title');
      const tl = layoutText(s.fields.title.text, t).filter(l => l.text);
      const tb = tl.length ? tl[tl.length - 1].y + t.size * 0.3 : t.y;
      if (tb < st.y) top = Math.max(top, tb);
    }
    if (s.fields.sign && s.fields.sign.text.trim()) {
      const g = rawFieldStyle(d, s, 'sign');
      const gl = layoutText(s.fields.sign.text, g).filter(l => l.text);
      const gt = gl.length ? gl[0].y - g.size * 1.05 : g.y;
      if (gt > st.y) bottom = Math.min(bottom, gt);
    }
    maxH = Math.max(h * 0.12, 2 * Math.min(st.y - top, bottom - st.y));
  }
  const ck = [text, st.font, st.size, Math.round(st.w), maxLines, Math.round(maxH)].join('|');
  let size = fitCache.get(ck);
  if (size == null) {
    size = st.size;
    const floor = Math.min(st.size, Math.max(MIN_TEXT, st.size * FIT_MIN));
    const words = text.split(/\s+/).filter(Boolean);
    for (;;) {
      measureCtx.font = cssFont(st.font, size);
      const wide = words.some(wd => measureCtx.measureText(wd).width > st.w);
      const lines = wide ? [] : layoutText(text, { ...st, size });
      if (!wide && lines.length <= maxLines && lines.length * size * LINE_HEIGHT <= maxH) break;
      if (size <= floor) { size = floor; break; }
      size = Math.max(floor, Math.round(size * 0.94));
    }
    if (fitCache.size > 800) fitCache.clear();
    fitCache.set(ck, size);
  }
  return size === st.size ? st : { ...st, size, fitted: true };
}
const TEXT_STEP = 0.04; // כל לחיצה על "למעלה" או "למטה" מזיזה את הטקסט ב-4% מגובה הכרטיס

// ---------- פלטות צבע ----------
// ערכה שיצרו לבד נשמרת גם בתוך העיצוב (palColors), כך שהוא נראה נכון בכל מקום
const paletteOf = d => d.palColors ? { id: d.palette, name: '', colors: d.palColors }
  : allPalettes().find(p => p.id === d.palette) || PALETTES[0];
const paletteMaps = {};
function palMap(d) {
  const pal = paletteOf(d);
  if (pal.id === 'warm') return null;
  const key = pal.id + Object.values(pal.colors).join();
  return paletteMaps[key] ||= Object.fromEntries(Object.keys(PALETTE).map(k => [PALETTE[k], pal.colors[k]]));
}
function palColor(d, c) {
  const m = palMap(d);
  return (m && c && m[c.toUpperCase()]) || c;
}
const applyPalette = (d, svg) => { const m = palMap(d); return m ? svg.replace(/#[0-9A-F]{6}/g, c => m[c] || c) : svg; };

// התיבה שתופס כל טקסט על הכרטיס: לסימון הטקסט הנבחר וללחיצה על הכרטיס
function fieldBox(d, s, key) {
  const st = fieldStyle(d, s, key);
  const lines = layoutText(s.fields[key].text, st).filter(l => l.text);
  measureCtx.font = cssFont(st.font, st.size);
  let w = Math.max(0, ...lines.map(l => measureCtx.measureText(l.text).width));
  let top = st.y - st.size * 0.6, bottom = st.y + st.size * 0.6;
  if (lines.length) { top = lines[0].y - st.size * 0.95; bottom = lines[lines.length - 1].y + st.size * 0.35; }
  else w = st.w * 0.5;
  const x1 = st.align === 'right' ? st.x - w : st.align === 'left' ? st.x : st.x - w / 2;
  const pad = st.size * 0.25;
  return { x: x1 - pad, y: top - pad, w: w + pad * 2, h: bottom - top + pad * 2 };
}

const cssFont = (name, size) => `${size}px "${name}"`;

// מפרק טקסט לשורות לפי רוחב, ומחזיר שורות עם גובה (קו בסיס) לכל אחת
// שבירת שורות מאוזנת: כשפסקה נשברת לכמה שורות, מצמצמים את הרוחב כל עוד מספר השורות לא גדל,
// כך שהשורות יוצאות באורך דומה ולא נשארת מילה אחת לבד בשורה האחרונה
function wrapPara(words, width) {
  const out = [];
  let cur = words[0];
  for (const w of words.slice(1)) {
    const test = cur + ' ' + w;
    if (measureCtx.measureText(test).width > width) { out.push(cur); cur = w; }
    else cur = test;
  }
  out.push(cur);
  return out;
}
const wrapCache = new Map();
// מדידות שנעשו לפני שהגופן נטען לא נכונות: כשגופן נטען מוחקים את מה שנשמר
if (document.fonts) document.fonts.addEventListener('loadingdone', () => { wrapCache.clear(); fitCache.clear(); });
function wrapText(text, st) {
  const ck = [text, st.font, st.size, Math.round(st.w)].join('|');
  const hit = wrapCache.get(ck);
  if (hit) return hit;
  measureCtx.font = cssFont(st.font, st.size);
  const lines = [];
  for (const para of (text || '').split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { lines.push(''); continue; }
    let best = wrapPara(words, st.w);
    if (best.length > 1) {
      let lo = st.w * 0.45, hi = st.w;
      for (let i = 0; i < 9; i++) {
        const mid = (lo + hi) / 2;
        if (wrapPara(words, mid).length === best.length) hi = mid; else lo = mid;
      }
      best = wrapPara(words, hi);
    }
    lines.push(...best);
  }
  if (wrapCache.size > 800) wrapCache.clear();
  wrapCache.set(ck, lines);
  return lines;
}
function layoutText(text, st) {
  const lines = wrapText(text, st);
  const lh = st.size * LINE_HEIGHT;
  const top = st.y - (lines.length * lh) / 2;
  return lines.map((t, i) => ({ text: t, y: top + lh * i + lh / 2 + st.size * 0.35 }));
}

function escapeXml(s) {
  return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// כל "seed" מחליף בין צבעי הצורות, בתוך אותה פלטה חום-כתום
function recolor(svg, seed) {
  if (!seed) return svg;
  const from = [P.orange, P.rust, P.peach, P.brown, P.dark];
  const to = from.slice();
  const rnd = seededRandom(seed);
  for (let i = to.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [to[i], to[j]] = [to[j], to[i]];
  }
  const map = Object.fromEntries(from.map((c, i) => [c, to[i]]));
  return svg.replace(/#[0-9A-F]{6}/g, c => map[c] || c);
}

// ---------- ציור צד של כרטיס ----------
// סיבוב שכבה ב-90, 180 או 270 מעלות. ב-90 ו-270 מציירים אותה על כרטיס "הפוך" ואז מסובבים, כך שהיא ממלאת את הכרטיס.
const rotOf = (s, id) => (s.rot && s.rot[id]) || 0;
function rotated(layer, W, H, s) {
  const deg = rotOf(s, layer.id);
  if (deg === 90) return `<g transform="translate(${W} 0) rotate(90)">${layer.shapes(H, W, s.seed)}</g>`;
  if (deg === 180) return `<g transform="rotate(180 ${W / 2} ${H / 2})">${layer.shapes(W, H, s.seed)}</g>`;
  if (deg === 270) return `<g transform="translate(0 ${H}) rotate(-90)">${layer.shapes(H, W, s.seed)}</g>`;
  return layer.shapes(W, H, s.seed);
}

// ---------- עריכת צורות בתבנית ----------
// כל צורה בתבנית (עיגול, קו, מלבן...) מזוהה לפי המספר הסידורי שלה בתוך השכבה.
// עריכה נשמרת בצד: s.edits[layerId][i] = { c: תפקיד צבע או 'none', dx, dy }.
// הצבע נשמר כתפקיד בפלטה (כתום, חום...), כך שהחלפת ערכת צבעים משנה גם אותו.
const SHAPE_TAG = /<(path|circle|rect|ellipse|line|polyline|polygon)\b([^>]*?)(\/?)>/g;
// הזזה בכרטיס מתורגמת לכיוון של השכבה כשהיא מסובבת
function toLayerDelta(deg, dx, dy) {
  if (deg === 90) return [dy, -dx];
  if (deg === 180) return [-dx, -dy];
  if (deg === 270) return [-dy, dx];
  return [dx, dy];
}
function applyShapeEdits(svg, lid, edits, tag, selIdx) {
  if (!edits && !tag) return svg;
  let i = -1;
  return svg.replace(SHAPE_TAG, (m, name, attrs, close) => {
    i++;
    const e = edits && edits[i];
    if (e) {
      if (e.c) {
        const col = e.c === 'none' ? 'none' : P[e.c];
        const fill = /\sfill="([^"]*)"/.exec(attrs), stroke = /\sstroke="([^"]*)"/.exec(attrs);
        const target = fill && fill[1] !== 'none' ? 'fill' : stroke ? 'stroke' : 'fill';
        attrs = new RegExp(`\\s${target}="[^"]*"`).test(attrs)
          ? attrs.replace(new RegExp(`(\\s${target}=")[^"]*"`), `$1${col}"`)
          : attrs + ` ${target}="${col}"`;
      }
      if (e.dx || e.dy) {
        const t = `translate(${n(e.dx || 0)} ${n(e.dy || 0)})`;
        attrs = /\stransform="/.test(attrs) ? attrs.replace(/(\stransform=")/, `$1${t} `) : attrs + ` transform="${t}"`;
      }
    }
    if (tag) attrs += ` data-s="${lid}:${i}"` + (i === selIdx ? ' data-sel="1"' : '');
    return `<${name}${attrs}${close}>`;
  });
}

// הקטנה יחסית של כל התוכן בצד (1 = רגיל). מעבר מנקודה בכרטיס לנקודה בתוכן ובחזרה.
const fitOf = s => (s && s.fit > 0 && s.fit < 1 ? s.fit : 1);
function fitTransform(d, s) {
  const k = fitOf(s);
  if (k === 1) return '';
  const { w: W, h: H } = sizeOf(d);
  return `translate(${n(W / 2 * (1 - k))} ${n(H / 2 * (1 - k))}) scale(${k})`;
}
function fromCard(d, s, x, y) {
  const k = fitOf(s), { w: W, h: H } = sizeOf(d);
  return { x: W / 2 + (x - W / 2) / k, y: H / 2 + (y - H / 2) / k };
}
let clipCounter = 0;
const ANCHOR = { center: 'middle', right: 'start', left: 'end' }; // הכיוון הוא מימין לשמאל, ולכן "start" הוא ימין
// bleed = שוליים לחיתוך (ביחידות של 0.1 מ"מ). הרקע ממלא גם את השוליים, והעיצוב נשאר בדיוק כמו במסך.
// הטקסט נשאר במקומו ביחס לקו החיתוך.
function cardSvg(d, s, opts = {}) {
  return s.panels ? panelsSvg(d, s, opts) : sideSvg(d, s, opts);
}
function sideSvg(d, s, { withText = true, rounded = true, focus = null, bleed = 0, guide = false, sel = -1, tagShapes = false, selShape = null } = {}) {
  const { w: W, h: H } = sizeOf(d);
  const b = bleed;
  const r = rounded && !b ? cornerRadius(d) : 0;
  const clip = 'c' + ++clipCounter;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-b} ${-b} ${W + 2 * b} ${H + 2 * b}" width="${W + 2 * b}" height="${H + 2 * b}">`;
  if (r) svg += `<defs><clipPath id="${clip}"><rect width="${W}" height="${H}" rx="${n(r)}"/></clipPath></defs><g clip-path="url(#${clip})">`;
  svg += `<rect x="${-b}" y="${-b}" width="${W + 2 * b}" height="${H + 2 * b}" fill="${bgOf(s)}"/>`;
  // הקטנה יחסית (s.fit): כל העיצוב, התמונות והטקסט קטנים יחד סביב מרכז הכרטיס, והרקע ממשיך למלא עד הקצה
  const ft = fitTransform(d, s);
  if (ft) svg += `<g transform="${ft}">`;
  for (const layer of layersOf(s)) {
    // העיצוב מצויר תמיד בגודל הכרטיס, בדיוק כמו במסך. עם שוליים לחיתוך הרקע ממשיך אל השוליים,
    // וצורות שיוצאות מהכרטיס ממשיכות לתוכם מעצמן. (פעם העיצוב צויר מחדש בגודל גדול יותר, וזה הזיז אותו ביחס לטקסט.)
    svg += applyShapeEdits(recolor(rotated(layer, W, H, s), s.seed), layer.id,
      s.edits && s.edits[layer.id], tagShapes, selShape && selShape.lid === layer.id ? selShape.i : -1);
  }
  // צורות, קווים מתמונה ואובייקטים גזורים מהתבניות שלי (studio.js). מצוירים מעל התבניות, בצבעי הפלטה.
  if (s.items && typeof itemsSvg === 'function') svg += recolor(itemsSvg(W, H, s, tagShapes), s.seed);
  const pics = imagesSvg(s);
  if (withText) {
    for (const key of fieldKeys(s)) {
      const st = fieldStyle(d, s, key);
      for (const ln of layoutText(s.fields[key].text, st)) {
        if (!ln.text) continue;
        svg += `<text data-f="${key}" x="${n(st.x)}" y="${n(ln.y)}" text-anchor="${ANCHOR[st.align]}" direction="rtl" ` +
          `font-family="'${escapeXml(st.font)}'" font-size="${st.size}" fill="${st.color}">${escapeXml(ln.text)}</text>`;
      }
    }
  }
  svg += '<!--pics-->';
  if (ft) svg += '</g>';
  if (r) svg += '</g>';
  svg = applyPalette(d, svg);
  // התמונות נכנסות אחרי החלפת הצבעים, כדי שהפלטה לא תיגע בהן. הן מתחת לטקסט.
  if (pics) {
    const at = svg.indexOf('<text');
    const end = at >= 0 ? at : svg.indexOf('<!--pics-->');
    svg = svg.slice(0, end) + pics + svg.slice(end);
  }
  svg += qrSvg(d, s);
  if (sel >= 0 && s.images && s.images[sel]) {
    const bx = imageBox(s.images[sel]), k = scaleOf(W, H);
    svg += `<rect class="sel-box" ${ft ? `transform="${ft}" ` : ''} x="${n(bx.x)}" y="${n(bx.y)}" width="${n(bx.w)}" height="${n(bx.h)}" fill="none" stroke="#E8741C" ` +
      `stroke-width="${n(5 * k)}" stroke-dasharray="${n(18 * k)} ${n(12 * k)}"/>`;
  }
  // קו מקווקו: האזור הבטוח לטקסט כשמכינים קובץ לבית דפוס (רק במסך)
  if (guide) {
    const g = safeEdgeOf(d), k = scaleOf(W, H);
    svg += `<rect x="${g}" y="${g}" width="${W - 2 * g}" height="${H - 2 * g}" fill="none" stroke="#2A7FBF" stroke-opacity="0.55" ` +
      `stroke-width="${n(3 * k)}" stroke-dasharray="${n(10 * k)} ${n(8 * k)}"/>`;
  }
  // סימון הטקסט שעורכים עכשיו (רק במסך, לא בהדפסה)
  if (focus && withText) {
    const b = fieldBox(d, s, focus);
    const k = scaleOf(W, H);
    svg += `<rect class="focus-box" ${ft ? `transform="${ft}" ` : ''}x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${n(b.h)}" rx="${n(14 * k)}" fill="rgba(232,116,28,0.08)" ` +
      `stroke="#E8741C" stroke-width="${n(5 * k)}" stroke-dasharray="${n(18 * k)} ${n(12 * k)}"/>`;
  }
  return svg + '</svg>';
}

// כרטיס חד צדדי (d.oneSided): אין לו גב. מה שהיה בגב נשמר, וחוזר אם עוברים שוב לדו צדדי
const noBack = (d, c) => !!d.oneSided || sideIsEmpty(c.sides.back);
// הצדדים שיש בהם משהו להדפיס או לבדוק (בכרטיס מתקפל כמו ספר: שער, בפנים, גב)
const sidesOf = (d, c) => d.fold === 'book' ? ['front', 'inside', 'back'].filter(k => k === 'front' || (c.sides[k] && !sideIsEmpty(c.sides[k])))
  : noBack(d, c) ? ['front'] : ['front', 'back'];
const sideIsEmpty = s => s.panels ? s.panels.every(p => sideIsEmpty(p.s)) : !s.layers.length && !Object.keys(s.items || {}).length && !(s.images || []).length && !(s.qr && s.qr.text) && fieldKeys(s).every(k => !s.fields[k].text.trim());

async function fontsReady(list = [state]) {
  await qrReady(list);
  const names = new Set();
  for (const d of list) for (const c of d.cards) for (const s of Object.values(c.sides)) for (const key of fieldKeys(s)) names.add(fieldStyle(d, s, key).font);
  await Promise.all([...names].map(nm => document.fonts.load(cssFont(nm, 40), 'אבג abc').catch(() => {})));
}

// גודל הערימה לפי צורת הכרטיס. לכרטיס לרוחב משאירים מקום למעלה לכרטיסים שמציצים, ולכרטיס לאורך משאירים מקום משמאל.
const isWide = d => { const sz = sizeOf(d); return sz.w > sz.h * 1.05; };
function styleStack(el, d) {
  const sz = sizeOf(d);
  const ratio = sz.w / sz.h;
  const r = cornerRadius(d);
  el.style.aspectRatio = `${sz.w} / ${sz.h}`;
  // רוחב מקסימלי לפי צורת הכרטיס, וגם לפי הגובה הפנוי (בטלפון הכרטיס קטן יותר כדי שיישאר מקום לעריכה)
  const cap = ratio > 1.05 ? '92%, 640px' : ratio > 0.9 ? '88%, 540px' : ratio > 0.5 ? '86%, 500px' : '80%, 270px';
  el.style.width = `min(${cap}, calc(var(--maxh) * ${ratio.toFixed(4)}))`;
  el.style.setProperty('--r', `${(r / sz.w) * 100}% / ${(r / sz.h) * 100}%`);
  el.classList.toggle('wide', isWide(d));
  el.classList.toggle('many', d.cards.length > 1 && settings.peek);
}

// ---------- סביבת עבודה במחשב ----------
// במחשב העורך ממלא בדיוק את גובה המסך: הכרטיס והכלים נראים יחד בלי לגלול את הדף.
// רק לוח הכלים נגלל בתוכו, והכרטיס מקבל את כל הגובה שנשאר אחרי הכפתורים שמעליו ומתחתיו.
const deskMQ = matchMedia('(min-width: 901px)');
let fitQueued = false;
function fitSoon() {
  if (fitQueued) return;
  fitQueued = true;
  requestAnimationFrame(() => { fitQueued = false; fitWorkspace(); });
}
function fitWorkspace() {
  const lay = document.getElementById('view-edit');
  const stage = lay.querySelector('.stage');
  const desk = deskMQ.matches;
  document.body.classList.toggle('desk-fit', desk);
  if (!desk) { stage.style.removeProperty('--maxh'); sizeGrid(); return; }
  if (lay.hidden) return;
  // כמה מקום תופסים הכותרת והפרסומת מעל העורך
  const head = Math.round(lay.getBoundingClientRect().top + scrollY);
  document.documentElement.style.setProperty('--head-h', head + 'px');
  const rowMode = settings.view === 'row';
  const cs = getComputedStyle(stage);
  const gap = parseFloat(cs.rowGap) || 0;
  let used = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom), n = 1;
  for (const el of stage.children) {
    if (el.id === 'stack' || el.id === 'cardGrid' || el.id === 'gridProbe' || el.querySelector('#cardRow') || !el.getClientRects().length) continue;
    used += el.offsetHeight; n++;
  }
  used += gap * (n - 1);
  const stack = document.getElementById('stack');
  if (rowMode) used += 26;                                   // ריווח השורה הנגללת
  else if (stack.classList.contains('many') && stack.classList.contains('wide')) used += 36;  // כרטיסים מציצים מלמעלה
  const k = Math.min(1, parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--card-k')) || 1);
  const free = Math.max(200, stage.clientHeight - used - 6);
  const v = Math.round(free * k) + 'px';
  if (stage.style.getPropertyValue('--maxh') !== v) { stage.style.setProperty('--maxh', v); applyZoom(); }
  sizeGrid();
}
// ---------- פס גרירה בין לוח הכלים לכרטיס (במחשב) ----------
// כמו בפאוורפוינט: גוררים את הפס כדי לתת יותר מקום לכרטיס או לכלים. הגודל נשמר בהגדרות.
// אפשר להקטין את הכלים עד רוחב של לשונית שלב אחת. אז הלשוניות והשורות נגללות לצדדים
const PANEL_W = { def: 460, min: 240, stageMin: 380 };
function panelMax() {
  const lay = document.getElementById('view-edit');
  const cs = getComputedStyle(lay);
  const inner = lay.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  return Math.max(PANEL_W.min, inner - PANEL_W.stageMin - 28);
}
function applyPanelW() {
  const w = settings.panelW;
  if (w) document.documentElement.style.setProperty('--panel-w', w + 'px');
  else document.documentElement.style.removeProperty('--panel-w');
}
function setupSplitter() {
  const bar = document.getElementById('splitter');
  const panel = document.querySelector('#view-edit .panel');
  const setW = w => {
    w = Math.round(Math.max(PANEL_W.min, Math.min(panelMax(), w)));
    settings.panelW = Math.abs(w - PANEL_W.def) < 6 ? 0 : w;
    applyPanelW();
    fitSoon();
  };
  let start = null;
  bar.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault();
    bar.setPointerCapture(e.pointerId);
    // האתר מימין לשמאל: הכלים מימין, אז גרירה שמאלה מגדילה אותם
    start = { x: e.clientX, w: panel.getBoundingClientRect().width };
    document.body.classList.add('splitting');
  });
  bar.addEventListener('pointermove', e => {
    if (!start) return;
    const rtl = getComputedStyle(bar.parentElement).direction === 'rtl';
    setW(start.w + (rtl ? start.x - e.clientX : e.clientX - start.x));
  });
  const end = () => {
    if (!start) return;
    start = null;
    document.body.classList.remove('splitting');
    saveSettings();
  };
  bar.addEventListener('pointerup', end);
  bar.addEventListener('pointercancel', end);
  bar.addEventListener('dblclick', () => { settings.panelW = 0; applyPanelW(); fitSoon(); saveSettings(); });
  bar.addEventListener('keydown', e => {
    const step = e.shiftKey ? 60 : 20;
    const dir = { ArrowLeft: 1, ArrowRight: -1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    setW(panel.getBoundingClientRect().width + dir * step);
    saveSettings();
  });
}

function setupWorkspace() {
  const ro = new ResizeObserver(fitSoon);
  const stage = document.querySelector('#view-edit .stage');
  [stage, document.querySelector('.top'), document.getElementById('adTop'), ...stage.children]
    .forEach(el => { if (el && el.id !== 'stack' && el.id !== 'cardGrid' && !el.querySelector('#cardRow')) ro.observe(el); });
  deskMQ.addEventListener('change', fitSoon);
  addEventListener('resize', fitSoon);
  setupSplitter();
  fitWorkspace();
}

// הכרטיסים הבאים בסדרה מציצים מאחורי הכרטיס הנוכחי, באותו צד
// מחליפים את הציור רק אם הוא באמת השתנה: בכל הקלדה מצוירים מחדש הכרטיס, הכרטיסים שמאחוריו והתמונות הקטנות,
// ורובם לא משתנים. (מזהה ה-clipPath משתנה בכל ציור, ולכן לא משווים אותו.)
function setSvg(el, svg) {
  const key = svg.replace(/(id="|#)c\d+/g, '$1');
  if (el._svgKey === key) return false;
  el._svgKey = key;
  el.innerHTML = svg;
  return true;
}

function renderStack() {
  const stack = document.getElementById('stack');
  const rowMode = settings.view === 'row', gridMode = settings.view === 'grid';
  stack.hidden = rowMode || gridMode;
  document.getElementById('cardRow').closest('.hs').hidden = !rowMode;
  document.getElementById('cardGrid').hidden = !gridMode;
  fitSoon();
  if (rowMode) { renderRow(); return; }
  if (gridMode) { renderGrid(); return; }
  styleStack(stack, state);
  const top = document.getElementById('card');
  const wide = isWide(state);
  const old = [...stack.querySelectorAll('.behind')];
  old.forEach(el => el.remove());
  for (let i = settings.peek ? 2 : 0; i >= 1; i--) {
    const c = state.cards[cardIdx + i];
    if (!c) continue;
    const el = old.shift() || document.createElement('div');
    el.className = 'card behind';
    setSvg(el, cardSvg(state, c.sides[sideKey]));
    el.style.transform = wide ? `translateY(${-i * 16}px) scale(${1 - i * 0.04})` : `translateX(${-i * 18}px) scale(${1 - i * 0.04})`;
    el.style.opacity = 1 - i * 0.18;
    stack.insertBefore(el, top);
  }
  setSvg(top, cardSvg(state, side(), { focus: focusField, guide: !!state.bleed, sel: currentStep === 'design' ? selImg : -1 }));
  // הגדלה נשמרת בזמן עריכה, ומתאפסת כשעוברים לכרטיס, לצד או לעיצוב אחר
  const key = [cardIdx, sideKey, state.size];
  if (zoom.state !== state || zoom.key.join() !== key.join()) { zoom.z = 1; zoom.x = 0; zoom.y = 0; }
  zoom.state = state; zoom.key = key;
  applyZoom();
}

// ---------- הגדלת הכרטיס (שתי אצבעות בטלפון, גלגלת בעכבר) ----------
const zoom = { z: 1, x: 0, y: 0, state: null, key: [] };
const ZOOM_MAX = 5;
function applyZoom() {
  const stack = document.getElementById('stack');
  const card = document.getElementById('card');
  const w = card.clientWidth, h = card.clientHeight;
  zoom.z = Math.min(ZOOM_MAX, Math.max(1, zoom.z));
  if (zoom.z < 1.02) { zoom.z = 1; zoom.x = 0; zoom.y = 0; }
  // לא נותנים לכרטיס לברוח מהמסגרת
  zoom.x = Math.min(0, Math.max(w * (1 - zoom.z), zoom.x));
  zoom.y = Math.min(0, Math.max(h * (1 - zoom.z), zoom.y));
  // מגדילים את הכרטיס כולו על המסך (לא רק את התוכן שבתוכו)
  if (zoom.z > 1 || zoom.shown) {
    card.style.transformOrigin = '0 0';
    card.style.transform = zoom.z === 1 ? '' : `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.z})`;
  }
  zoom.shown = zoom.z > 1;
  const zoomed = zoom.z > 1;
  stack.classList.toggle('zoomed', zoomed);
  const btn = document.getElementById('zoomReset');
  btn.hidden = !zoomed;
  btn.textContent = `↺ ${Math.round(zoom.z * 100)}%`;
}
// מגדילים או מקטינים סביב נקודה במסך, כך שמה שמתחת לאצבע או לעכבר נשאר במקומו
function zoomAt(z, clientX, clientY) {
  const r = document.getElementById('stack').getBoundingClientRect();
  const px = clientX - r.left, py = clientY - r.top;
  const nz = Math.min(ZOOM_MAX, Math.max(1, z));
  zoom.x = px - ((px - zoom.x) / zoom.z) * nz;
  zoom.y = py - ((py - zoom.y) / zoom.z) * nz;
  zoom.z = nz;
  applyZoom();
}
function resetZoom() {
  zoom.z = 1;
  const card = document.getElementById('card');
  card.style.transition = 'transform .2s ease-out';
  applyZoom();
  setTimeout(() => { card.style.transition = ''; }, 220);
}

let renderToken = 0;
async function render() {
  ensureInside(state);
  if (!editSides(state).includes(sideKey)) sideKey = 'front';
  syncLoc();
  const token = ++renderToken;
  await fontsReady();
  if (token !== renderToken) return;
  const s = side();
  renderStack();

  buildSizePicker();
  buildPrintLayout();
  renderSeries();
  if (!document.getElementById('layoutMenu').hidden) buildLayoutMenu();
  renderSuggest();
  buildImageRow();
  buildItemTools();
  const nameEl = document.getElementById('designName');
  if (document.activeElement !== nameEl) nameEl.value = state.name || '';
  document.querySelectorAll('.kind-chip').forEach(b => b.classList.toggle('active', b.dataset.id === state.kind));
  document.querySelectorAll('.corner-btn').forEach(b => b.classList.toggle('active', Number(b.dataset.c) === (state.corners || 0)));
  document.querySelectorAll('.side-btn').forEach(b => b.classList.toggle('active', b.dataset.side === sideKey));
  document.querySelectorAll('.faces-btn').forEach(b => b.classList.toggle('active', b.dataset.faces === (state.oneSided ? '1' : '2')));
  document.querySelector('.side-switch').hidden = editSides(state).length < 2;
  document.querySelector('.side-switch').classList.toggle('three', state.fold === 'book');
  document.querySelectorAll('.side-btn').forEach(b => { b.hidden = !editSides(state).includes(b.dataset.side); b.textContent = sideName(state, b.dataset.side); });
  document.getElementById('faces').closest('.faces-wrap').hidden = !!state.fold;
  buildFoldPicker();
  document.getElementById('swapSides').hidden = editSides(state).length < 2;
  document.querySelectorAll('.palette').forEach(b => b.classList.toggle('active', b.dataset.id === paletteOf(state).id));
  document.querySelectorAll('.align-btn').forEach(b => b.classList.toggle('active', b.dataset.a === (s.align || 'center')));

  // תמונות קטנות של כל שכבה, על הצד הנוכחי (בשורה, ובחלון הצף אם הוא פתוח)
  buildLayers();
  document.getElementById('applySeries').hidden = state.cards.length < 2;
  for (const t of myTemplates) {
    const btns = document.querySelectorAll(`.tpl[data-my="${t.id}"]`);
    if (!btns.length) continue;
    const svg = cardSvg(state, tplSide(t, s), { rounded: false });
    const on = myTplActive(s, t);
    for (const btn of btns) {
      setSvg(btn.querySelector('.thumb'), svg);
      btn.classList.toggle('active', on);
      btn.querySelector('.check').textContent = on ? '✓' : '+';
    }
  }
  for (const layer of LAYERS) {
    const btns = document.querySelectorAll(`.tpl[data-id="${layer.id}"]`);
    if (!btns.length) continue;
    const preview = { ...s, layers: [layer.id], images: [] };
    const svg = cardSvg(state, preview, { rounded: false });
    const on = s.layers.includes(layer.id);
    const deg = rotOf(s, layer.id);
    for (const btn of btns) {
      setSvg(btn.querySelector('.thumb'), svg);
      btn.classList.toggle('active', on);
      btn.querySelector('.check').textContent = on ? '✓' : '+';
      btn.querySelector('.rot-btn').textContent = deg ? `⟳ ${deg}°` : '⟳';
    }
  }
}

// כל שינוי בעיצוב עובר כאן: שומר צעד לביטול, מצייר ושומר
function changed() {
  if (!keepSuggestion) suggestion = null;
  maybeKeepVersion();
  recordHistory();
  render();
  touch();
}

// ---------- ביטול וחזרה ----------
// לפני כל שינוי שומרים עותק של העיצוב. הקלדה רצופה נחשבת לצעד אחד.
const hist = { undo: [], redo: [], base: null, last: 0 };
const HISTORY_MAX = 80;
const snap = () => JSON.stringify(state, (k, v) => (k === 'updated' || k === 'saved' || k === 'rev' || k === 'parentRev' ? undefined : v));
function resetHistory() {
  hist.undo = [];
  hist.redo = [];
  hist.base = snap();
  hist.last = 0;
  updateHistoryBtns();
}
function recordHistory() {
  const now = snap();
  if (now === hist.base) return;
  const typing = document.activeElement && document.activeElement.tagName === 'TEXTAREA';
  if (!typing || Date.now() - hist.last > 1200) {
    hist.undo.push(hist.base);
    if (hist.undo.length > HISTORY_MAX) hist.undo.shift();
  }
  hist.last = typing ? Date.now() : 0;
  hist.base = now;
  hist.redo = [];
  updateHistoryBtns();
}
function restoreSnapshot(json) {
  const keep = { saved: state.saved, updated: state.updated };
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, JSON.parse(json), keep);
  hist.base = json;
  hist.last = 0;
  cardIdx = Math.min(cardIdx, state.cards.length - 1);
  buildFields();
  buildColors();
  render();
  touch();
  updateHistoryBtns();
}
function undo() {
  if (!hist.undo.length) return;
  hist.redo.push(snap());
  restoreSnapshot(hist.undo.pop());
  toast('בוטל ↶');
}
function redo() {
  if (!hist.redo.length) return;
  hist.undo.push(snap());
  restoreSnapshot(hist.redo.pop());
}
function updateHistoryBtns() {
  document.getElementById('undo').disabled = !hist.undo.length;
  document.getElementById('redo').disabled = !hist.redo.length;
}

// ---------- גרסאות קודמות ----------
// ביטול וחזרה נשמרים רק בזיכרון. כדי שאפשר יהיה לחזור אחורה גם אחרי רענון, שומרים גרסה של העיצוב בענן:
// לפני כל שינוי גורף (החלה על הסדרה, החלפת פנים וגב, תיקון אוטומטי וכו'), ובעבודה רגילה פעם בעשר דקות.
// אורח: הגרסאות נשמרות רק בזיכרון, עד סגירת הדף.
const VERSION_EVERY = 10 * 60e3;
const VERSIONS_MAX = 30;
const guestVersions = {};
const versionMark = {}; // מזהה עיצוב -> { at, json } של הגרסה האחרונה שנשמרה
function keepVersion(reason = '', d = state, json = null) {
  if (!d || !d.saved || (sharedCtx && sharedCtx.role !== 'edit')) return;
  json = json || JSON.stringify(d, (k, v) => (k === 'updated' || k === 'saved' ? undefined : v));
  const mark = versionMark[d.id];
  if (mark && mark.json === json) return;
  versionMark[d.id] = { at: Date.now(), json };
  if (account === 'user') {
    Cloud.saveVersion(d.id, json, reason, sharedCtx ? sharedCtx.owner : undefined).catch(e => console.warn('שמירת גרסה נכשלה', e));
  } else {
    const list = guestVersions[d.id] || (guestVersions[d.id] = []);
    list.unshift({ id: String(Date.now()), at: Date.now(), json, reason });
    list.splice(VERSIONS_MAX);
  }
}
// בעבודה רגילה: שומרים את המצב שלפני השינוי, אם עברו עשר דקות מהגרסה הקודמת
function maybeKeepVersion() {
  const mark = versionMark[state.id];
  if (!mark) { versionMark[state.id] = { at: Date.now(), json: '' }; return keepVersion('', state, hist.base); }
  if (Date.now() - mark.at > VERSION_EVERY) keepVersion('', state, hist.base);
}

async function openVersions() {
  const body = openSheet('גרסאות קודמות', '<p class="hint-small">טוען...</p>');
  let list = [];
  try {
    list = account === 'user' ? await Cloud.listVersions(state.id, sharedCtx ? sharedCtx.owner : undefined) : (guestVersions[state.id] || []);
  } catch (e) {
    console.warn(e);
    body.innerHTML = '<p class="empty small">לא הצלחתי לטעון את הגרסאות.</p>';
    return;
  }
  if (!list.length) {
    body.innerHTML = '<p class="empty small">עוד אין גרסאות קודמות. גרסה נשמרת לפני כל שינוי גורף, ופעם בעשר דקות של עבודה.</p>';
    return;
  }
  body.innerHTML = `<p class="hint-small">בחרו גרסה כדי לחזור אליה. המצב של עכשיו נשמר קודם כגרסה, כך שאפשר לחזור גם אליו.</p>
    <div class="versions">${list.map((v, i) => {
      let d = null;
      try { d = upgrade(JSON.parse(v.json)); } catch (e) { return ''; }
      const c = d.cards[0];
      return `<button class="version" data-i="${i}"><span class="v-thumb" style="aspect-ratio:${sizeOf(d).w}/${sizeOf(d).h}">${cardSvg(d, c.sides.front, { rounded: false })}</span>
        <span class="v-text"><b>${escapeXml(formatDate(v.at))}</b><span>${escapeXml(v.reason || 'שמירה במהלך העבודה')}</span>
        <span>${d.cards.length > 1 ? `${d.cards.length} כרטיסים` : 'כרטיס אחד'}</span></span></button>`;
    }).join('')}</div>`;
  for (const b of body.querySelectorAll('.version')) b.onclick = () => {
    const v = list[Number(b.dataset.i)];
    closeSheet();
    confirmThen({ title: 'לחזור לגרסה הזו?', text: `העיצוב יחזור למצב של ${formatDate(v.at)}. המצב של עכשיו נשמר כגרסה, ואפשר גם ↶.`, ok: 'לחזור לגרסה' }, () => {
      keepVersion('לפני חזרה לגרסה קודמת');
      const keepId = state.id;
      const json = JSON.stringify({ ...upgrade(JSON.parse(v.json)), id: keepId });
      hist.undo.push(snap());
      hist.redo = [];
      restoreSnapshot(json);
      toast('חזרתם לגרסה הקודמת');
    });
  };
}

// ---------- שלבי העריכה (לשוניות) ----------
let currentStep = 'kind';
// ---------- מעברים חלקים ----------
// מעבר רך ופשוט: התוכן הקודם דוהה במקומו, ואז החדש מופיע בדהייה עם תזוזה קטנה.
// רק opacity ו-transform (Web Animations), בלי להזיז אלמנטים ממקומם ובלי שכבות זמניות,
// כך ששום דבר לא "קופץ" בצדדים. העבודה הכבדה (ציור הכרטיס, הגלריה) נעשית כשהמסך שקוף.
const EASE = 'cubic-bezier(.2, .8, .2, 1)';
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const OFFSET = { 'from-left': [-1, 0], 'from-right': [1, 0], rise: [0, 1] };
function slideIn(el, dir) {
  if (!el || !OFFSET[dir] || reducedMotion()) return;
  const [dx, dy] = OFFSET[dir];
  el.getAnimations().forEach(a => a.cancel());
  el.animate([
    { transform: `translate3d(${dx * 14}px, ${dy * 12}px, 0)`, opacity: 0 },
    { transform: 'none', opacity: 1 },
  ], { duration: 320, easing: EASE });
}
function fadeOut(el) {
  if (!el || reducedMotion()) return Promise.resolve();
  el.getAnimations().forEach(a => a.cancel());
  const a = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 130, easing: 'ease-in', fill: 'forwards' });
  return a.finished.then(() => a, () => a);
}
const STEP_ORDER = () => [...document.querySelectorAll('.step-tab')].map(b => b.dataset.step);

function showStep(name) {
  if (name !== 'design') closeLayerPanel();
  const order = STEP_ORDER(), from = order.indexOf(currentStep), to = order.indexOf(name);
  currentStep = name;
  syncLoc();
  document.querySelectorAll('.step-tab').forEach(b => b.classList.toggle('active', b.dataset.step === name));
  // כשהלשוניות צרות ונגללות: הלשונית הפעילה נגללת לתוך התצוגה
  const tabs = document.getElementById('stepTabs'), act = tabs.querySelector('.step-tab.active');
  if (act && tabs.scrollWidth > tabs.clientWidth + 2) {
    const tr = tabs.getBoundingClientRect(), ar = act.getBoundingClientRect();
    if (ar.left < tr.left || ar.right > tr.right) tabs.scrollBy({ left: ar.left + ar.width / 2 - (tr.left + tr.width / 2), behavior: 'smooth' });
  }
  document.querySelectorAll('.panel .step').forEach(el => (el.hidden = el.dataset.step !== name));
  if (name !== 'text' && focusField) focusField = null;
  renderStack();
  if (name === 'text') document.querySelectorAll('#fields textarea').forEach(autoGrow);
  // במחשב לוח הכלים נגלל בתוכו: שלב חדש נפתח מלמעלה
  if (from >= 0 && to !== from) {
    document.querySelector('.panel').scrollTop = 0;
    const st = document.querySelector(`.panel .step[data-step="${name}"]`);
    if (st) st.scrollTop = 0;
  }
  if (from >= 0 && to !== from) slideIn(document.querySelector(`.panel .step[data-step="${name}"]`), to > from ? 'from-left' : 'from-right');
}

// ---------- המקום באתר נשמר בכתובת ----------
// אחרי ריענון חוזרים בדיוק לאותו מקום: אזור, שלב, עיצוב, כרטיס בסדרה, צד, ועמוד בהגדרות.
// נשמר רק בכתובת הדף (#v=edit&s=text&d=...), לא באחסון של הדפדפן
function parseLoc(h) {
  const p = new URLSearchParams((h || '').replace(/^#/, ''));
  return { view: p.get('v'), step: p.get('s'), set: p.get('set'), design: p.get('d'), card: Math.max(0, parseInt(p.get('c'), 10) || 0), side: p.get('f') };
}
const START_LOC = parseLoc(location.hash);
let locReady = false;   // עד שהחשבון נטען לא כותבים לכתובת, כדי לא לדרוס את המקום שחוזרים אליו
let locUsed = false;    // המקום מהכתובת משוחזר רק פעם אחת, בכניסה הראשונה
function locHash() {
  const p = new URLSearchParams();
  p.set('v', currentView);
  if (currentView === 'edit') {
    p.set('s', currentStep);
    if (state && state.id) p.set('d', state.id);
    if (cardIdx) p.set('c', cardIdx);
    if (sideKey !== 'front') p.set('f', sideKey);
  }
  if (currentView === 'settings') p.set('set', setSection);
  return '#' + p.toString();
}
function syncLoc() {
  if (!locReady) return;
  clearTimeout(syncLoc.t);
  syncLoc.t = setTimeout(() => {
    const h = locHash();
    if (h !== location.hash) history.replaceState(history.state, '', h);
  }, 200);
}
// העיצוב, הכרטיס והצד מהכתובת (רק אם העיצוב נמצא ולא בפח)
function locDesign() {
  if (locUsed || !START_LOC.design) return null;
  return designs.find(d => d.id === START_LOC.design && !d.deleted) || null;
}
function restoreLoc() {
  const L = START_LOC;
  if (!locUsed) {
    locUsed = true;
    if (L.set && SET_SECTIONS.some(x => x.id === L.set)) setSection = L.set;
    if (L.step && STEP_ORDER().includes(L.step) && L.step !== currentStep) showStep(L.step);
    if (['edit', 'mine', 'trash', 'settings'].includes(L.view) && L.view !== currentView) showView(L.view);
  }
  locReady = true;
  syncLoc();
}

// ---------- אזורים (לשוניות) ----------
// כל מעבר בין אזורים נרשם בהיסטוריה, כך שכפתור "חזרה" של הטלפון חוזר לאזור הקודם
function showView(name, anim, fromHistory) {
  if (name === 'settings' && currentView !== 'settings') viewBeforeSettings = currentView;
  if (!fromHistory && name !== currentView) history.pushState({ view: name }, '', location.hash);
  // כל מעבר בין אזורים מחליק פנימה בעדינות: לפי סדר הלשוניות, וההגדרות עולות מלמטה
  if (!anim && name !== currentView) {
    const a = VIEW_ORDER.indexOf(currentView), b = VIEW_ORDER.indexOf(name);
    anim = a < 0 || b < 0 ? 'rise' : b > a ? 'from-left' : 'from-right';
  }
  const changed = name !== currentView;
  currentView = name;
  const token = showView.token = (showView.token || 0) + 1;
  for (const t of document.querySelectorAll('.tab')) t.classList.toggle('active', t.dataset.view === name);
  document.getElementById('accountBtn').classList.toggle('active', name === 'settings');
  setAccountTitle();
  const oldEl = changed ? document.querySelector('.view:not([hidden])') : null;
  const swap = fade => {
    if (token !== showView.token) return;   // בינתיים נבחר אזור אחר
    if (name !== 'edit') closeLayerPanel();
    for (const v of document.querySelectorAll('.view')) { v.getAnimations().forEach(a => a.cancel()); v.hidden = v.id !== 'view-' + name; }
    // בהגדרות מסתירים את פס האזורים: חוזרים בלחיצה על כפתור המשתמש (שמראה אז עט)
    document.body.classList.toggle('in-settings', name === 'settings');
    if (name === 'settings') buildSettingsPage();
    if (name === 'mine' || name === 'trash') renderGallery(name);
    if (name === 'edit') { render(); fitSoon(); }
    updateCounts();
    syncLoc();
    window.scrollTo(0, 0);
    if (oldEl) slideIn(document.getElementById('view-' + name), anim);
  };
  if (oldEl && oldEl.id !== 'view-' + name) fadeOut(oldEl).then(swap); else swap();
}

function setAccountTitle() {
  const back = { edit: 'לעיצוב', mine: 'לעיצובים שלי', trash: 'לפח' }[viewBeforeSettings] || 'לעיצוב';
  const t = currentView === 'settings' ? `חזרה ${back}` : 'חשבון והגדרות';
  const btn = document.getElementById('accountBtn');
  btn.title = t; btn.setAttribute('aria-label', t);
}

function updateCounts() {
  document.getElementById('countMine').textContent = designs.filter(d => !d.deleted).length;
  document.getElementById('countTrash').textContent = designs.filter(d => d.deleted).length;
}

function designName(d) {
  if (d.name && d.name.trim()) return d.name.trim();
  const f = d.cards[0].sides.front.fields;
  const first = (f.title.text || f.body.text || '').split('\n')[0].trim();
  return first || 'ללא שם';
}
function formatDate(ts) {
  return new Date(ts).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

async function renderGallery(which) {
  const mine = which === 'mine';
  const box = document.getElementById(mine ? 'mineList' : 'trashList');
  const list = designs
    .filter(d => (mine ? !d.deleted : d.deleted))
    .sort((a, b) => (mine ? b.updated - a.updated : b.deleted - a.deleted));
  await fontsReady(list);
  box.innerHTML = '';
  document.getElementById(mine ? 'mineEmpty' : 'trashEmpty').hidden = list.length > 0;
  if (!mine) document.getElementById('emptyTrash').hidden = list.length === 0;
  for (const d of list) {
    const item = document.createElement('div');
    item.className = 'gitem' + (mine && d.id === state.id ? ' current' : '');
    const daysLeft = d.deleted ? Math.max(1, Math.ceil(TRASH_DAYS - (Date.now() - d.deleted) / 864e5)) : 0;
    const c0 = d.cards[0];
    const hasBack = !noBack(d, c0);
    const count = d.cards.length;
    item.innerHTML = `
      <div class="gthumb">
        <div class="gface">${cardSvg(d, c0.sides.front)}</div>
        ${count > 1 ? `<div class="gface gback">${cardSvg(d, d.cards[1].sides.front)}</div>` :
          hasBack ? `<div class="gface gback">${cardSvg(d, c0.sides.back)}</div>` : ''}
        ${count > 1 ? `<span class="series-badge">סדרה · ${count} כרטיסים</span>` : ''}
      </div>
      <div class="gname">${escapeXml(designName(d))}</div>
      <div class="gmeta">${escapeXml(kindOf(d).name)} · ${escapeXml(sizeOf(d).name)}${hasBack ? ' · פנים וגב' : ''}</div>
      <div class="gmeta">${mine ? 'עודכן ' + formatDate(d.updated) : `יימחק לגמרי בעוד ${daysLeft} ימים`}</div>
      <div class="gbtns"></div>`;
    const btns = item.querySelector('.gbtns');
    const add = (label, cls, fn) => {
      const b = document.createElement('button');
      b.className = 'btn btn-small ' + cls;
      b.textContent = label;
      b.onclick = e => fn(e.currentTarget);
      btns.appendChild(b);
    };
    const people = mine ? sharesOf(d.id).filter(x => x.status !== 'declined').length : 0;
    if (people) item.querySelector('.gthumb').insertAdjacentHTML('beforeend', `<span class="share-badge">${ICON_PEOPLE} משותף עם ${people}</span>`);
    if (mine) {
      item.querySelector('.gthumb').onclick = () => openDesign(d.id);
      add('פתיחה', '', () => openDesign(d.id));
      if (account === 'user') add('שיתוף', 'btn-light', () => openShareSheet(d));
      add('שכפול', 'btn-light', () => duplicateDesign(d.id));
      add('לפח', 'btn-danger', () => confirmThen({
        title: 'להעביר את העיצוב לפח?', text: `"${designName(d)}" יעבור לפח, ואפשר לשחזר אותו משם במשך ${TRASH_DAYS} יום.`, ok: 'להעביר לפח', danger: true,
      }, () => trashDesign(d.id)));
    } else {
      add('שחזור', '', () => restoreDesign(d.id));
      add('מחיקה לצמיתות', 'btn-danger', () => confirmThen({
        title: 'למחוק לצמיתות?', text: `"${designName(d)}" יימחק לגמרי, ולא יהיה אפשר להחזיר אותו.`, ok: 'למחוק לצמיתות', danger: true,
      }, () => deleteForever(d.id)));
    }
    box.appendChild(item);
  }
  if (mine) { renderInvites(); renderSharedList(); }
}

function refreshGallery(which, ...changed) {
  persist(...changed);
  renderGallery(which);
  updateCounts();
}

function openDesign(id) {
  state = designs.find(x => x.id === id) || state;
  setSharedCtx(null);
  sideKey = 'front';
  cardIdx = 0;
  buildEditor();
  resetHistory();
  showView('edit');
}

function duplicateDesign(id) {
  const copy = structuredClone(designs.find(x => x.id === id));
  Object.assign(copy, { id: newId(), created: Date.now(), updated: Date.now(), deleted: null, saved: true });
  designs.unshift(copy);
  refreshGallery('mine', copy);
  toast('נוצר עותק');
}

function trashDesign(id) {
  const d = designs.find(x => x.id === id);
  d.deleted = Date.now();
  if (state.id === id) { state = newDesign(); resetHistory(); }
  refreshGallery('mine', d);
  toast('העיצוב הועבר לפח. אפשר לשחזר אותו משם');
}

function restoreDesign(id) {
  const d = designs.find(x => x.id === id);
  d.deleted = null;
  refreshGallery('trash', d);
  toast('העיצוב חזר ל"העיצובים שלי"');
}

function deleteForever(id) {
  designs = designs.filter(x => x.id !== id);
  removeFromCloud([id]);
  refreshGallery('trash');
  toast('נמחק לצמיתות');
}

// ---------- חלון אישור ----------
// לפני פעולה שמוחקת או משנה הרבה: חלון בעיצוב האתר עם "אישור" ו"ביטול". מחזיר true אם אישרו.
function ask({ title, text = '', ok = 'אישור', cancel = 'ביטול', danger = false, alt = '' }) {
  return new Promise(resolve => {
    const el = document.getElementById('dialog');
    el.querySelector('.dlg-title').textContent = title;
    el.querySelector('.dlg-text').textContent = text;
    el.querySelector('.dlg-text').hidden = !text;
    const okB = el.querySelector('.dlg-ok'), noB = el.querySelector('.dlg-cancel'), altB = el.querySelector('.dlg-alt');
    okB.textContent = ok;
    altB.textContent = alt;
    altB.hidden = !alt;
    noB.textContent = cancel;
    okB.className = 'btn btn-big-light dlg-ok ' + (danger ? 'btn-danger-strong' : 'btn-main');
    el.classList.toggle('danger', danger);
    const back = document.activeElement;
    el.hidden = false;
    okB.focus({ preventScroll: true });
    const key = e => { if (e.key === 'Escape') done(false); };
    const done = v => {
      el.hidden = true;
      document.removeEventListener('keydown', key);
      okB.onclick = noB.onclick = altB.onclick = el.onclick = null;
      if (back && back.focus) back.focus({ preventScroll: true });
      resolve(v);
    };
    document.addEventListener('keydown', key);
    okB.onclick = () => done(true);
    altB.onclick = () => done('alt');
    noB.onclick = () => done(false);
    el.onclick = e => { if (e.target === el) done(false); };
  });
}
async function confirmThen(opts, fn) {
  if (await ask(opts)) fn();
}

// ---------- בניית העורך ----------
// ---------- רכיבי בחירה בעיצוב האתר ----------
// תפריט נפתח: כפתור שמראה את הבחירה, ורשימה שנפתחת מתחתיו
function dropdown(el, options, value, onChange) {
  const cur = options.find(o => o.value === value) || options[0];
  el.classList.add('dd');
  el.innerHTML = `<button type="button" class="dd-btn">${cur.html || escapeXml(cur.label)}<span class="dd-arrow"></span></button>
    <div class="dd-menu" hidden>${options.map(o =>
      `<button type="button" class="dd-item${o.value === value ? ' active' : ''}" data-v="${escapeXml(o.value)}">${o.html || escapeXml(o.label)}</button>`).join('')}</div>`;
  const menu = el.querySelector('.dd-menu');
  el.querySelector('.dd-btn').onclick = e => {
    e.stopPropagation();
    const open = menu.hidden;
    closeDropdowns();
    menu.hidden = !open;
    el.classList.toggle('open', open);
  };
  menu.querySelectorAll('.dd-item').forEach(b => (b.onclick = e => {
    e.stopPropagation();
    closeDropdowns();
    onChange(b.dataset.v);
  }));
}
function closeDropdowns() {
  document.querySelectorAll('.dd-menu').forEach(m => (m.hidden = true));
  document.querySelectorAll('.dd.open').forEach(d => d.classList.remove('open'));
}
document.addEventListener('click', closeDropdowns);

function sizeIcon(sz) {
  const scale = 26 / Math.max(sz.mm[0], sz.mm[1]);
  return `<span class="size-ico" style="width:${sz.mm[0] * scale}px;height:${sz.mm[1] * scale}px"></span>`;
}

function buildSizePicker() {
  const cur = customSize(state);
  const opts = [...SIZES, cur].map(sz => ({
    value: sz.id,
    label: sz.id === 'custom' ? `גודל אחר (${sz.mm[0] / 10}×${sz.mm[1] / 10})` : sz.name,
    html: `${sizeIcon(sz)}<span class="dd-text"><b>${sz.id === 'custom' ? 'גודל אחר' : sz.name}</b><small>${sz.id === 'custom' && state.size !== 'custom' ? 'כל מידה במילימטרים' : `${sz.mm[0] / 10}×${sz.mm[1] / 10} ס"מ${sz.note ? ' · ' + sz.note : ''}`}</small></span>`,
  }));
  dropdown(document.getElementById('sizePicker'), opts, state.size, v => {
    if (v === 'custom') return openCustomSize();
    state.size = v; changed();
  });
}

function buildSelects() {
  const kbox = document.getElementById('kindPicker');
  kbox.innerHTML = KINDS.map(k => `<button class="chip kind-chip" data-id="${k.id}">${k.name}</button>`).join('');
  kbox.querySelectorAll('.kind-chip').forEach(b => (b.onclick = () => {
    const oldKind = kindOf(state);
    const kind = KINDS.find(k => k.id === b.dataset.id);
    // טקסט בפנים שלא שונה מהדוגמה מתחלף בדוגמה של הסוג החדש
    for (const c of state.cards) {
      const front = c.sides.front.fields;
      FIELD_KEYS.forEach((key, i) => {
        if (front[key].text === oldKind.texts[i]) front[key].text = kind.texts[i];
      });
    }
    state.kind = kind.id;
    state.size = kind.size;
    // חד צדדי או דו צדדי לפי הסוג, רק כשאין עדיין כלום בגב
    if (!state.cards.some(c => !sideIsEmpty(c.sides.back))) { if (kind.oneSided) state.oneSided = true; else delete state.oneSided; }
    if (kind.fold) { state.fold = kind.fold; delete state.oneSided; } else if (oldKind.fold && state.fold === oldKind.fold) delete state.fold;
    if (state.oneSided) sideKey = 'front';
    buildFields();
    changed();
  }));

  const fbox = document.getElementById('faces');
  fbox.innerHTML = [['2', 'דו צדדי', 'פנים וגב'], ['1', 'חד צדדי', 'רק פנים']].map(([v, l, sm]) =>
    `<button class="chip faces-btn" data-faces="${v}"><span class="faces-ico faces-${v}"></span>${l}<small>${sm}</small></button>`).join('');
  fbox.querySelectorAll('.faces-btn').forEach(b => (b.onclick = () => setOneSided(b.dataset.faces === '1')));

  const cbox = document.getElementById('corners');
  cbox.innerHTML = CORNERS.map((c, i) =>
    `<button class="chip corner-btn" data-c="${i}"><span class="corner-demo" style="border-radius:${i * 6}px"></span>${c.label}</button>`).join('');
  cbox.querySelectorAll('.corner-btn').forEach(b => (b.onclick = () => { state.corners = Number(b.dataset.c); changed(); }));

  document.querySelectorAll('.side-btn').forEach(b => (b.onclick = () => switchSide(b.dataset.side)));
}

// חד צדדי או דו צדדי. במעבר לחד צדדי הגב לא נמחק: הוא פשוט לא מוצג, לא מודפס ולא נשלח
function setOneSided(on) {
  if (!!state.oneSided === on) return;
  if (on) state.oneSided = true; else delete state.oneSided;
  if (on && sideKey === 'back') sideKey = 'front';
  buildFields();
  buildColors();
  changed();
  if (on && state.cards.some(c => !sideIsEmpty(c.sides.back))) toast('הכרטיס חד צדדי. מה שעיצבתם בגב נשמר, ויחזור אם תבחרו שוב דו צדדי', 4000);
}

function switchSide(key) {
  if (!editSides(state).includes(key)) return;
  sideKey = key;
  selImg = -1;
  buildFields();
  buildColors();
  render();
}

// בשורה מוצגים רק עיצובים בסיסיים (ומה שכבר נמצא על הכרטיס). כל השאר בחלון הצף "עוד עיצובים"
const BASIC_LAYERS = ['ripples', 'sunrise', 'frame', 'arches', 'speckle', 'cornerlines'];
const ROW_LAYERS = 6;
let popularIds = BASIC_LAYERS;
// התבניות שהכי בשימוש יוצאות לשורה. כל עיצוב סופר פעם אחת לכל תבנית שיש בו (בכל כרטיס או צד),
// ועיצוב ישן שוקל פחות: המשקל יורד בחצי כל 30 יום. מה שחסר עד 6 מתמלא בתבניות הבסיסיות.
// מחשבים רק כשפותחים עיצוב או נכנסים לחשבון, כדי שהשורה לא תקפוץ בזמן שבוחרים.
function popularLayers() {
  const score = {};
  const now = Date.now();
  for (const d of designs) {
    if (d.deleted || !d.cards) continue;
    const w = Math.pow(0.5, Math.max(0, now - (d.updated || now)) / (30 * 864e5));
    const used = new Set();
    for (const c of d.cards) for (const sd of Object.values(c.sides || {})) for (const id of sd.layers || []) used.add(id);
    for (const id of used) if (LAYERS.some(l => l.id === id)) score[id] = (score[id] || 0) + w;
  }
  const order = id => { const b = BASIC_LAYERS.indexOf(id); return b < 0 ? 100 + LAYERS.findIndex(l => l.id === id) : b; };
  const top = Object.keys(score).sort((a, b) => score[b] - score[a] || order(a) - order(b)).slice(0, ROW_LAYERS);
  for (const id of BASIC_LAYERS) if (top.length < ROW_LAYERS && !top.includes(id)) top.push(id);
  return top;
}
function tplButton(layer) {
  const b = document.createElement('button');
  b.className = 'tpl';
  b.dataset.id = layer.id;
  b.innerHTML = `<div class="thumb"></div><span><b class="check">+</b> ${layer.name}</span>
    <span class="rot-btn" role="button" title="סיבוב העיצוב">⟳</span>`;
  b.onclick = () => toggleLayer(layer.id);
  b.querySelector('.rot-btn').onclick = e => { e.stopPropagation(); rotateLayer(layer.id); };
  return b;
}
let layerRowKey = '';
function buildLayers() {
  const row = document.getElementById('layerRow');
  const active = side().layers;
  const ids = [...popularIds, ...active.filter(id => !popularIds.includes(id))];
  const key = myTemplates.map(t => t.id).join(',') + '|' + ids.join(',');
  if (key === layerRowKey && row.childElementCount) return;
  layerRowKey = key;
  const keep = row.scrollLeft;
  row.innerHTML = '';
  for (const t of myTemplates) row.appendChild(myTplButton(t));
  for (const id of ids) { const l = LAYERS.find(x => x.id === id); if (l) row.appendChild(tplButton(l)); }
  const more = document.createElement('button');
  more.className = 'tpl tpl-more';
  more.id = 'moreLayers';
  more.innerHTML = `<div class="thumb more-thumb"><span>${LAYERS.length}</span></div><span>עוד עיצובים ›</span>`;
  more.onclick = () => openLayerPanel();
  row.appendChild(more);
  row.scrollLeft = keep;
}
function openLayerPanel() {
  closeLayoutMenu();
  const panel = document.getElementById('layerPanel');
  const body = document.getElementById('layerPanelBody');
  body.innerHTML = '';
  if (myTemplates.length) {
    const tag = document.createElement('div');
    tag.className = 'lp-tag';
    tag.textContent = 'התבניות שלי';
    body.appendChild(tag);
    const grid = document.createElement('div');
    grid.className = 'lp-grid';
    for (const t of myTemplates) grid.appendChild(myTplButton(t));
    body.appendChild(grid);
  }
  const mk = document.createElement('button');
  mk.className = 'btn btn-light lp-make';
  mk.textContent = '+ יצירת תבנית משלכם (בהגדרות)';
  mk.onclick = () => { closeLayerPanel(); openSettings('templates'); };
  for (const [group, label] of [['tpl', 'תבניות'], ['tex', 'טקסטורות']]) {
    const tag = document.createElement('div');
    tag.className = 'lp-tag';
    tag.textContent = label;
    body.appendChild(tag);
    const grid = document.createElement('div');
    grid.className = 'lp-grid';
    for (const layer of LAYERS.filter(l => l.group === group)) grid.appendChild(tplButton(layer));
    body.appendChild(grid);
  }
  body.appendChild(mk);
  panel.hidden = false;
  document.body.classList.add('layer-panel-open');
  panel.animate([{ transform: 'translateY(24px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
  render();
}
function closeLayerPanel() {
  const panel = document.getElementById('layerPanel');
  if (panel.hidden) return;
  panel.hidden = true;
  document.getElementById('layerPanelBody').innerHTML = '';
  document.body.classList.remove('layer-panel-open');
}

// סיבוב ברבע סיבוב בכל לחיצה. עיצוב שלא היה בצד נוסף אליו.
function rotateLayer(id) {
  const s = side();
  if (!s.layers.includes(id)) s.layers.push(id);
  s.rot = s.rot || {};
  s.rot[id] = (rotOf(s, id) + 90) % 360;
  changed();
}

// לחיצה על עיצוב מוסיפה אותו לצד הנוכחי, ולחיצה נוספת מסירה אותו
async function toggleLayer(id) {
  const s = side();
  if (s.layers.includes(id)) {
    // הסרת עיצוב בודד בלי שאלה: אפשר להחזיר בלחיצה נוספת או עם ↶. רק "הסרת הכל" שואלת
    const i = s.layers.indexOf(id);
    if (i >= 0) s.layers.splice(i, 1);
  } else s.layers.push(id);
  changed();
}

const openFieldOpts = new Set(); // שדות שבהם פתוחה שורת הגופן והגודל
// ברכות מוכנות: לחיצה כותבת כותרת ותוכן מתאימים, והחתימה נשארת. אפשר לחזור אחורה עם ↶
function buildReadyTexts() {
  const list = READY_TEXTS[state.kind] || [];
  document.getElementById('readyBox').hidden = !list.length;
  const box = document.getElementById('readyTexts');
  box.innerHTML = list.map(([name], i) => `<button class="chip" data-i="${i}">${escapeXml(name)}</button>`).join('');
  box.querySelectorAll('.chip').forEach(b => (b.onclick = () => {
    const [, title, body] = list[+b.dataset.i];
    const f = side().fields;
    f[FIELD_KEYS[0]].text = title;
    f[FIELD_KEYS[1]].text = body;
    buildFields();
    changed();
  }));
}

// שדה טקסט שגדל עם הכתיבה, בלי ידית לשינוי גודל
function autoGrow(ta) {
  ta.style.height = 'auto';
  // בשלב מוסתר (למשל אחרי ריענון) אין גובה למדוד: משאירים אוטומטי, וכשהשלב נפתח מחשבים שוב
  if (ta.scrollHeight) ta.style.height = ta.scrollHeight + 4 + 'px';
}

function buildFields() {
  buildReadyTexts();
  buildQuickFill();
  buildQrPanel();
  const box = document.getElementById('fields');
  box.innerHTML = '';
  const kind = kindOf(state);
  const s = side();
  fieldKeys(s).forEach(key => {
    const f = s.fields[key];
    const label = fieldLabel(s, key);
    const hint0 = isExtra(key) ? '' : kind.hints[FIELD_KEYS.indexOf(key)];
    const hint = hint0 === label ? '' : hint0;
    const rows = isExtra(key) ? (f.type === 'title' ? 1 : 3) : FIELD_ROWS[key];
    const wrap = document.createElement('div');
    wrap.className = 'field';
    wrap.dataset.key = key;
    const open = openFieldOpts.has(key);
    wrap.innerHTML = `
      <div class="field-head"><label class="title" for="f-${key}">${label}${hint ? ` <span class="field-hint">${escapeXml(hint)}</span>` : ''}</label>
        ${isExtra(key) ? '<button class="field-del" title="להסיר את השדה">✕ הסרה</button>' : ''}</div>
      <div class="field-row">
        <textarea id="f-${key}" rows="${rows}" placeholder="אפשר להשאיר ריק"></textarea>
        <button class="aa-btn${open ? ' active' : ''}" title="גופן וגודל">Aa</button>
      </div>
      <div class="opts"${open ? '' : ' hidden'}>
        <div class="font-dd"></div>
        <button class="size-btn" data-d="-1" title="להקטין">א-</button>
        <button class="size-btn" data-d="1" title="להגדיל">א+</button>
      </div>`;
    const ta = wrap.querySelector('textarea');
    ta.value = f.text;
    ta.oninput = () => { f.text = ta.value; autoGrow(ta); changed(); };
    requestAnimationFrame(() => autoGrow(ta));
    ta.onfocus = () => {
      if (focusField !== key) { focusField = key; renderStack(); }
      setTimeout(() => scrollBelowStage(wrap), 350); // אחרי שהכרטיס הוקטן והמקלדת נפתחה
    };
    const del = wrap.querySelector('.field-del');
    if (del) del.onclick = () => {
      delete s.fields[key];
      openFieldOpts.delete(key);
      if (focusField === key) focusField = null;
      buildFields();
      changed();
    };
    wrap.querySelector('.aa-btn').onclick = e => {
      const btn = e.currentTarget, opts = wrap.querySelector('.opts');
      opts.hidden = !opts.hidden;
      btn.classList.toggle('active', !opts.hidden);
      if (opts.hidden) openFieldOpts.delete(key); else openFieldOpts.add(key);
    };

    const fontOpts = [{ value: '', label: 'גופן של התבנית', html: '<span class="dd-text">גופן של התבנית</span>' },
      ...allFonts().map(o => ({ value: o.name, label: o.label,
        html: `<span class="dd-text" style="font-family:'${escapeXml(o.name)}'">${escapeXml(o.label)}</span>` }))];
    const dd = wrap.querySelector('.font-dd');
    const setFont = v => { f.font = v || null; dropdown(dd, fontOpts, v, setFont); changed(); };
    dropdown(dd, fontOpts, f.font || '', setFont);

    wrap.querySelectorAll('.size-btn').forEach(btn => {
      btn.onclick = () => {
        const d = Number(btn.dataset.d);
        f.scale = Math.min(2.5, Math.max(0.4, Math.round(((f.scale || 1) + d * 0.1) * 10) / 10));
        changed();
      };
    });
    box.appendChild(wrap);
  });
  document.querySelectorAll('#addFields [data-t]').forEach(b => (b.onclick = () => addField(b.dataset.t)));
}

// כותרת או אזור טקסט נוסף בצד הנוכחי. מתחיל ליד השדה המקביל, ואפשר לגרור אותו בעריכה על הכרטיס
function addField(type) {
  const s = side();
  const key = 'x' + Date.now().toString(36);
  const f = { text: type === 'title' ? 'כותרת נוספת' : 'טקסט נוסף', font: null, scale: 1, type };
  s.fields[key] = f;
  const { h } = sizeOf(state);
  const st = fieldStyle(state, s, key);
  const same = fieldKeys(s).filter(k => isExtra(k) && s.fields[k].type === type).length;
  // כותרת נוספת מעל הכותרת, טקסט נוסף מתחת לשורה התחתונה. ההזזה נשמרת כדי ש"למקום" יחזיר לכאן
  const want = type === 'title' ? fieldStyle(state, s, 'title').y - same * st.size * 1.3
    : fieldStyle(state, s, 'sign').y + same * st.size * 1.7;
  const y = Math.max(st.size, Math.min(h - st.size * 0.8, want));
  f.dy = f.dy0 = Math.round(y - st.y);
  focusField = key;
  buildFields();
  changed();
  editField(key);
}

function buildColors() {
  const box = document.getElementById('colors');
  box.innerHTML = '';
  for (const c of TEXT_COLORS) {
    const b = document.createElement('button');
    b.className = 'swatch' + (side().color === c ? ' active' : '');
    b.title = c ? 'צבע לכל הטקסט' : 'הצבעים של התבנית';
    const pc = x => palColor(state, x);
    b.style.background = c ? pc(c) : `conic-gradient(${pc(PALETTE.dark)} 0 33%, ${pc(PALETTE.brown)} 0 66%, ${pc(PALETTE.rust)} 0)`;
    b.onclick = () => { side().color = c; buildColors(); changed(); };
    box.appendChild(b);
  }
}

function buildEditor() {
  popularIds = popularLayers();
  layerRowKey = '';
  buildFields();
  buildColors();
  render();
}

// פלטות צבע לכל העיצוב (כל הכרטיסים והצדדים)
function buildPalettes() {
  const box = document.getElementById('palettes');
  box.innerHTML = allPalettes().map(p => `<button class="palette" data-id="${p.id}" title="${escapeXml(p.name)}">
    <span class="pal-dots">${['orange', 'rust', 'peach', 'dark'].map(k => `<i style="background:${p.colors[k]}"></i>`).join('')}</span>
    <span>${escapeXml(p.name)}</span></button>`).join('') +
    `<button class="palette pal-new" title="יצירת ערכת צבעים משלכם"><span class="pal-plus">+</span><span>ערכה משלי</span></button>`;
  box.querySelector('.pal-new').onclick = () => { openSettings('colors'); };
  box.querySelectorAll('.palette[data-id]').forEach(b => (b.onclick = () => {
    const custom = customPalettes.find(p => p.id === b.dataset.id);
    state.palette = b.dataset.id;
    if (custom) state.palColors = { ...custom.colors }; else delete state.palColors;
    buildColors();
    changed();
  }));
}

// יישור והזזה של הטקסט בצד הנוכחי
function buildTextPos() {
  const box = document.getElementById('alignBtns');
  box.innerHTML = [['right', 'לימין'], ['center', 'באמצע'], ['left', 'לשמאל']]
    .map(([a, l]) => `<button class="chip align-btn" data-a="${a}"><span class="align-ico a-${a}"><i></i><i></i><i></i></span>${l}</button>`).join('') +
    `<span class="chip-sep"></span>
    <button class="chip move-btn" data-dy="-1" title="להזיז למעלה">▲ למעלה</button>
    <button class="chip move-btn" data-dy="1" title="להזיז למטה">▼ למטה</button>
    <button class="chip move-btn" data-dy="0" title="מבטל את ההזזה למעלה ולמטה. טקסט שגררתם נשאר במקומו">באמצע</button>`;
  box.querySelectorAll('.align-btn').forEach(b => (b.onclick = () => { side().align = b.dataset.a; changed(); }));
  document.querySelectorAll('.move-btn').forEach(b => (b.onclick = () => {
    const d = Number(b.dataset.dy), s = side();
    // רק מבטל את ההזזה של החצים. מיקומים שהמשתמש גרר ביד לא נמחקים אף פעם
    if (!d) { if (!s.textDy) return; s.textDy = 0; return changed(); }
    s.textDy = Math.max(-12, Math.min(12, (s.textDy || 0) + d));
    changed();
  }));
}

// לחיצה על הכרטיס: אם לחצו על טקסט, פותחים אותו לעריכה
function onCardTap(e) {
  if (!editMode) {
    if (!onCardTap.hinted) { onCardTap.hinted = true; toast('כדי לשנות או להזיז טקסט, לוחצים על כפתור העט (עריכה) מעל הכרטיס', 4000); }
    return;
  }
  // לפי המיקום של הציור עצמו, כך שהקשה עובדת גם כשהכרטיס מוגדל
  const el = settings.view === 'row' ? document.querySelector('.row-card.current svg')
    : settings.view === 'grid' ? document.querySelector('.grid-card.current svg')
    : document.querySelector('#card svg') || document.getElementById('card');
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const { w: W, h: H } = sizeOf(state);
  const s = side();
  const { x, y } = fromCard(state, s, ((e.clientX - rect.left) / rect.width) * W, ((e.clientY - rect.top) / rect.height) * H);
  let best = null, bestDist = Infinity;
  for (const key of fieldKeys(s)) {
    const b = fieldBox(state, s, key);
    const dx = Math.max(b.x - x, 0, x - b.x - b.w), dy = Math.max(b.y - y, 0, y - b.y - b.h);
    const dist = Math.hypot(dx, dy);
    if (dist < bestDist) { bestDist = dist; best = key; }
  }
  // רחוק מכל טקסט: אולי לחצו על תמונה
  if (!best || bestDist > 0.08 * Math.min(W, H)) {
    const list = s.images || [];
    for (let i = list.length - 1; i >= 0; i--) {
      const bx = imageBox(list[i]);
      if (x >= bx.x && x <= bx.x + bx.w && y >= bx.y && y <= bx.y + bx.h) {
        selImg = i;
        showStep('design');
        buildItemTools();
        return;
      }
    }
    return;
  }
  editField(best);
}
function editField(key) {
  showStep('text');
  focusField = key;
  renderStack();
  const ta = document.getElementById('f-' + key);
  if (!ta) return;
  ta.focus({ preventScroll: true });
  ta.setSelectionRange(ta.value.length, ta.value.length);
  const wrap = ta.closest('.field');
  wrap.classList.remove('pulse');
  void wrap.offsetWidth;
  wrap.classList.add('pulse');
  setTimeout(() => scrollBelowStage(wrap), 50);
}

// בטלפון הכרטיס צמוד למעלה: גוללים כך שהשדה יופיע מתחתיו ולא יוסתר
function scrollBelowStage(el) {
  const stage = document.querySelector('.stage');
  const sticky = getComputedStyle(stage).position === 'sticky' && innerWidth <= 900;
  const top = sticky ? stage.getBoundingClientRect().height : 0;
  const r = el.getBoundingClientRect();
  if (r.top < top + 8 || r.bottom > innerHeight - 8) window.scrollBy({ top: r.top - top - 12, behavior: 'smooth' });
}

// ---------- סדרות ----------
// כרטיס חדש בסדרה מתחיל כהעתק של הכרטיס הנוכחי, כך שהסגנון נשמר
function addCard() { setCardCount(state.cards.length + 1); }

// קובעים כמה כרטיסים יהיו בסדרה. כרטיסים חדשים הם העתק של הכרטיס הנוכחי (אותו עיצוב וטקסט),
// והורדה מורידה כרטיסים מהסוף, עם שאלה לפני.
const MAX_CARDS = 60;
async function setCardCount(n) {
  const cur = state.cards.length;
  n = Math.max(1, Math.min(MAX_CARDS, Math.round(Number(n) || cur)));
  if (n === cur) { renderSeries(); return; }
  if (n < cur) {
    const k = cur - n;
    const ok = await ask({ title: k === 1 ? 'להסיר את הכרטיס האחרון?' : `להסיר ${k} כרטיסים?`,
      text: k === 1 ? `כרטיס ${cur} יוסר מהסדרה. אפשר לחזור אחורה עם ↶.` : `כרטיסים ${n + 1} עד ${cur} יוסרו מהסדרה. אפשר לחזור אחורה עם ↶.`, ok: 'להסיר', danger: true });
    if (!ok) { renderSeries(); return; }
    keepVersion('לפני הקטנת הסדרה');
    state.cards.splice(n);
    cardIdx = Math.min(cardIdx, n - 1);
  } else {
    const base = curCard();
    for (let i = cur; i < n; i++) state.cards.push(structuredClone(base));
  }
  sideKey = 'front';
  buildFields();
  buildColors();
  changed();
  toast(n > cur ? `בסדרה יש עכשיו ${n} כרטיסים` : `נשארו ${n} כרטיסים בסדרה`);
}

// החלת העיצוב של הכרטיס הנוכחי על כל הכרטיסים בסדרה: צורות, סיבובים, צבעים, יישור וסגנון הטקסט.
// הטקסט עצמו והתמונות של כל כרטיס נשארים.
function applyToSeries() {
  if (state.cards.length < 2) return;
  confirmThen({ title: 'להחיל את העיצוב על כל הסדרה?',
    text: `העיצוב של כרטיס ${cardIdx + 1} (פנים וגב) יועתק לכל ${state.cards.length} הכרטיסים. הטקסט והתמונות של כל כרטיס נשארים. אפשר לחזור אחורה עם ↶.`,
    ok: 'להחיל על הכל' }, () => {
    keepVersion('לפני החלה על כל הסדרה');
    const src = curCard();
    for (const c of state.cards) {
      if (c === src) continue;
      for (const key of Object.keys(src.sides)) {
        if (!c.sides[key]) c.sides[key] = newSide([], []);
        const from = src.sides[key], to = c.sides[key];
        for (const prop of Object.keys(from)) {
          if (prop === 'fields' || prop === 'images') continue;
          to[prop] = structuredClone(from[prop]);
        }
        for (const prop of Object.keys(to)) if (!(prop in from) && prop !== 'fields' && prop !== 'images') delete to[prop];
        for (const fk of Object.keys(to.fields)) if (isExtra(fk) && !(fk in from.fields)) delete to.fields[fk];
        for (const fk of fieldKeys(from)) {
          const ff = from.fields[fk] || {}, isNew = !to.fields[fk], tf = to.fields[fk] || (to.fields[fk] = { text: '' });
          for (const prop of Object.keys(ff)) if (prop !== 'text' || isNew) tf[prop] = structuredClone(ff[prop]);
        }
      }
    }
    changed();
    toast(`העיצוב הוחל על כל ${state.cards.length} הכרטיסים`);
  });
}
// ---------- חלון כללי ----------
// פותח את #sheet עם כותרת ותוכן. מחזיר את גוף החלון, ו-closeSheet סוגר אותו
let sheetOnClose = null;
function openSheet(title, html, onClose = null) {
  const el = document.getElementById('sheet');
  el.querySelector('#sheetTitle').textContent = title;
  const body = el.querySelector('.sheet-body');
  body.innerHTML = html;
  sheetOnClose = onClose;
  el.hidden = false;
  el.querySelector('.sheet-x').onclick = closeSheet;
  el.onclick = e => { if (e.target === el) closeSheet(); };
  document.addEventListener('keydown', sheetKey);
  return body;
}
function sheetKey(e) { if (e.key === 'Escape') closeSheet(); }
function closeSheet() {
  const el = document.getElementById('sheet');
  if (el.hidden) return;
  el.hidden = true;
  document.removeEventListener('keydown', sheetKey);
  const f = sheetOnClose; sheetOnClose = null;
  sharePeopleRedraw = null;
  if (f) f();
}

// ---------- החלפה בין פנים לגב ----------
// מה שבפנים עובר לגב ולהפך. בכרטיס יחיד מחליפים מיד. בסדרה בוחרים באילו כרטיסים, כדי שבהדפסה הכל יהיה מסודר
function swapSides(idxs) {
  keepVersion('לפני החלפת פנים וגב');
  for (const i of idxs) {
    const s = state.cards[i].sides;
    [s.front, s.back] = [s.back, s.front];
  }
  selImg = -1;
  buildFields();
  buildColors();
  changed();
  toast(idxs.length === 1 ? 'הפנים והגב הוחלפו. אפשר לחזור אחורה עם ↶' : `הפנים והגב הוחלפו ב-${idxs.length} כרטיסים. אפשר לחזור אחורה עם ↶`, 3500);
}
function openSwapSides() {
  if (state.cards.length < 2) return swapSides([0]);
  const picked = new Set([cardIdx]);
  const tiles = state.cards.map((c, i) => `
    <button class="swap-tile" data-i="${i}" aria-pressed="false">
      <span class="swap-num">${i + 1}</span>
      <span class="swap-faces">
        <span class="swap-face"><span class="swap-cap">פנים</span>${cardSvg(state, c.sides.front)}</span>
        <span class="swap-face"><span class="swap-cap">גב</span>${cardSvg(state, c.sides.back)}</span>
      </span>
    </button>`).join('');
  const body = openSheet('החלפת פנים וגב', `
    <p class="hint-small">בוחרים את הכרטיסים שבהם הפנים והגב התהפכו, ומחליפים ביניהם. כך בהדפסה כל כרטיס יודפס בצד הנכון.</p>
    <div class="swap-quick">
      <button class="chip" data-all="1">סימון הכל</button>
      <button class="chip" data-all="0">ניקוי</button>
    </div>
    <div class="swap-grid">${tiles}</div>
    <div class="dlg-btns"><button class="btn btn-main swap-go"></button><button class="btn btn-light btn-big-light swap-cancel">ביטול</button></div>`);
  const sync = () => {
    body.querySelectorAll('.swap-tile').forEach(t => {
      const on = picked.has(+t.dataset.i);
      t.classList.toggle('on', on);
      t.setAttribute('aria-pressed', on);
    });
    const go = body.querySelector('.swap-go');
    go.disabled = !picked.size;
    go.textContent = picked.size === 1 ? 'החלפה בכרטיס אחד' : `החלפה ב-${picked.size} כרטיסים`;
  };
  body.querySelectorAll('.swap-tile').forEach(t => (t.onclick = () => {
    const i = +t.dataset.i;
    picked.has(i) ? picked.delete(i) : picked.add(i);
    sync();
  }));
  body.querySelectorAll('[data-all]').forEach(b => (b.onclick = () => {
    picked.clear();
    if (b.dataset.all === '1') state.cards.forEach((_, i) => picked.add(i));
    sync();
  }));
  body.querySelector('.swap-cancel').onclick = closeSheet;
  body.querySelector('.swap-go').onclick = () => {
    const list = [...picked].sort((a, b) => a - b);
    closeSheet();
    swapSides(list);
  };
  sync();
}

function removeCard() {
  if (state.cards.length < 2) return;
  keepVersion('לפני הסרת כרטיס');
  state.cards.splice(cardIdx, 1);
  cardIdx = Math.max(0, cardIdx - 1);
  buildFields();
  buildColors();
  changed();
  toast('הכרטיס הוסר מהסדרה');
}
function goCard(i) {
  if (i < 0 || i >= state.cards.length || i === cardIdx) return;
  cardIdx = i;
  selImg = -1;
  buildFields();
  buildColors();
  render();
}

function renderSeries() {
  const n = state.cards.length, many = n > 1;
  document.getElementById('seriesPos').textContent = many ? `כרטיס ${cardIdx + 1} מתוך ${n}` : 'כרטיס יחיד';
  document.getElementById('prevCard').hidden = !many;
  document.getElementById('nextCard').hidden = !many;
  document.getElementById('prevCard').disabled = cardIdx === 0;
  document.getElementById('nextCard').disabled = cardIdx >= n - 1;
  document.getElementById('removeCard').hidden = !many;
  const cnt = document.getElementById('cardCount');
  if (document.activeElement !== cnt) cnt.value = n;
  document.getElementById('fewerCards').disabled = n < 2;
  document.getElementById('addCard').disabled = n >= MAX_CARDS;
  document.getElementById('swipeHint').textContent = settings.view === 'row'
    ? (many ? 'גוללים לצדדים כדי לעבור בין הכרטיסים' : '')
    : settings.view === 'grid'
    ? 'לחיצה על כרטיס פותחת אותו לעריכה. בכפתור "פריסה" בוחרים מה להשוות'
    
    : !many
    ? (editSides(state).length < 2 ? '' : 'החלקה על הכרטיס עוברת בין הצדדים')
    : isWide(state) ? 'החלקה למעלה לכרטיס הבא, ולמטה לקודם' : 'החלקה ימינה לכרטיס הבא, ושמאלה לקודם';
  const hasBack = state.cards.some(c => !noBack(state, c));
  const mode = state.printMode || 'single';
  const popt = printOptions(state).find(o => o.id === mode) || {};
  document.getElementById('outputHint').textContent =
    (mode === 'single' ? '' : 'הכרטיסים מסודרים יחד על הדף. ') +
    (hasBack ? 'יש גב, ולכן כדאי להדפיס דו-צדדי (היפוך לאורך הצד הארוך).' : 'הגב ריק, ולכן מודפס רק הפנים.') +
    ((mode === 'max' || mode === 'mixed') && !popt.margin ? ' כדי להכניס כמה שיותר, הכרטיסים מגיעים עד קצה הדף. רוב המדפסות הביתיות לא מדפיסות 3-4 מ"מ בקצה, אז בבית כדאי לבחור את האפשרות עם השוליים, אם יש.' : '') +
    (state.bleed ? ` עם שוליים לחיתוך: כל כרטיס מקבל ${bleedMm(state)} מ"מ רקע מעבר לקו החיתוך מכל צד, עם רווח בין הכרטיסים וסימני חיתוך. הקו הכחול בכרטיס מסמן את האזור הבטוח לטקסט.` : '');
}

// ---------- שמירה ----------
// הכל נשמר אוטומטית. הכפתור שומר מיד ונותן לדעת שזה נשמר.
function saveNow(e) {
  state.name = document.getElementById('designName').value;
  touch(true);
  const btn = e && e.currentTarget;
  const msg = account === 'guest' ? 'נשמר עד שסוגרים את הדף' : 'נשמר ✓';
  if (btn) bloomFrom(btn, msg); else toast(msg);
}
// הודעה קטנה שפורחת מתוך הכפתור עצמו ונעלמת, במקום הודעה בצד המסך
function bloomFrom(btn, msg) {
  document.querySelectorAll('.save-bloom').forEach(x => x.remove());
  const r = btn.getBoundingClientRect();
  const b = document.createElement('div');
  b.className = 'save-bloom';
  b.setAttribute('role', 'status');
  b.textContent = msg;
  document.body.appendChild(b);
  // מעל הכפתור, ואם אין מקום, מתחתיו. לא יוצא מהמסך לצדדים
  const w = b.offsetWidth, h = b.offsetHeight;
  const up = r.top > h + 18;
  const x = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
  const y = up ? r.top - h - 10 : r.bottom + 10;
  b.style.left = x + 'px';
  b.style.top = y + 'px';
  b.style.transformOrigin = `${r.left + r.width / 2 - x}px ${up ? h + 10 : -10}px`;
  btn.classList.remove('bloomed'); void btn.offsetWidth; btn.classList.add('bloomed');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || settings.motion === false;
  const dy = up ? -6 : 6;
  const a = b.animate(still
    ? [{ opacity: 0 }, { opacity: 1, offset: .12 }, { opacity: 1, offset: .85 }, { opacity: 0 }]
    : [
      { opacity: 0, transform: 'scale(.2)' },
      { opacity: 1, transform: `translateY(${dy}px) scale(1.06)`, offset: .14 },
      { opacity: 1, transform: `translateY(${dy}px) scale(1)`, offset: .22 },
      { opacity: 1, transform: `translateY(${dy}px) scale(1)`, offset: .82 },
      { opacity: 0, transform: `translateY(${dy * 2.5}px) scale(.96)` },
    ], { duration: 1900, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
  a.finished.then(() => b.remove(), () => b.remove());
  setTimeout(() => btn.classList.remove('bloomed'), 700);
}

// ---------- הצעת עיצוב (רק כשאין עיצוב בצד) ----------
// צירופים שנבחרו ביד: תבנית, טקסטורה שמתאימה לה וגופנים שהולכים יחד. בלי צירופים מקריים שמתנגשים.
const SERIF = ['Frank Ruhl Libre', 'Heebo', 'Frank Ruhl Libre'];
const BOLD = ['Suez One', 'Heebo', 'Frank Ruhl Libre'];
const CLEAN = ['Frank Ruhl Libre', 'Heebo', 'Heebo'];
const HAND = ['Amatic SC', 'Heebo', 'Amatic SC'];
const RECIPES = [
  { layers: ['ripples', 'speckle'], fonts: BOLD },
  { layers: ['ripples', 'fadegrid'], fonts: SERIF },
  { layers: ['ripples'], fonts: CLEAN },
  { layers: ['arches', 'speckle'], fonts: BOLD },
  { layers: ['arches'], fonts: SERIF },
  { layers: ['sunrise'], fonts: ['Suez One', 'Frank Ruhl Libre', 'Heebo'] },
  { layers: ['frame', 'speckle'], fonts: SERIF },
  { layers: ['frame'], fonts: ['Frank Ruhl Libre', 'Frank Ruhl Libre', 'Amatic SC'] },
  { layers: ['floating', 'speckle'], fonts: HAND },
  { layers: ['hanging'], fonts: HAND },
  { layers: ['hanging', 'speckle'], fonts: BOLD },
  { layers: ['grid'], fonts: CLEAN },
  { layers: ['grid', 'fadelines'], fonts: CLEAN },
  { layers: ['pinwheel'], fonts: CLEAN },
  { layers: ['sketch', 'fadelines'], fonts: CLEAN },
  { layers: ['sketch-center', 'cornerlines'], fonts: SERIF },
  { layers: ['scatter'], fonts: HAND },
];
// לגב: טקסטורה שקטה מאותה "משפחה" של הפנים (עיגולים או קווים)
const FAMILY = { ripples: 'round', sunrise: 'round', arches: 'round', floating: 'round', hanging: 'round', frame: 'round',
  grid: 'line', pinwheel: 'line', sketch: 'line', 'sketch-center': 'line', scatter: 'line' };
const BACKS = { round: [['speckle'], ['cluster'], ['fadegrid']], line: [['fadelines'], ['cornerlines'], ['stripes']] };
const familyOf = s => s.layers.map(id => FAMILY[id]).find(Boolean) || null;

let suggestion = null; // ההצעה האחרונה, כדי לאפשר "הצעה אחרת"
let keepSuggestion = false;
const dismissed = new Set(); // צדדים שבהם בחרו "אבחר בעצמי"
const dismissKey = () => `${state.id}|${sideKey}`;
const suggestKey = () => `${state.id}|${cardIdx}|${sideKey}`;

function suggestionPool() {
  const s = side();
  const same = l => l.join() === s.layers.join();
  if (sideKey === 'back') {
    const front = curCard().sides.front;
    const fam = familyOf(front);
    const fonts = FIELD_KEYS.map(k => front.fields[k].font);
    return (fam ? BACKS[fam] : [...BACKS.round, ...BACKS.line]).filter(l => !same(l)).map(layers => ({ layers, fonts }));
  }
  // אם בגב כבר יש עיצוב, מציעים לפנים עיצוב מאותה משפחה
  const fam = familyOf(curCard().sides.back);
  let pool = RECIPES.filter(r => !same(r.layers));
  if (fam && sideKey === 'front') {
    const near = pool.filter(r => FAMILY[r.layers[0]] === fam);
    if (near.length) pool = near;
  }
  return pool;
}

function suggestDesign() {
  const s = side();
  const pool = suggestionPool();
  const r = pool[Math.floor(Math.random() * pool.length)];
  s.layers = r.layers.slice();
  s.rot = {};
  s.seed = 0; // הצבעים כפי שתוכננו בתבנית
  s.color = null;
  FIELD_KEYS.forEach((key, i) => (s.fields[key].font = r.fonts[i] || null));
  suggestion = { key: suggestKey() };
  keepSuggestion = true;
  buildFields();
  buildColors();
  changed();
  keepSuggestion = false;
}

// הפס שמתחת לכרטיס: "ליצור עבורך עיצוב?" כשהצד ריק, ו"הצעה אחרת" מיד אחרי הצעה
function renderSuggest() {
  const el = document.getElementById('suggest');
  const s = side();
  const empty = !s.layers.length;
  document.getElementById('suggestBtn').hidden = !empty;
  let mode = '';
  if (suggestion && suggestion.key === suggestKey() && !empty) mode = 'made';
  else if (empty && !dismissed.has(dismissKey())) mode = 'offer-' + sideKey;
  el.hidden = !mode;
  if (el.dataset.mode === mode) return;
  el.dataset.mode = mode;
  if (!mode) { el.innerHTML = ''; return; }
  el.innerHTML = mode === 'made'
    ? `<span class="sg-text"><b>איך זה?</b><span class="sg-long"> אפשר לבקש הצעה אחרת</span></span>
       <span class="sg-btns"><button class="btn btn-light sg-again">הצעה אחרת</button><button class="btn btn-main sg-ok">מתאים לי ✓</button></span>`
    : `<span class="sg-text"><b class="sg-long">${sideKey === 'back' ? 'הגב ריק.' : 'עוד אין עיצוב.'} </b>${sideKey === 'back' ? 'ליצור לגב עיצוב מתאים?' : 'ליצור עבורך עיצוב?'}</span>
       <span class="sg-btns"><button class="btn btn-main sg-yes">כן, ליצור</button><button class="btn btn-light sg-no">אבחר בעצמי</button></span>`;
  const on = (sel, fn) => { const b = el.querySelector(sel); if (b) b.onclick = fn; };
  on('.sg-yes', suggestDesign);
  on('.sg-again', suggestDesign);
  on('.sg-ok', () => { suggestion = null; renderSuggest(); });
  on('.sg-no', () => { dismissed.add(dismissKey()); renderSuggest(); showStep('design'); });
}

// ערבוב צבעים: מחליף בין צבעי הצורות בצד הזה. הצורות, הטקסט וערכת הצבעים נשארים.
function shuffle() {
  if (!side().layers.length) return toast('אין עדיין עיצוב בצד הזה לערבב בו צבעים');
  confirmThen({
    title: 'לערבב את הצבעים?',
    text: 'הצבעים של הצורות בצד הזה יתחלפו ביניהם באקראי (למשל מה שהיה כתום יהפוך לחום). הצורות, הטקסט וערכת הצבעים נשארים. אפשר לחזור אחורה עם ↶.',
    ok: 'לערבב',
  }, () => {
    side().seed = 1 + Math.floor(Math.random() * 1e6);
    changed();
  });
}

function clearSide() {
  if (!side().layers.length) return;
  confirmThen({ title: 'להסיר את כל העיצובים?', text: `כל הצורות והטקסטורות יוסרו מה${sideName(state, sideKey)} של הכרטיס. הטקסט נשאר. אפשר לחזור אחורה עם ↶.`, ok: 'להסיר הכל', danger: true }, () => {
    keepVersion('לפני הסרת כל העיצובים מצד');
    side().layers = [];
    dismissed.add(dismissKey());
    changed();
  });
}

function toast(msg, ms = 2500) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), ms);
}

// ---------- יצוא לתמונה ----------
// הצורות מצוירות מתוך ה-SVG, והטקסט נכתב ישירות על הקנבס כדי שהגופנים (גם אלה שנטענו) ייצאו נכון.
const BLEED = 30; // 3 מ"מ, הדרישה הרגילה של בתי דפוס
// state.bleed: 0 (בלי), 3 או 5 מ"מ. עיצובים ישנים שמרו true/1, וזה 3 מ"מ.
const BLEED_CHOICES = [3, 5];
const bleedMm = d => (!d.bleed ? 0 : d.bleed === 5 ? 5 : 3);
const bleedOf = d => bleedMm(d) * 10;
// האזור הבטוח לטקסט: לפחות 3 מ"מ מקו החיתוך, ולא פחות מהשוליים לחיתוך שנבחרו
const safeEdgeOf = d => Math.max(30, bleedOf(d));
async function sideCanvas(d, s, scale = 3, bleed = bleedOf(d), round = true, deg = 0) {
  if (s.panels) return panelsCanvas(d, s, scale, bleed, round, deg);
  await fontsReady([d]);
  const { w: W, h: H } = sizeOf(d);
  const b = bleed;
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(cardSvg(d, s, { withText: false, rounded: false, bleed: b }));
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
    ctx.fillStyle = st.color;
    for (const ln of layoutText(s.fields[key].text, st)) {
      if (ln.text) ctx.fillText(ln.text, st.x, ln.y);
    }
  }
  return deg ? rotateCanvas(canvas, deg) : canvas;
}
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
  box.innerHTML = opts.map(o => `<button class="chip print-opt${o.id === state.printMode ? ' active' : ''}" data-id="${o.id}">${o.label}</button>`).join('');
  const bmm = bleedMm(state);
  document.getElementById('bleedBox').innerHTML = [0, ...BLEED_CHOICES].map(v =>
    `<button class="chip bleed-opt${bmm === v ? ' active' : ''}" data-v="${v}">${v ? `${v} מ"מ מכל צד` : 'בלי'}</button>`).join('');
  box.querySelectorAll('.print-opt').forEach(b => (b.onclick = () => { state.printMode = b.dataset.id; touch(); buildPrintLayout(); renderSeries(); }));
  buildPrintAmount();
  document.querySelectorAll('.bleed-opt').forEach(b => (b.onclick = () => { state.bleed = Number(b.dataset.v); changed(); }));
  showPrintChecks();
}

// מה מדפיסים וכמה פעמים: הכרטיס שמוצג או כל הסדרה, ומספר עותקים. בלי מספר שנבחר, כרטיס יחיד ממלא את הדף.
const MAX_COPIES = 200;
function printScope() { return state.cards.length > 1 && state.printScope === 'card' ? 'card' : 'all'; }
function printCards() { const D = out(); return printScope() === 'card' ? [D.cards[Math.min(cardIdx, D.cards.length - 1)]] : D.cards; }
// הכרטיסים עצמם (לא הדף הפתוח של כרטיס מתקפל), לבדיקות לפני הדפסה
function srcPrintCards() { return printScope() === 'card' ? [curCard()] : state.cards; }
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
  document.getElementById('printScope').innerHTML =
    `<button class="chip scope-opt${scope === 'card' ? ' active' : ''}" data-v="card">רק כרטיס ${cardIdx + 1}</button>` +
    `<button class="chip scope-opt${scope === 'all' ? ' active' : ''}" data-v="all">כל ${n} הכרטיסים</button>`;
  document.querySelectorAll('.scope-opt').forEach(b => (b.onclick = () => { state.printScope = b.dataset.v; touch(); buildPrintLayout(); renderSeries(); }));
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
    `יודפסו ${per} ${per === 1 ? 'כרטיס' : 'כרטיסים'} על ${pages} ${pages === 1 ? 'דף' : 'דפים'}. כפתור "קובץ PDF" יוצר קובץ מוכן עם הכל.`;
}

// ---------- הדפסה: תכנון הדפים ----------
// כל דף = { w, h (מ"מ), items: [{ s, x, y, w, h, deg, bleed, round }], marks }
function printPlan(mode = state.printMode, forShare = false) {
  // שליחה: הכרטיס כמו שרואים אותו (גם מתקפל: שער, בפנים, גב). הדפסה: הדף הפתוח
  const D = forShare ? state : out();
  const bm = bleedOf(D) / 10;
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
async function printImages(pages, quality = 0.92) {
  const cache = new Map();
  const sk = it => JSON.stringify(it.s, (k, v) => (k === 'd' ? undefined : v)) + it.deg + it.bleed + it.round + (it.d ? sizeOf(it.d).w : '');
  const total = new Set(pages.flatMap(p => p.items.map(sk))).size;
  for (const p of pages) for (const it of p.items) {
    const key = sk(it);
    if (!cache.has(key)) {
      progress(cache.size + 1, total);
      const canvas = await sideCanvas(it.d || out(), it.s, PRINT_SCALE, it.bleed * 10, it.round, it.deg);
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
  await printImages(pages);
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
  if (!pages) { pages = printPlan(); await printImages(pages); }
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
  for (const c of printCards()) for (const key of sidesOf(D, c))
    pages.push({ w: pw, h: ph, items: [{ s: c.sides[key], x: SHOP_MARGIN, y: SHOP_MARGIN, w, h, deg: 0, bleed: bm, round: false }], marks: shopMarks(pw, ph, bm) });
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
  toast(`הקובץ לבית הדפוס ירד: ${pages.length} ${pages.length === 1 ? 'עמוד' : 'עמודים'}, ${w}×${h} מ"מ, גלישה ${bm} מ"מ מכל צד וסימני חיתוך`, 6000);
}

// ---------- בדיקה לפני הדפסה ----------
// מוצאים מראש דברים שיוצאים רע בדפוס: טקסט קטן מדי, בהיר מדי ביחס לרקע, קרוב מדי לקו החיתוך, או גופן שלא נטען.
const MIN_TEXT = 21; // גובה גופן 2.1 מ"מ, בערך 6 נקודות: מתחת לזה טקסט יוצא לא קריא
function luminance(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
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
  const small = new Set(), pale = new Set(), edge = new Set(), fonts = new Set();
  const many = d.cards.length > 1;
  const where = (c, key) => (many ? `כרטיס ${d.cards.indexOf(c) + 1}, ` : '') + (key === 'front' ? 'פנים' : 'גב');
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
async function seriesPdfFile() {
  const pages = printPlan('single', true);
  await printImages(pages);
  const pdf = await makePdf(pages);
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
  updateBackupAge();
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
function updateBackupAge() {
  const t = lastBackup;
  const el = document.getElementById('backupAge');
  if (!t) { el.textContent = designs.length ? 'עוד לא נשמר גיבוי.' : ''; return; }
  const days = Math.floor((Date.now() - t) / 864e5);
  el.textContent = `גיבוי אחרון: ${days < 1 ? 'היום' : days === 1 ? 'אתמול' : `לפני ${days} ימים`}.`;
}

// ---------- הגדרות ----------
// נשמרות בחשבון של המשתמש המחובר (Firestore, users/{uid}: settings, palettes). לאורח הן נשמרות רק עד שסוגרים את הדף.
const DEFAULT_SETTINGS = { theme: 'warm', mode: 'day', view: 'stack', cardSize: 'm', shadow: 'soft', peek: true, drag: true, motion: true };
let settings = { ...DEFAULT_SETTINGS };
const SHADOWS = {
  none: 'none',
  soft: '0 12px 34px color-mix(in srgb, var(--shade) 25%, transparent)',
  deep: '0 22px 50px color-mix(in srgb, var(--shade) 42%, transparent), 0 4px 10px color-mix(in srgb, var(--shade) 25%, transparent)',
};
const darkQuery = matchMedia('(prefers-color-scheme: dark)');

function applySettings(redraw = true) {
  const root = document.documentElement;
  const pal = (allPalettes().find(p => p.id === settings.theme) || PALETTES[0]).colors;
  for (const k of Object.keys(PALETTE)) root.style.setProperty('--p-' + k, pal[k]);
  const night = settings.mode === 'night' || (settings.mode === 'auto' && darkQuery.matches);
  root.classList.toggle('night', night);
  root.style.setProperty('--card-k', { s: 0.78, m: 1, l: 1.22 }[settings.cardSize] || 1);
  root.style.setProperty('--card-shadow', SHADOWS[settings.shadow] || SHADOWS.soft);
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = night ? pal.dark : pal.orange;
  document.body.classList.toggle('view-row', settings.view === 'row');
  document.body.classList.toggle('view-grid', settings.view === 'grid');
  document.body.classList.toggle('no-motion', settings.motion === false);
  applyPanelW();
  if (redraw) { buildColors(); render(); }
}

function saveSettings() {
  clearTimeout(saveSettings.t);
  if (account !== 'user') return;
  saveSettings.t = setTimeout(() => Cloud.setMeta({ settings, palettes: customPalettes, templates: myTemplates })
    .catch(e => console.warn('שמירת ההגדרות נכשלה', e)), 600);
}
function setSetting(key, value) {
  settings[key] = value;
  applySettings();
  buildSettingsPage();
  saveSettings();
}

// ---------- ערכות צבעים שיוצרים לבד ----------
// בוחרים ארבעה צבעים (רקע, ראשי, משני, כהה), ושאר הגוונים מחושבים מהם
let customPalettes = []; // [{ id, name, base: { cream, orange, rust, dark }, colors }]
const allPalettes = () => [...PALETTES, ...customPalettes];
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mixHex = (a, b, t) => '#' + hexRgb(a).map((v, i) => Math.round(v * (1 - t) + hexRgb(b)[i] * t).toString(16).padStart(2, '0')).join('').toUpperCase();
function derivePalette({ cream, orange, rust, dark }) {
  return { cream, sand: mixHex(cream, orange, 0.28), peach: mixHex(cream, orange, 0.6), orange, rust, brown: mixHex(dark, rust, 0.45), dark };
}
const PAL_ROLES = [
  { key: 'cream', label: 'רקע', colors: ['#FBF3E6', '#FFFFFF', '#F6F3E8', '#F1F6F4', '#F2F4F5', '#FBF7EE', '#FDF0F0', '#F3F0FA', '#EEF4FB', '#FFF8E1', '#F5F0E6', '#EDEDED'] },
  { key: 'orange', label: 'צבע ראשי', colors: ['#D9822B', '#E07A5F', '#C9A050', '#E9C46A', '#D4A373', '#3E8E7E', '#2A9D8F', '#5C7E92', '#577590', '#7E8C4B', '#C0504D', '#BC4749', '#B5838D', '#9C6644', '#6D6875', '#8C8C8C'] },
  { key: 'rust', label: 'צבע משני', colors: ['#B8592A', '#A67C2E', '#7F5539', '#9A031E', '#8E3B46', '#2B6B5F', '#264653', '#3E5C70', '#355070', '#5D6A33', '#6D597A', '#5E5E5E'] },
  { key: 'dark', label: 'צבע כהה (לטקסט)', colors: ['#4E3223', '#3D3426', '#463F3A', '#3C1518', '#1F3B35', '#263440', '#1D3557', '#2B2D42', '#33361F', '#222222'] },
];
let palDraft = null; // ערכה שיוצרים עכשיו: { id?, name, base }
// תבנית שיוצרים או עורכים עכשיו בהגדרות: { id?, name, base, rot, edits, sel }. בלי base = עוד בוחרים תבנית מוכנה להתחיל ממנה
let tplDraft = null;

// ---------- דף ההגדרות ----------
const SET_SECTIONS = [
  { id: 'basic', label: 'בסיסי' },
  { id: 'display', label: 'תצוגה' },
  { id: 'colors', label: 'צבעים' },
  { id: 'templates', label: 'התבניות שלי' },
  { id: 'images', label: 'התמונות שלי' },
  { id: 'text', label: 'טקסט והזזה' },
];
let setSection = 'basic';
let viewBeforeSettings = 'edit';

function openSettings(section) {
  if (section) setSection = section;
  showView('settings');
}

// שורת אפשרויות: [[ערך, תווית], ...]
function optRow(key, opts) {
  return `<div class="set-row chips" data-key="${key}">${opts.map(([v, l]) =>
    `<button class="chip${settings[key] === v ? ' active' : ''}" data-v="${v}">${l}</button>`).join('')}</div>`;
}
const setBlock = (title, hint, inner) =>
  `<div class="set-block"><div class="label-line">${title}</div>${hint ? `<p class="hint-small">${hint}</p>` : ''}${inner}</div>`;
const palButton = (p, active, attr = 'data-v') => `<button class="palette${active ? ' active' : ''}" ${attr}="${p.id}">
  <span class="pal-dots">${['orange', 'rust', 'peach', 'dark'].map(k => `<i style="background:${p.colors[k]}"></i>`).join('')}</span>
  <span>${escapeXml(p.name)}</span></button>`;

function buildSettingsPage() {
  syncLoc();
  const nav = document.getElementById('setNav');
  nav.innerHTML = SET_SECTIONS.map(s => `<button class="set-tab${s.id === setSection ? ' active' : ''}" data-s="${s.id}">${s.label}</button>`).join('');
  nav.querySelectorAll('.set-tab').forEach(b => (b.onclick = () => {
    if (b.dataset.s === setSection) return;
    const ids = SET_SECTIONS.map(x => x.id), dir = ids.indexOf(b.dataset.s) > ids.indexOf(setSection) ? 'from-left' : 'from-right';
    setSection = b.dataset.s; palDraft = null; tplDraft = null; buildSettingsPage();
    slideIn(document.getElementById('setBody'), dir);
  }));
  const body = document.getElementById('setBody');
  const keep = {};
  body.querySelectorAll('.set-row').forEach(r => (keep[r.dataset.key] = r.scrollLeft));
  body.innerHTML = SECTION_HTML[setSection]();
  body.querySelectorAll('.set-row').forEach(row => {
    hscroll(row);
    if (keep[row.dataset.key]) row.scrollLeft = keep[row.dataset.key];
    if (!row.dataset.key || row.dataset.key.startsWith('_')) return;
    row.querySelectorAll('button[data-v]').forEach(b => (b.onclick = () => {
      const raw = b.dataset.v;
      setSetting(row.dataset.key, raw === 'true' ? true : raw === 'false' ? false : raw);
    }));
  });
  (SECTION_WIRE[setSection] || (() => {}))(body);
}

const SECTION_HTML = {
  basic() {
    const user = account === 'user' ? Cloud.user : null;
    const name = user ? (user.displayName || user.email || '') : 'אורח';
    const avatar = user && user.photoURL
      ? `<img class="avatar big" src="${escapeXml(user.photoURL)}" alt="" referrerpolicy="no-referrer">`
      : `<span class="avatar big">${escapeXml((name || '?')[0])}</span>`;
    const acc = `<div class="acc-card">${avatar}<div class="acc-who"><b>${escapeXml(name)}</b>
      <span class="hint-small">${user ? escapeXml(user.email || '') : 'מצב אורח'}</span></div>
      ${user ? '<button class="btn btn-light btn-inline" id="setSignOut">יציאה</button>'
        : Cloud.configured() ? '<button class="btn btn-main btn-inline btn-google" id="setSignIn">כניסה עם Google</button>' : ''}</div>
      <p class="hint-small">${user ? 'העיצובים, התמונות וההגדרות נשמרים בחשבון, ופתוחים בכל מחשב וטלפון.' : 'כאורח, הכל נשמר רק עד שסוגרים או מרעננים את הדף. כדי לשמור, היכנסו עם Google.'}</p>`;
    return setBlock('החשבון שלי', '', acc) +
      setBlock('יום או לילה', 'לילה הוא רקע כהה שנוח לעיניים בערב.', optRow('mode', [['day', '☀ יום'], ['night', '☾ לילה'], ['auto', 'לפי המכשיר']])) +
      setBlock('הצבעים של האתר', 'הצבעים של הכפתורים והרקע באתר. לא משנה את הכרטיסים.',
        `<div class="set-row palettes" data-key="theme">${allPalettes().map(p => palButton(p, p.id === settings.theme)).join('')}</div>`);
  },
  display() {
    return setBlock('איך רואים את הכרטיסים', 'בערימה רואים כרטיס אחד בכל פעם. בשורה רואים את כל הכרטיסים בסדרה זה לצד זה, וגוללים לצדדים. בהשוואה רואים כמה כרטיסים יחד. אפשר להחליף גם בכפתור "פריסה" שמעל הכרטיס.',
        optRow('view', [['stack', 'ערימה'], ['row', 'שורה נגללת'], ['grid', 'השוואה']])) +
      setBlock('גודל הכרטיס במסך', '', optRow('cardSize', [['s', 'קטן'], ['m', 'רגיל'], ['l', 'גדול']])) +
      setBlock('צל לכרטיס', '', optRow('shadow', [['none', 'בלי צל'], ['soft', 'צל רך'], ['deep', 'צל בולט']])) +
      setBlock('בערימה: הכרטיסים הבאים מציצים מאחור', '', optRow('peek', [[true, 'להציג'], [false, 'להסתיר']])) +
      setBlock('תנועה ברקע', 'עיגולים וקווים שזזים לאט מאחור, ומגיבים לנגיעה.', optRow('motion', [[true, 'עם תנועה'], [false, 'רקע שקט']]));
  },
  colors() {
    if (palDraft) {
      const colors = derivePalette(palDraft.base);
      const preview = cardSvg({ ...state, palette: 'draft', palColors: colors }, curCard().sides.front, { rounded: true });
      return `<div class="pal-editor">
        <div class="pal-preview">${preview}<div class="pal-strip">${Object.values(colors).map(c => `<i style="background:${c}"></i>`).join('')}</div></div>
        <div class="pal-pick">
          <div class="label-line">שם הערכה</div>
          <input id="palName" class="name-input" type="text" value="${escapeXml(palDraft.name)}" placeholder="למשל: אביב">
          ${PAL_ROLES.map(r => `<div class="label-line">${r.label}</div>
            <div class="set-row swatch-row" data-key="_${r.key}">${r.colors.map(c =>
              `<button class="swatch${palDraft.base[r.key] === c ? ' active' : ''}" data-role="${r.key}" data-c="${c}" style="background:${c}" title="${c}"></button>`).join('')}</div>`).join('')}
          <div class="actions set-actions"><button class="btn btn-main" id="palSave">שמירת הערכה</button><button class="btn btn-light btn-big-light" id="palCancel">ביטול</button></div>
        </div></div>`;
    }
    const mine = customPalettes.map(p => `<div class="pal-item">${palButton(p, p.id === settings.theme, 'data-p')}
      <div class="pal-item-btns">${p.id === settings.theme
        ? '<span class="site-theme-on">✓ צבעי האתר</span>'
        : `<button class="btn btn-small btn-light" data-site="${p.id}">לצבוע בה את האתר</button>`}<button class="btn btn-small btn-light" data-edit="${p.id}">עריכה</button><button class="btn btn-small btn-danger" data-del="${p.id}">מחיקה</button></div></div>`).join('');
    return setBlock('הערכות שלי', 'כל ערכה שיוצרים כאן מופיעה בשלב "עיצוב" ליד כל הערכות, וגם בין צבעי האתר (בהגדרות, "בסיסי").',
        `${mine ? `<div class="pal-list">${mine}</div>` : '<p class="empty small">עוד אין ערכות משלכם.</p>'}
        <button class="btn btn-main set-wide" id="palNew">+ יצירת ערכת צבעים</button>`) +
      setBlock('ערכות מוכנות', '', `<div class="set-row palettes" data-key="_ready">${PALETTES.map(p => palButton(p, false, 'data-p')).join('')}</div>`);
  },
  templates() {
    if (tplDraft && tplDraft.base == null) {
      const tiles = g => LAYERS.filter(l => l.group === g).map(l =>
        `<button class="tpl tpl-pick" data-base="${l.id}"><div class="thumb">${tplPreviewSvg({ base: l.id, rot: 0, edits: {} })}</div><span>${escapeXml(l.name)}</span></button>`).join('');
      return setBlock('מאיזו תבנית להתחיל?', 'אפשר להתחיל מדף ריק ולהוסיף צורות או ציור מתמונה, או מתבנית מוכנה. התבנית המוכנה עצמה לא משתנה: השינויים נשמרים כתבנית חדשה שלכם.',
        `<div class="tpl-pick-grid"><button class="tpl tpl-pick tpl-blank" data-base=""><div class="thumb">${tplPreviewSvg({ base: '', items: [] })}</div><span>דף ריק</span></button></div>
        <div class="lp-tag">תבניות</div><div class="tpl-pick-grid">${tiles('tpl')}</div>
        <div class="lp-tag">טקסטורות</div><div class="tpl-pick-grid">${tiles('tex')}</div>
        <div class="actions set-actions"><button class="btn btn-light btn-big-light" id="tplCancel">ביטול</button></div>`);
    }
    const mine = myTemplates.map(t => `<div class="my-tpl-item"><div class="thumb">${tplPreviewSvg(t)}</div><b>${escapeXml(t.name)}</b>
      <div class="pal-item-btns"><button class="btn btn-small btn-light" data-edit="${t.id}">עריכה</button><button class="btn btn-small btn-light" data-copy="${t.id}">שכפול</button><button class="btn btn-small btn-danger" data-del="${t.id}">מחיקה</button></div></div>`).join('');
    return setBlock('התבניות שלי', 'מתחילים מדף ריק או מתבנית מוכנה, ועורכים במסך מלא: מוסיפים צורות, הופכים תמונה או ציור לקווים ועיגולים, גוזרים אובייקט מתמונה, צובעים ומזיזים. התבנית המקורית לא משתנה. התבניות שלכם מופיעות בשלב "עיצוב" ליד כל התבניות.',
      `${mine ? `<div class="my-tpl-grid">${mine}</div>` : '<p class="empty small">עוד אין תבניות משלכם.</p>'}
      <button class="btn btn-main set-wide" id="tplNew">+ יצירת תבנית</button>`);
  },
  images() {
    const list = images.map(im => `<div class="img-item"><div class="img-thumb"><img src="${im.url}" alt=""></div>
      <button class="btn btn-small btn-danger" data-del="${im.id}">מחיקה</button></div>`).join('');
    return setBlock('תמונות וציורים לכרטיסים', 'מעלים כאן תמונה או ציור (גם סריקה של ציור ביד). אחר כך, בשלב "עיצוב", לוחצים על התמונה כדי לשים אותה על הכרטיס, וגוררים אותה למקום.',
      `<button class="btn btn-main set-wide" id="imgUpload">+ העלאת תמונה או ציור</button>
      ${list ? `<div class="img-grid">${list}</div>` : '<p class="empty small">עוד לא הועלו תמונות.</p>'}
      <p class="hint-small">ציור על רקע שקוף (קובץ PNG) משתלב הכי יפה עם העיצוב.</p>`);
  },
  text() {
    return setBlock('הזזת טקסט ותמונות', 'מעל הכרטיס יש כפתור עט (עריכה). רק כשהוא דלוק אפשר לגרור טקסט ותמונות ולגעת בטקסט כדי לשנות אותו. כך שום דבר לא זז בטעות.', '') +
      setBlock('גופן מהמחשב', 'אפשר להוסיף קובץ גופן (ttf, otf, woff). הוא יופיע ברשימת הגופנים של כל טקסט.',
        '<button class="btn btn-light set-wide" id="addFontBtn">הוספת גופן מהמחשב</button>');
  },
};

const SECTION_WIRE = {
  templates(body) {
    const cancel = body.querySelector('#tplCancel');
    if (cancel) cancel.onclick = () => { tplDraft = null; buildSettingsPage(); };
    if (tplDraft && tplDraft.base == null) {
      body.querySelectorAll('[data-base]').forEach(b => (b.onclick = () => { tplDraft.base = b.dataset.base; openStudio(tplDraft); }));
      return;
    }
    body.querySelector('#tplNew').onclick = () => { tplDraft = { name: '', base: null, rot: 0, edits: {}, items: [] }; buildSettingsPage(); };
    body.querySelectorAll('[data-edit]').forEach(b => (b.onclick = () => {
      const t = myTemplates.find(x => x.id === b.dataset.edit);
      tplDraft = { id: t.id, name: t.name, base: t.base || '', rot: t.rot || 0, edits: structuredClone(t.edits || {}), items: structuredClone(t.items || []) };
      openStudio(tplDraft);
    }));
    body.querySelectorAll('[data-copy]').forEach(b => (b.onclick = () => {
      const t = myTemplates.find(x => x.id === b.dataset.copy);
      tplDraft = { name: t.name + ' (עותק)', base: t.base || '', rot: t.rot || 0, edits: structuredClone(t.edits || {}), items: structuredClone(t.items || []) };
      openStudio(tplDraft);
    }));
    body.querySelectorAll('[data-del]').forEach(b => (b.onclick = () => {
      const t = myTemplates.find(x => x.id === b.dataset.del);
      confirmThen({ title: 'למחוק את התבנית שלך?', text: `"${t.name}" תימחק מ"התבניות שלי". כרטיסים שכבר משתמשים בה נשארים כמו שהם.`, ok: 'למחוק', danger: true }, () => {
        myTemplates = myTemplates.filter(x => x !== t);
        saveSettings();
        layerRowKey = '';
        buildSettingsPage();
      });
    }));
  },
  basic(body) {
    const si = body.querySelector('#setSignIn'), so = body.querySelector('#setSignOut');
    if (si) si.onclick = () => showWelcome('choose');
    if (so) so.onclick = e => confirmThen({ title: 'לצאת מהחשבון?', text: 'העיצובים נשארים שמורים בחשבון, ויחכו לכם בכניסה הבאה.', ok: 'יציאה' },
      () => withBusy(e.target, 'יוצאים...', signOutNow));
  },
  colors(body) {
    if (palDraft) {
      body.querySelector('#palName').oninput = e => (palDraft.name = e.target.value);
      body.querySelectorAll('.swatch[data-role]').forEach(b => (b.onclick = () => { palDraft.base[b.dataset.role] = b.dataset.c; buildSettingsPage(); }));
      body.querySelector('#palCancel').onclick = () => { palDraft = null; buildSettingsPage(); };
      body.querySelector('#palSave').onclick = () => {
        const name = (palDraft.name || '').trim() || `הערכה שלי ${customPalettes.length + 1}`;
        const pal = { id: palDraft.id || 'my' + Date.now().toString(36), name, base: { ...palDraft.base }, colors: derivePalette(palDraft.base) };
        const i = customPalettes.findIndex(p => p.id === pal.id);
        const isNew = i < 0;
        if (i >= 0) customPalettes[i] = pal; else customPalettes.push(pal);
        // עיצובים שמשתמשים בערכה הזו מתעדכנים
        for (const d of designs) if (d.palette === pal.id) { d.palColors = { ...pal.colors }; persist(d); }
        if (state.palette === pal.id) state.palColors = { ...pal.colors };
        palDraft = null;
        buildPalettes();
        applySettings();
        saveSettings();
        buildSettingsPage();
        if (!isNew || settings.theme === pal.id) { toast(`הערכה "${name}" נשמרה`); return; }
        // ערכה חדשה נכנסת גם לצבעי האתר: שואלים אם לצבוע בה את האתר כבר עכשיו
        ask({ title: 'לצבוע גם את האתר בערכה הזו?', text: `"${name}" נשמרה, ואפשר לבחור אותה בשלב "עיצוב". היא נוספה גם לצבעי האתר, ואפשר להחליף אותם בכל רגע.`,
          ok: 'כן, לצבוע את האתר', cancel: 'לא עכשיו' })
          .then(yes => { if (yes) { setSetting('theme', pal.id); toast('האתר נצבע בערכה החדשה'); } });
      };
      return;
    }
    body.querySelector('#palNew').onclick = () => { palDraft = { name: '', base: { cream: '#FBF3E6', orange: '#D9822B', rust: '#B8592A', dark: '#4E3223' } }; buildSettingsPage(); };
    body.querySelectorAll('[data-edit]').forEach(b => (b.onclick = () => {
      const p = customPalettes.find(x => x.id === b.dataset.edit);
      palDraft = { id: p.id, name: p.name, base: { ...p.base } };
      buildSettingsPage();
    }));
    body.querySelectorAll('[data-site]').forEach(b => (b.onclick = () => setSetting('theme', b.dataset.site)));
    body.querySelectorAll('[data-del]').forEach(b => (b.onclick = () => {
      const p = customPalettes.find(x => x.id === b.dataset.del);
      confirmThen({ title: 'למחוק את הערכה?', text: `"${p.name}" תימחק מהרשימה. כרטיסים שכבר צבועים בה נשארים כמו שהם.`, ok: 'למחוק', danger: true }, () => {
        customPalettes = customPalettes.filter(x => x !== p);
        if (settings.theme === p.id) settings.theme = 'warm';
        buildPalettes();
        applySettings();
        saveSettings();
        buildSettingsPage();
      });
    }));
    // לחיצה על ערכה: צובעת בה את האתר
    body.querySelectorAll('.palette[data-p]').forEach(b => (b.onclick = () => setSetting('theme', b.dataset.p)));
  },
  images(body) {
    body.querySelector('#imgUpload').onclick = () => document.getElementById('imageFile').click();
    body.querySelectorAll('[data-del]').forEach(b => (b.onclick = () => removeImage(b.dataset.del)));
  },
  text(body) {
    body.querySelector('#addFontBtn').onclick = () => document.getElementById('fontFile').click();
  },
};

function leaveSettings() {
  if (history.state && history.state.view === 'settings') history.back();
  else showView(viewBeforeSettings === 'settings' ? 'edit' : viewBeforeSettings);
}

function setupSettings() {
  // הכפתור עובד כמתג: לחיצה פותחת את ההגדרות, ולחיצה נוספת חוזרת למקום שהיינו בו
  document.getElementById('accountBtn').onclick = () => currentView === 'settings' ? leaveSettings() : openSettings('basic');
  history.replaceState({ view: 'edit' }, '', location.hash);
  addEventListener('popstate', e => {
    const v = (e.state && e.state.view) || 'edit';
    if (v !== currentView) showView(v, null, true);
  });
  darkQuery.addEventListener('change', () => { if (settings.mode === 'auto') applySettings(); });
}

// ---------- תמונות וציורים שמעלים ----------
// נשמרות בחשבון (cloud.js, users/{uid}/images). לאורח הן קיימות רק עד שסוגרים את הדף.
// על הכרטיס: side.images = [{ id, x, y, w, ar, rot }] (מרכז ורוחב ביחידות של הכרטיס)
let images = []; // { id, name, type, ar, url, data, parts, created }
const IMG_MAX = 1400; // הצלע הארוכה, בפיקסלים
const imageUrl = id => (images.find(i => i.id === id) || {}).url;
const bufToDataUrl = (buf, type) => `data:${type};base64,${toB64(buf)}`;

async function prepareImage(file) {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const w0 = img.naturalWidth || 800, h0 = img.naturalHeight || 800;
    const k = Math.min(1, IMG_MAX / Math.max(w0, h0));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w0 * k);
    canvas.height = Math.round(h0 * k);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    let blob = await new Promise(r => canvas.toBlob(r, 'image/webp', 0.9));
    if (!blob || blob.type !== 'image/webp') blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
    const data = await blob.arrayBuffer();
    return { id: 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: file.name.replace(/\.[^.]+$/, ''),
      type: blob.type, ar: canvas.width / canvas.height, data, url: bufToDataUrl(data, blob.type),
      parts: Math.max(1, Math.ceil(data.byteLength / (700 * 1024))), created: Date.now() };
  } finally { URL.revokeObjectURL(src); }
}

async function addImageFiles(files, placeOnCard) {
  let added = 0, last = null;
  for (const f of files) {
    try {
      const im = await prepareImage(f);
      images.unshift(im);
      last = im;
      added++;
      if (account === 'user') await Cloud.saveImage(im).catch(e => { console.warn(e); toast('התמונה נוספה, אבל השמירה שלה בחשבון לא הצליחה', 4000); });
    } catch (e) {
      console.warn('לא הצלחתי לקרוא תמונה', e);
      toast('לא הצלחתי לפתוח את הקובץ הזה כתמונה');
    }
  }
  if (!added) return;
  buildImageRow();
  if (currentView === 'settings') buildSettingsPage();
  if (placeOnCard && last) placeImage(last.id);
  else toast(added > 1 ? `נוספו ${added} תמונות` : 'התמונה נוספה. אפשר לשים אותה על הכרטיס בשלב "עיצוב"');
}

function removeImage(id) {
  const im = images.find(i => i.id === id);
  if (!im) return;
  const used = designs.filter(d => d.cards.some(c => Object.values(c.sides).some(s => (s.images || []).some(x => x.id === id)))).length;
  confirmThen({
    title: 'למחוק את התמונה?',
    text: used ? `התמונה נמצאת על כרטיסים ב-${used} עיצובים, ותיעלם מהם.` : 'התמונה תימחק מהרשימה שלכם.',
    ok: 'למחוק', danger: true,
  }, () => {
    images = images.filter(i => i !== im);
    if (account === 'user') Cloud.deleteImage(id, im.parts || 4).catch(e => console.warn('המחיקה בענן נכשלה', e));
    buildImageRow();
    if (currentView === 'settings') buildSettingsPage();
    render();
  });
}

// ---------- תמונות על הכרטיס ----------
let selImg = -1; // התמונה שנבחרה בצד הנוכחי (לשינוי גודל, סיבוב והסרה)
const sideImages = (s = side()) => (s.images ||= []);

function placeImage(id) {
  const im = images.find(i => i.id === id);
  const { w: W, h: H } = sizeOf(state);
  const list = sideImages();
  const w = Math.min(W * 0.45, H * 0.45 * im.ar);
  list.push({ id, x: W / 2, y: H / 2, w, ar: im.ar, rot: 0 });
  changed();
  setEditMode(true);
  selImg = list.length - 1;
  renderStack(); buildItemTools();
  toast('מצב עריכה: אפשר לגרור את התמונה על הכרטיס. בסיום לוחצים שוב על כפתור העט', 4500);
}

function buildImageRow() {
  const row = document.getElementById('imageRow');
  if (!row) return;
  const on = new Set(sideImages().map(i => i.id));
  row.innerHTML = `<button class="img-tile img-add" title="העלאת תמונה או ציור"><span>+</span>העלאה</button>` +
    images.map(im => `<button class="img-tile${on.has(im.id) ? ' active' : ''}" data-id="${im.id}" title="${escapeXml(im.name)}">
      <img src="${im.url}" alt=""><b class="check">${on.has(im.id) ? '✓' : '+'}</b></button>`).join('');
  row.querySelector('.img-add').onclick = () => { uploadPlace = true; document.getElementById('imageFile').click(); };
  row.querySelectorAll('.img-tile[data-id]').forEach(b => (b.onclick = () => {
    const list = sideImages();
    const i = list.map(x => x.id).lastIndexOf(b.dataset.id);
    if (i >= 0) { selImg = i; renderStack(); buildItemTools(); }
    else placeImage(b.dataset.id);
  }));
}
let uploadPlace = false;

function buildItemTools() {
  const box = document.getElementById('itemTools');
  const list = sideImages();
  if (selImg >= list.length) selImg = list.length - 1;
  box.hidden = !list.length;
  if (!list.length) return;
  if (selImg < 0) selImg = list.length - 1;
  box.innerHTML = `<span class="it-label">התמונה ${list.length > 1 ? `${selImg + 1} מתוך ${list.length}` : 'שעל הכרטיס'}:</span>
    <div class="chips it-row">
      ${list.length > 1 ? '<button class="chip" data-a="next">התמונה הבאה</button>' : ''}
      <button class="chip" data-a="smaller">− קטן יותר</button>
      <button class="chip" data-a="bigger">+ גדול יותר</button>
      <button class="chip" data-a="rot">⟳ סיבוב</button>
      <button class="chip" data-a="center">למרכז</button>
      <button class="chip chip-danger" data-a="remove">הסרה</button>
    </div>`;
  hscroll(box.querySelector('.it-row'));
  box.querySelectorAll('[data-a]').forEach(b => (b.onclick = () => imageAction(b.dataset.a)));
}

function imageAction(a) {
  const list = sideImages();
  const im = list[selImg];
  if (!im) return;
  const { w: W, h: H } = sizeOf(state);
  if (a === 'next') { selImg = (selImg + 1) % list.length; renderStack(); buildItemTools(); return; }
  if (a === 'remove') {
    return confirmThen({ title: 'להסיר את התמונה מהכרטיס?', text: 'התמונה תוסר מהצד הזה של הכרטיס, ותישאר ברשימת התמונות שלכם.', ok: 'להסיר', danger: true }, () => {
      list.splice(selImg, 1);
      selImg = list.length - 1;
      changed();
    });
  }
  if (a === 'smaller') im.w = Math.max(W * 0.06, im.w / 1.15);
  if (a === 'bigger') im.w = Math.min(W * 2, im.w * 1.15);
  if (a === 'rot') im.rot = ((im.rot || 0) + 90) % 360;
  if (a === 'center') { im.x = W / 2; im.y = H / 2; }
  changed();
}

// מסגרת מקווקוות סביב התמונה הנבחרת (רק במסך)
function imageBox(im) {
  const h = im.w / im.ar;
  const turned = (im.rot || 0) % 180 === 90;
  const bw = turned ? h : im.w, bh = turned ? im.w : h;
  return { x: im.x - bw / 2, y: im.y - bh / 2, w: bw, h: bh };
}
function imagesSvg(s) {
  let out = '';
  (s.images || []).forEach((im, i) => {
    const src = imageUrl(im.id);
    if (!src) return;
    const h = im.w / im.ar;
    out += `<image data-im="${i}" href="${src}" x="${n(im.x - im.w / 2)}" y="${n(im.y - h / 2)}" width="${n(im.w)}" height="${n(h)}" preserveAspectRatio="none"` +
      (im.rot ? ` transform="rotate(${im.rot} ${n(im.x)} ${n(im.y)})"` : '') + '/>';
  });
  return out;
}

// ---------- גרירה על הכרטיס ----------
// מה נמצא מתחת לאצבע: טקסט (מעל) או תמונה
function cardPoint(e) {
  const el = document.querySelector('#card svg');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const { w: W, h: H } = sizeOf(state);
  const q = fromCard(state, side(), ((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H);
  return { x: q.x, y: q.y, k: W / r.width / fitOf(side()) };
}
// מצב עריכה: רק בו אפשר לגרור טקסט ותמונות ולגעת בטקסט כדי לשנות אותו. ברירת המחדל היא צפייה
let editMode = false;
function setEditMode(on) {
  editMode = !!on;
  const b = document.getElementById('modeBtn');
  b.classList.toggle('active', editMode);
  b.setAttribute('aria-pressed', editMode);
  b.querySelector('.mode-label').textContent = editMode ? 'סיום עריכה' : 'עריכה';
  b.dataset.label = editMode ? 'סיום' : 'עריכה';
  b.title = editMode ? 'סיום עריכה, חזרה למצב צפייה' : 'מעבר למצב עריכה על הכרטיס';
  b.setAttribute('aria-label', b.title);
  document.body.classList.toggle('edit-mode', editMode);
  if (!editMode) { focusField = null; selImg = -1; }
  renderStack();
}
function hitItem(e) {
  if (!editMode || settings.view !== 'stack') return null;
  const p = cardPoint(e);
  if (!p) return null;
  const s = side();
  for (const key of fieldKeys(s)) {
    if (!s.fields[key].text.trim()) continue;
    const b = fieldBox(state, s, key);
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return { type: 'text', key, p };
  }
  const list = s.images || [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (!imageUrl(list[i].id)) continue;
    const b = imageBox(list[i]);
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return { type: 'img', i, p };
  }
  return null;
}
// בזמן הגרירה מזיזים רק את האלמנט במסך, ובסוף שומרים
function dragPreview(item, dx, dy) {
  const svg = document.querySelector('#card svg');
  if (!svg) return;
  document.getElementById('card')._svgKey = null; // הציור במסך שונה מהשמור: בציור הבא מציירים מחדש
  const sel = item.type === 'text' ? `text[data-f="${item.key}"]` : `image[data-im="${item.i}"]`;
  svg.querySelectorAll(sel).forEach(el => {
    if (!el.dataset.t0) el.dataset.t0 = el.getAttribute('transform') || '';
    el.setAttribute('transform', `translate(${n(dx)} ${n(dy)}) ${el.dataset.t0}`);
  });
  svg.querySelectorAll('.focus-box, .sel-box').forEach(el => (el.style.display = 'none'));
}
function dragCommit(item, dx, dy) {
  const s = side();
  if (item.type === 'text') {
    const f = s.fields[item.key];
    f.dx = (f.dx || 0) + dx;
    f.dy = (f.dy || 0) + dy;
  } else {
    const im = s.images[item.i];
    im.x += dx;
    im.y += dy;
    selImg = item.i;
  }
  changed();
}

const ROLE_NAMES = { cream: 'שמנת', sand: 'חול', peach: 'אפרסק', orange: 'כתום', rust: 'חלודה', brown: 'חום', dark: 'כהה' };
// מנקה שינויים ריקים בצורות של התבנית: { lid: { i: { c, dx, dy } } }
function cleanEdits(s) {
  if (!s.edits) return;
  for (const lid of Object.keys(s.edits)) {
    for (const i of Object.keys(s.edits[lid])) {
      const e = s.edits[lid][i];
      if (!e.c && !e.dx && !e.dy) delete s.edits[lid][i];
    }
    if (!Object.keys(s.edits[lid]).length) delete s.edits[lid];
  }
  if (!Object.keys(s.edits).length) delete s.edits;
}
// ---------- התבניות שלי ----------
// תבניות שיוצרים בהגדרות מתוך תבנית מוכנה (צבעים, הסרת צבע והזזות): { id, name, base, rot, edits }.
// התבנית המוכנה עצמה לא משתנה אף פעם.
// הפעלה של תבנית כזו מוסיפה לכרטיס את תבנית הבסיס יחד עם השינויים, כך שהעיצוב שמור בתוך הכרטיס עצמו.
let myTemplates = [];
// תבנית שלי: { id, name, base ('' = דף ריק), rot, edits, items }. items = צורות, קווים מתמונה ואובייקטים גזורים (studio.js).
// בכרטיס: התבנית המוכנה נכנסת ל-s.layers עם השינויים שלה, והפריטים נשמרים ב-s.items[id של התבנית].
const tplItems = t => (t.items && t.items.length ? t.items : null);
function myTplActive(s, t) {
  const baseOn = !t.base || (s.layers.includes(t.base) && rotOf(s, t.base) === (t.rot || 0) &&
    JSON.stringify((s.edits || {})[t.base] || null) === JSON.stringify(t.edits && Object.keys(t.edits).length ? t.edits : null));
  const items = tplItems(t);
  const itemsOn = items ? JSON.stringify((s.items || {})[t.id] || null) === JSON.stringify(items) : true;
  return baseOn && itemsOn && !!(t.base || items);
}
function cleanItems(s) {
  if (!s.items) return;
  for (const k of Object.keys(s.items)) if (!s.items[k] || !s.items[k].length) delete s.items[k];
  if (!Object.keys(s.items).length) delete s.items;
}
function putMyTemplate(s, t) {
  if (t.base) {
    if (!s.layers.includes(t.base)) s.layers.push(t.base);
    s.rot = s.rot || {};
    s.rot[t.base] = t.rot || 0;
    s.edits = s.edits || {};
    s.edits[t.base] = structuredClone(t.edits || {});
  }
  s.items = s.items || {};
  s.items[t.id] = structuredClone(t.items || []);
  cleanEdits(s);
  cleanItems(s);
}
function toggleMyTemplate(id) {
  const t = myTemplates.find(x => x.id === id);
  if (!t) return;
  const s = side();
  if (myTplActive(s, t)) {
    if (t.base) {
      s.layers = s.layers.filter(x => x !== t.base);
      if (s.edits) delete s.edits[t.base];
    }
    if (s.items) delete s.items[t.id];
    cleanEdits(s);
    cleanItems(s);
  } else putMyTemplate(s, t);
  changed();
}
function myTplButton(t) {
  const b = document.createElement('button');
  b.className = 'tpl tpl-mine';
  b.dataset.my = t.id;
  b.innerHTML = `<div class="thumb"></div><span><b class="check">+</b> ${escapeXml(t.name)}</span>`;
  b.onclick = () => toggleMyTemplate(t.id);
  return b;
}
// צד של כרטיס שמראה רק את התבנית (לתמונות קטנות ולעורך)
function tplSide(t, base = side()) {
  const edits = t.base && t.edits && Object.keys(t.edits).length ? { [t.base]: t.edits } : undefined;
  const items = tplItems(t) ? { [t.id || 'draft']: t.items } : undefined;
  return { ...base, layers: t.base ? [t.base] : [], rot: t.base ? { [t.base]: t.rot || 0 } : {}, edits, items, images: [], seed: 0, fit: 1 };
}
// תצוגה של תבנית לבד, בגודל ובצבעים של העיצוב הנוכחי
function tplPreviewSvg(t, d = state) {
  return cardSvg(d, tplSide(t), { withText: false, rounded: true });
}
// שמירה של תבנית מהעורך. כרטיסים שמשתמשים בגרסה הקודמת שלה מתעדכנים.
function saveMyTemplate(d) {
  const tmp = { edits: { x: d.edits || {} } };
  cleanEdits(tmp);
  const edits = (tmp.edits && tmp.edits.x) || {};
  const layer = LAYERS.find(l => l.id === d.base);
  const name = (d.name || '').trim() || `${layer ? layer.name : 'תבנית'} שלי ${myTemplates.filter(x => x.base === d.base).length + 1}`;
  const t = { id: d.id || 'my' + Date.now().toString(36), name, base: d.base || '', rot: d.rot || 0, edits, items: structuredClone(d.items || []) };
  const i = myTemplates.findIndex(x => x.id === t.id);
  if (i >= 0) {
    const old = myTemplates[i];
    for (const dz of new Set([...designs, state])) {
      let hit = false;
      for (const c of dz.cards) for (const sd of Object.values(c.sides)) {
        if (!myTplActive(sd, old)) continue;
        if (old.base && old.base !== t.base) { sd.layers = sd.layers.filter(x => x !== old.base); if (sd.edits) delete sd.edits[old.base]; }
        putMyTemplate(sd, t);
        hit = true;
      }
      if (hit && dz.saved) persist(dz);
    }
    myTemplates[i] = t;
  } else myTemplates.push(t);
  saveSettings();
  layerRowKey = '';
  render();
  return t;
}

// ---------- שורות שגוללים לצדדים ----------
// כל קבוצת אפשרויות היא שורה אחת. הקצוות מתעמעמים כשיש עוד מה לראות, ובמחשב יש חצים ללחיצה.
function hscroll(el) {
  if (el.parentElement.classList.contains('hs')) return;
  const wrap = document.createElement('div');
  wrap.className = 'hs';
  el.parentNode.insertBefore(wrap, el);
  wrap.appendChild(el);
  el.classList.add('hs-track');
  // בכיוון מימין לשמאל: ההתחלה בימין, וגלילה "קדימה" היא שמאלה
  const arrow = (cls, label, dir) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'hs-arrow ' + cls;
    b.setAttribute('aria-label', label);
    b.tabIndex = -1;
    b.onclick = e => { e.stopPropagation(); el.scrollBy({ left: dir * Math.max(140, el.clientWidth * 0.7), behavior: 'smooth' }); };
    wrap.appendChild(b);
  };
  arrow('hs-start', 'הקודמים', 1);
  arrow('hs-end', 'הבאים', -1);
  const update = () => {
    const max = el.scrollWidth - el.clientWidth;
    const pos = Math.abs(el.scrollLeft);
    wrap.classList.toggle('can-start', pos > 2);
    wrap.classList.toggle('can-end', max - pos > 2);
  };
  el.addEventListener('scroll', update, { passive: true });
  new ResizeObserver(update).observe(el);
  new MutationObserver(() => requestAnimationFrame(update)).observe(el, { childList: true });
  requestAnimationFrame(update);
  rubberBand(el);
}

// ---------- מתיחה בקצוות של שורה נגללת ----------
// כשמגיעים להתחלה או לסוף וממשיכים למשוך, הפריטים נמתחים עם התנגדות, ובעזיבה קופצים חזרה בקפיץ רך.
// במחשב: גלגלת או חץ בקצה עושים קפיצה קטנה, כדי שיהיה ברור שזה הסוף.
function rubberBand(el) {
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const edge = () => {
    const max = el.scrollWidth - el.clientWidth, pos = Math.abs(el.scrollLeft);
    return { atStart: pos <= 1, atEnd: pos >= max - 1 };
  };
  // ב-RTL ההתחלה בימין: משיכה שמאלה בהתחלה, או ימינה בסוף, היא משיכה "מעבר לקצה"
  const outward = dx => { const e = edge(); return (e.atStart && dx < 0) || (e.atEnd && dx > 0); };
  const set = (px, spring) => {
    el.classList.toggle('hs-spring', !!spring);
    el.style.setProperty('--ob', px.toFixed(1) + 'px');
  };
  const stretch = d => Math.sign(d) * 90 * (1 - Math.exp(-Math.abs(d) / 170));
  let x0 = null, y0 = 0, mode = null, base = 0;
  el.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || reduce()) { x0 = null; return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; mode = null; base = 0;
    set(0);
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (x0 === null) return;
    const x = e.touches[0].clientX, dx = x - x0, dy = e.touches[0].clientY - y0;
    if (!mode) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      mode = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    }
    if (mode !== 'x') return;
    // מתחילים למתוח רק מהרגע שהשורה הגיעה לקצה
    if (!base && outward(dx)) base = x;
    if (base) {
      const d = x - base;
      if (outward(d) || d === 0) set(stretch(d)); else { base = 0; set(0); }
    }
  }, { passive: true });
  const release = () => {
    if (x0 === null) return;
    x0 = null;
    if (base) set(0, true);
    base = 0;
  };
  el.addEventListener('touchend', release, { passive: true });
  el.addEventListener('touchcancel', release, { passive: true });
  const bump = dir => {
    if (reduce() || el.classList.contains('hs-bump')) return;
    set(dir * 26, true);
    el.classList.add('hs-bump');
    setTimeout(() => { set(0, true); setTimeout(() => el.classList.remove('hs-bump'), 450); }, 160);
  };
  el.addEventListener('wheel', e => {
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (!d) return;
    // גלגלת "קדימה" (ערך חיובי) מזיזה לכיוון הסוף, כלומר שמאלה
    const e2 = edge();
    if (d > 0 && e2.atEnd) bump(1); else if (d < 0 && e2.atStart) bump(-1);
  }, { passive: true });
  el.parentElement.querySelectorAll(':scope > .hs-arrow').forEach(a => a.addEventListener('click', () => {
    const e2 = edge();
    if (a.classList.contains('hs-end') && e2.atEnd) bump(1);
    if (a.classList.contains('hs-start') && e2.atStart) bump(-1);
  }));
}
function setupScrollRows() {
  for (const id of ['stepTabs', 'kindPicker', 'corners', 'palettes', 'alignBtns', 'colors', 'printLayout', 'layerRow', 'imageRow', 'cardRow'])
    hscroll(document.getElementById(id));
  // שורות של כפתורי מילים: בטלפון הן נשברות לשתי שורות, כדי שכל האפשרויות ייראו בלי לגלול ושום מילה לא תיחתך
  for (const id of ['kindPicker', 'corners', 'alignBtns', 'printLayout'])
    document.getElementById(id).parentElement.classList.add('wrap-phone');
  setupRowScroll();
}

// ---------- תצוגת שורה: כל הכרטיסים בסדרה זה לצד זה ----------
function renderRow() {
  const row = document.getElementById('cardRow');
  const sz = sizeOf(state);
  const r = cornerRadius(state);
  row.style.setProperty('--ratio', (sz.w / sz.h).toFixed(4));
  row.style.setProperty('--r', `${(r / sz.w) * 100}% / ${(r / sz.h) * 100}%`);
  while (row.children.length > state.cards.length) row.lastChild.remove();
  while (row.children.length < state.cards.length) {
    const it = document.createElement('div');
    it.className = 'row-card';
    row.appendChild(it);
  }
  const common = JSON.stringify([state.size, state.palette, state.corners, state.bleed, sideKey]);
  [...row.children].forEach((it, i) => {
    const s = state.cards[i].sides[sideKey];
    const cur = i === cardIdx;
    // מציירים מחדש רק כרטיס שהשתנה
    const key = common + JSON.stringify(s) + (cur ? '|cur|' + focusField : '');
    if (it.dataset.key !== key) {
      it.innerHTML = cardSvg(state, s, cur ? { focus: focusField, guide: !!state.bleed } : {}) +
        (state.cards.length > 1 ? `<span class="row-num">${i + 1}</span>` : '');
      it.dataset.key = key;
    }
    it.dataset.i = i;
    it.classList.toggle('current', cur);
  });
  if (row.dataset.shown !== String(cardIdx) || row.dataset.design !== state.id) {
    const first = row.dataset.design !== state.id;
    row.dataset.shown = cardIdx;
    row.dataset.design = state.id;
    scrollRowTo(cardIdx, !first);
  }
}
let rowLock = 0;
function scrollRowTo(i, smooth) {
  const row = document.getElementById('cardRow');
  const it = row.children[i];
  if (!it) return;
  rowLock = Date.now() + (smooth ? 700 : 100);
  // לפי המיקום על המסך, כך שזה עובד גם בכיוון מימין לשמאל
  const r = it.getBoundingClientRect(), rr = row.getBoundingClientRect();
  row.scrollBy({ left: r.left + r.width / 2 - (rr.left + rr.width / 2), behavior: smooth ? 'smooth' : 'auto' });
}
function setupRowScroll() {
  const row = document.getElementById('cardRow');
  // לחיצה על כרטיס אחר עוברת אליו. לחיצה על הכרטיס הנוכחי פותחת את הטקסט שעליו לעריכה.
  row.addEventListener('click', e => {
    const it = e.target.closest('.row-card');
    if (!it) return;
    const i = Number(it.dataset.i);
    if (i === cardIdx) onCardTap(e);
    else goCard(i);
  });
  // כשמפסיקים לגלול, הכרטיס שבאמצע הופך לכרטיס שעורכים
  let t = 0;
  row.addEventListener('scroll', () => {
    clearTimeout(t);
    t = setTimeout(() => {
      if (Date.now() < rowLock || settings.view !== 'row') return;
      const mid = row.getBoundingClientRect().left + row.clientWidth / 2;
      let best = cardIdx, bestD = Infinity;
      [...row.children].forEach((it, i) => {
        const r = it.getBoundingClientRect();
        const d = Math.abs(r.left + r.width / 2 - mid);
        if (d < bestD) { bestD = d; best = i; }
      });
      if (best !== cardIdx) { row.dataset.shown = best; goCard(best); }
    }, 140);
  }, { passive: true });
}

// ---------- פריסת הכרטיסים והשוואה ----------
// כפתור "פריסה" מעל הכרטיס מחליף בין ערימה, שורה והשוואה, בלי להיכנס להגדרות.
// בהשוואה רואים כמה כרטיסים יחד: את כל הסדרה, טווח (מכרטיס עד כרטיס), או כרטיסים שבוחרים אחד אחד.
const LAYOUT_ICONS = {
  stack: '<rect x="8" y="3.5" width="11" height="15" rx="2"/><path d="M5.5 6.5v12.5a2 2 0 0 0 2 2h9"/>',
  row: '<rect x="8" y="5" width="8" height="12" rx="1.8"/><path d="M5 7.5v7M19 7.5v7M2.5 9.5v3M21.5 9.5v3"/>',
  grid: '<rect x="3.5" y="3.5" width="7.5" height="7.5" rx="1.6"/><rect x="13" y="3.5" width="7.5" height="7.5" rx="1.6"/><rect x="3.5" y="13" width="7.5" height="7.5" rx="1.6"/><rect x="13" y="13" width="7.5" height="7.5" rx="1.6"/>',
};
const LAYOUTS = [
  ['stack', 'ערימה', 'כרטיס אחד גדול'],
  ['row', 'שורה', 'גוללים לצדדים'],
  ['grid', 'השוואה', 'כמה כרטיסים יחד'],
];
const layoutIcon = v => `<svg viewBox="0 0 24 24" aria-hidden="true">${LAYOUT_ICONS[v]}</svg>`;
// מה משווים. הטווח והבחירה שייכים לעיצוב שפתוח עכשיו, ומתחילים מחדש כשעוברים לעיצוב אחר
const cmp = { design: null, mode: 'all', from: 0, to: 1, picks: [], both: false };
function cmpSync() {
  const n = state.cards.length;
  if (cmp.design !== state.id) {
    cmp.design = state.id;
    cmp.from = Math.max(0, Math.min(cardIdx, n - 2));
    cmp.to = Math.min(n - 1, cmp.from + 1);
    cmp.picks = [...new Set([cmp.from, cmp.to])];
  }
  cmp.from = Math.min(Math.max(0, cmp.from), n - 1);
  cmp.to = Math.min(Math.max(cmp.from, cmp.to), n - 1);
  cmp.picks = cmp.picks.filter(i => i < n);
  if (!cmp.picks.length) cmp.picks = [cardIdx];
}
function cmpList() {
  cmpSync();
  const n = state.cards.length;
  if (n < 2 || cmp.mode === 'all') return [...Array(n).keys()];
  if (cmp.mode === 'range') return Array.from({ length: cmp.to - cmp.from + 1 }, (_, k) => cmp.from + k);
  return [...cmp.picks].sort((a, b) => a - b);
}
const layoutEl = v => v === 'row' ? document.getElementById('cardRow').closest('.hs')
  : document.getElementById(v === 'grid' ? 'cardGrid' : 'stack');

// מעבר בין פריסות: הישנה דוהה במקומה, והחדשה נבנית כרטיס אחרי כרטיס
let layoutBusy = false;
async function setLayout(v) {
  if (settings.view === v || layoutBusy) return;
  layoutBusy = true;
  const old = layoutEl(settings.view);
  const fade = await fadeOut(old);
  settings.view = v;
  applySettings(false);
  renderStack();
  renderSeries();
  if (fade && fade.cancel) fade.cancel();
  enterLayout(v);
  buildSettingsPage();
  saveSettings();
  if (!document.getElementById('layoutMenu').hidden) buildLayoutMenu();
  layoutBusy = false;
}
function enterLayout(v) {
  if (reducedMotion()) return;
  const run = (el, from, delay = 0, duration = 440) =>
    el.animate([from], { duration, delay, easing: EASE, fill: 'backwards' });
  if (v === 'stack') {
    run(document.getElementById('card'), { transform: 'scale(.9)', opacity: 0 });
    document.querySelectorAll('#stack .behind').forEach((el, k, all) =>
      run(el, { opacity: 0 }, 140 + (all.length - 1 - k) * 70, 360));
  } else if (v === 'row') {
    [...document.getElementById('cardRow').children].forEach((el, i) => {
      const d = i - cardIdx;
      if (Math.abs(d) > 4) return;
      // בכיוון מימין לשמאל: הכרטיסים הבאים מגיעים משמאל
      run(el, { transform: `translateX(${d === 0 ? 0 : d > 0 ? -46 : 46}px) scale(.86)`, opacity: 0 }, Math.abs(d) * 70);
    });
  } else {
    [...document.getElementById('cardGrid').children].forEach((el, k) =>
      run(el, { transform: 'translateY(16px) scale(.86)', opacity: 0 }, Math.min(k, 10) * 45));
  }
}

function renderGrid() {
  const grid = document.getElementById('cardGrid');
  const sz = sizeOf(state);
  const r = cornerRadius(state);
  grid.style.setProperty('--ratio', (sz.w / sz.h).toFixed(4));
  grid.style.setProperty('--r', `${(r / sz.w) * 100}% / ${(r / sz.h) * 100}%`);
  const list = cmpList();
  const sides = cmp.both && !state.oneSided ? ['front', 'back'] : [sideKey];
  grid.classList.toggle('both', cmp.both);
  // מיקום קודם של כל כרטיס, כדי שכרטיסים שנשארים יחליקו למקום החדש במקום לקפוץ
  const visible = grid.getClientRects().length > 0;
  const before = new Map();
  if (visible) for (const el of grid.children) before.set(el.dataset.k, el.getBoundingClientRect());
  const items = new Map([...grid.children].map(el => [el.dataset.k, el]));
  const common = JSON.stringify([state.size, state.palette, state.corners, state.bleed, sides]);
  list.forEach(i => {
    const k = String(i);
    let it = items.get(k);
    items.delete(k);
    if (!it) { it = document.createElement('div'); it.className = 'grid-item'; it.dataset.k = k; }
    const card = state.cards[i];
    const cur = i === cardIdx;
    const key = common + JSON.stringify(sides.map(s => card.sides[s])) + (cur ? '|cur|' + sideKey + '|' + focusField : '');
    if (it.dataset.key !== key) {
      it.innerHTML = `<div class="grid-pair">${sides.map(s => {
        const on = cur && s === sideKey;
        return `<div class="grid-card${on ? ' current' : ''}" data-i="${i}" data-side="${s}">` +
          cardSvg(state, card.sides[s], on ? { focus: focusField, guide: !!state.bleed } : {}) +
          (cmp.both ? `<span class="grid-side">${s === 'front' ? 'פנים' : 'גב'}</span>` : '') + '</div>';
      }).join('')}</div><div class="grid-cap"><span class="grid-num">${i + 1}</span><span class="grid-cap-text">${cur ? 'עורכים עכשיו' : 'כרטיס ' + (i + 1)}</span></div>`;
      it.dataset.key = key;
    }
    it.classList.toggle('current', cur);
    grid.appendChild(it);
  });
  items.forEach(el => el.remove());
  sizeGrid();
  if (!visible || reducedMotion()) return;
  [...grid.children].forEach((el, k) => {
    const o = before.get(el.dataset.k);
    if (!o || !o.width) {
      el.animate([{ transform: 'scale(.8)', opacity: 0 }], { duration: 360, delay: 60 + Math.min(k, 8) * 30, easing: EASE, fill: 'backwards' });
      return;
    }
    const n = el.getBoundingClientRect();
    const dx = o.left + o.width / 2 - (n.left + n.width / 2), dy = o.top + o.height / 2 - (n.top + n.height / 2);
    const s = o.width / n.width;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(s - 1) < 0.01) return;
    el.getAnimations().forEach(a => a.cancel());
    el.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${s})` }], { duration: 420, easing: EASE });
  });
}
// כמה כרטיסים בכל שורה, כך שכולם ייכנסו במקום הפנוי והם יהיו כמה שיותר גדולים
function sizeGrid() {
  const grid = document.getElementById('cardGrid');
  const n = grid.children.length;
  if (grid.hidden || !n) return;
  const { w, h } = sizeOf(state);
  const ratio = w / h, per = cmp.both ? 2 : 1;
  const gap = 14, gapIn = 6, cap = 26, minW = 58;
  const W = grid.clientWidth - 8;
  const H = Math.max(150, document.getElementById('gridProbe').offsetHeight);
  let best = null;
  for (let c = 1; c <= n; c++) {
    const rows = Math.ceil(n / c);
    const byW = ((W - gap * (c - 1)) / c - gapIn * (per - 1)) / per;
    const byH = ((H - gap * (rows - 1)) / rows - cap) * ratio;
    const cw = Math.min(byW, byH, 460);
    if (!best || cw > best.cw + 0.5) best = { c, cw };
  }
  // הרבה כרטיסים: לא מקטינים יותר מדי, וגוללים בתוך האזור
  const scroll = best.cw < minW;
  grid.classList.toggle('scroll', scroll);
  if (scroll) {
    const c = Math.max(1, Math.floor((W + gap) / (minW * per + gapIn * (per - 1) + gap)));
    best = { c: Math.min(c, n), cw: Math.min(minW, ((W - gap * (c - 1)) / c - gapIn * (per - 1)) / per) };
  }
  grid.style.setProperty('--cols', best.c);
  grid.classList.toggle('tiny', best.cw * per < 104);
  grid.style.setProperty('--cw', Math.floor(best.cw) + 'px');
  grid.style.maxHeight = scroll ? (H + 8) + 'px' : '';
}
function pickGridCard(e) {
  const c = e.target.closest('.grid-card');
  if (!c) return;
  const i = Number(c.dataset.i), s = c.dataset.side;
  if (i === cardIdx && s === sideKey) { onCardTap(e); return; }
  if (i !== cardIdx) { cardIdx = i; selImg = -1; }
  if (s !== sideKey) { sideKey = s; selImg = -1; }
  buildFields();
  buildColors();
  render();
}

// החלון של הפריסה: במחשב צף ליד הכלים, בטלפון עולה מלמטה והכרטיסים נשארים גלויים למעלה
function buildLayoutMenu() {
  const menu = document.getElementById('layoutMenu');
  const n = state.cards.length;
  const list = cmpList();
  const v = settings.view;
  const stepper = (key, val, min, max, label) => `<div class="lm-step"><span>${label}</span>
    <button class="round-btn" data-step="${key}" data-d="-1" ${val <= min ? 'disabled' : ''} aria-label="${label} פחות">−</button>
    <b>${val + 1}</b>
    <button class="round-btn" data-step="${key}" data-d="1" ${val >= max ? 'disabled' : ''} aria-label="${label} יותר">+</button></div>`;
  let which = '';
  if (n < 2) which = `<p class="hint-small">בסדרה יש כרטיס אחד. אפשר להשוות את הפנים והגב שלו.</p>`;
  else {
    which = `<div class="chips lm-modes">${[['all', `כל הסדרה (${n})`], ['range', 'טווח'], ['pick', 'בחירה']].map(([m, l]) =>
      `<button class="chip${cmp.mode === m ? ' active' : ''}" data-mode="${m}">${l}</button>`).join('')}</div>`;
    if (cmp.mode === 'range')
      which += `<div class="lm-range">${stepper('from', cmp.from, 0, cmp.to, 'מכרטיס')}${stepper('to', cmp.to, cmp.from, n - 1, 'עד כרטיס')}</div>`;
    if (cmp.mode === 'pick')
      which += `<p class="hint-small">לוחצים על המספרים של הכרטיסים שרוצים לראות יחד</p><div class="lm-picks">${state.cards.map((_, i) =>
        `<button class="lm-pick${cmp.picks.includes(i) ? ' active' : ''}" data-pick="${i}" aria-pressed="${cmp.picks.includes(i)}">${i + 1}</button>`).join('')}</div>`;
  }
  menu.innerHTML = `<div class="lp-head"><b>פריסת הכרטיסים</b><span class="lp-hint">איך לראות את הכרטיסים</span>
      <button class="lp-close" data-close aria-label="סגירה">✕</button></div>
    <div class="lm-body">
      <div class="lm-opts">${LAYOUTS.map(([id, label, hint]) =>
        `<button class="lm-opt${v === id ? ' active' : ''}" data-v="${id}" aria-pressed="${v === id}">${layoutIcon(id)}<b>${label}</b><small>${hint}</small></button>`).join('')}</div>
      <div class="lm-cmp${v === 'grid' ? '' : ' off'}">
        <div class="label-line">מה להשוות</div>
        ${which}
        <button class="chip lm-both${cmp.both ? ' active' : ''}" data-both aria-pressed="${cmp.both}">פנים וגב זה לצד זה</button>
        ${v === 'grid' ? `<p class="hint-small lm-count">${list.length === 1 ? 'כרטיס אחד' : list.length + ' כרטיסים'} במסך. לחיצה על כרטיס פותחת אותו לעריכה.</p>` : ''}
      </div>
    </div>`;
}
function openLayoutMenu() {
  closeLayerPanel();
  const menu = document.getElementById('layoutMenu');
  buildLayoutMenu();
  menu.hidden = false;
  document.getElementById('layoutBtn').setAttribute('aria-expanded', 'true');
  document.getElementById('layoutBtn').classList.add('active');
  if (!reducedMotion())
    menu.animate([{ transform: 'translateY(18px) scale(.97)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 280, easing: EASE });
}
function closeLayoutMenu() {
  const menu = document.getElementById('layoutMenu');
  if (menu.hidden) return;
  menu.hidden = true;
  document.getElementById('layoutBtn').setAttribute('aria-expanded', 'false');
  document.getElementById('layoutBtn').classList.remove('active');
}
// שינוי במה שמשווים עובר מיד לתצוגת השוואה ומעדכן אותה
function cmpChanged() {
  if (settings.view !== 'grid') { setLayout('grid'); return; }
  renderStack();
  buildLayoutMenu();
}
function setupLayout() {
  const btn = document.getElementById('layoutBtn');
  const menu = document.getElementById('layoutMenu');
  btn.onclick = () => (menu.hidden ? openLayoutMenu() : closeLayoutMenu());
  menu.addEventListener('click', e => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.hasAttribute('data-close')) return closeLayoutMenu();
    if (t.dataset.v) return setLayout(t.dataset.v);
    if (t.dataset.mode) { cmp.mode = t.dataset.mode; return cmpChanged(); }
    if (t.dataset.step) { cmp[t.dataset.step] += Number(t.dataset.d); return cmpChanged(); }
    if (t.dataset.pick) {
      const i = Number(t.dataset.pick);
      if (cmp.picks.includes(i)) {
        if (cmp.picks.length === 1) return toast('צריך להשאיר לפחות כרטיס אחד');
        cmp.picks = cmp.picks.filter(x => x !== i);
      } else cmp.picks.push(i);
      return cmpChanged();
    }
    if (t.hasAttribute('data-both')) { cmp.both = !cmp.both; return cmpChanged(); }
  });
  // לחיצה מחוץ לחלון או Escape סוגרים אותו
  document.addEventListener('pointerdown', e => {
    if (menu.hidden || menu.contains(e.target) || btn.contains(e.target)) return;
    if (e.target.closest('#cardGrid, #stack, #cardRow, .series-bar, .side-switch')) return;
    closeLayoutMenu();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLayoutMenu(); });
  document.getElementById('cardGrid').addEventListener('click', pickGridCard);
}

// ---------- תנועה עדינה ברקע ----------
// צורות בצבעי האתר נעות לאט (CSS), זזות מעט עם העכבר ועם הגלילה, ונגיעה משאירה טבעת שמתפשטת.
// רק transform ו-opacity, כדי שלא יכביד על הטלפון. לא מופיע בהדפסה, ונעצר כשהמכשיר מבקש פחות תנועה.
const BG_SHAPES = [
  // [סוג, מיקום x%, y%, גודל px, עומק לתזוזה, משך שניות]
  ['ring', 8, 18, 150, 18, 34], ['dot', 86, 12, 26, 30, 22], ['disc', 92, 46, 120, 10, 40],
  ['line', 4, 58, 220, 22, 30], ['ring', 78, 78, 90, 26, 27], ['dot', 18, 86, 18, 36, 19],
  ['dash', 60, 30, 160, 14, 36], ['disc', 30, 40, 60, 24, 31], ['arc', 50, 94, 260, 12, 44],
];
function setupBgMotion() {
  const box = document.getElementById('bgMotion');
  if (!box) return;
  box.innerHTML = BG_SHAPES.map(([kind, x, y, size, depth, dur], i) =>
    `<div class="bgm-p" style="left:${x}%;top:${y}%;--d:${depth}"><div class="bgm bgm-${kind}" style="--s:${size}px;--t:${dur}s;--delay:-${(i * 7) % dur}s"></div></div>`).join('');
  const on = () => settings.motion !== false && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let mx = 0, my = 0, frame = 0;
  const apply = () => {
    frame = 0;
    box.style.setProperty('--mx', mx.toFixed(3));
    box.style.setProperty('--my', my.toFixed(3));
    box.style.setProperty('--sy', Math.min(scrollY, 2000).toFixed(0));
  };
  const queue = () => { if (!frame) frame = requestAnimationFrame(apply); };
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || !on()) return;
    mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; queue();
  }, { passive: true });
  addEventListener('scroll', () => { if (on()) queue(); }, { passive: true });
  addEventListener('pointerdown', e => {
    if (!on() || currentView === 'settings' && e.pointerType === 'mouse') return;
    const r = document.createElement('div');
    r.className = 'bgm-ripple';
    r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
    box.appendChild(r);
    setTimeout(() => r.remove(), 1300);
  }, { passive: true });
}

// ---------- אנימציית כניסה ----------
// העיגולים של הסמל משחקים: הקו נמתח, העיגול הגדול צץ עם אדוות, נקודה קטנה קופצת לאורך הקו ונבלעת בו,
// והטבעת מתגלגלת וקופצת למקומה. בסוף הסמל עף לכותרת (או לכרטיס הפתיחה) והמסך נעלם.
// לחיצה מדלגת. בריענון הכל רץ מהר יותר. מי שביקש פחות תנועה במכשיר לא רואה אותה בכלל.
function runIntro() {
  const box = document.getElementById('intro');
  if (!box) return;
  const nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
  if (reducedMotion() || !box.animate) { box.remove(); return; }
  const rate = nav && nav.type === 'reload' ? 2.2 : 1;
  const mark = box.querySelector('.intro-mark');
  const q = s => box.querySelector(s);
  const anims = [];
  const go = (el, frames, opts) => { const a = el.animate(frames, { fill: 'both', easing: EASE, ...opts }); a.playbackRate = rate; anims.push(a); return a; };
  go(q('.im-line'), [{ transform: 'scaleX(0)', opacity: 0 }, { transform: 'scaleX(1)', opacity: 1 }], { duration: 450 });
  go(q('.im-disc'), [{ transform: 'scale(0)' }, { transform: 'scale(1.14)', offset: 0.7 }, { transform: 'scale(1)' }], { delay: 150, duration: 520 });
  box.querySelectorAll('.im-ripple').forEach((r, i) =>
    go(r, [{ transform: 'scale(1)', opacity: 0.8 }, { transform: 'scale(2.7)', opacity: 0 }], { delay: 420 + i * 260, duration: 900, easing: 'ease-out', fill: 'forwards' }));
  // הנקודה מתחילה בקצה הקו וקופצת שלוש קפיצות אל תוך העיגול
  go(q('.im-dot'), [
    { transform: 'translate(-88px, 57px)', opacity: 0, easing: 'ease-out' },
    { transform: 'translate(-88px, 57px)', opacity: 1, offset: 0.08, easing: 'ease-out' },
    { transform: 'translate(-74px, 22px)', opacity: 1, offset: 0.28, easing: 'ease-in' },
    { transform: 'translate(-60px, 57px) scale(1.15, 0.8)', opacity: 1, offset: 0.46, easing: 'ease-out' },
    { transform: 'translate(-48px, 14px)', opacity: 1, offset: 0.66, easing: 'ease-in' },
    { transform: 'translate(-20px, 8px)', opacity: 1, offset: 0.86 },
    { transform: 'translate(0, 0) scale(0.2)', opacity: 0 },
  ], { delay: 380, duration: 900, easing: 'linear' });
  // העיגול הגדול "בולע" את הנקודה ומתנפח רגע
  go(q('.im-disc'), [{ transform: 'scale(1)' }, { transform: 'scale(1.1, 0.94)', offset: 0.4 }, { transform: 'scale(1)' }],
    { delay: 1240, duration: 340, composite: 'replace', fill: 'none' });
  // הטבעת מתגלגלת מימין על הקו, ואז קופצת בקשת אל מקומה למעלה
  go(q('.im-ring'), [
    { transform: 'translate(40px, 103px) rotate(0deg)', opacity: 0 },
    { transform: 'translate(30px, 103px) rotate(-40deg)', opacity: 1, offset: 0.12 },
    { transform: 'translate(-26px, 103px) rotate(-260deg)', opacity: 1, offset: 0.5, easing: 'cubic-bezier(.3, 0, .6, 1)' },
    { transform: 'translate(-6px, -22px) rotate(-330deg)', opacity: 1, offset: 0.84, easing: 'ease-in' },
    { transform: 'translate(0, 0) scale(1.18, 0.82) rotate(-360deg)', opacity: 1, offset: 0.93 },
    { transform: 'translate(0, 0) rotate(-360deg)', opacity: 1 },
  ], { delay: 650, duration: 1100, easing: 'linear' });

  let done = false;
  const finish = fast => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    anims.forEach(a => a.finish());
    // לאן הסמל עף: לכרטיס הפתיחה אם הוא פתוח, אחרת לסמל שבכותרת
    const welcome = document.getElementById('welcome');
    const landing = document.getElementById('landing');
    const target = landing && !landing.hidden ? landing.querySelector('.ld-brand .logo-mark i')
      : welcome && !welcome.hidden ? welcome.querySelector('.welcome-art span') : document.querySelector('.top .logo-mark i');
    const from = q('.im-disc').getBoundingClientRect();
    const to = target && target.getBoundingClientRect();
    const dur = (fast ? 260 : 620) / rate;
    if (to && to.width && !fast) {
      const s = to.width / from.width;
      const dx = to.left + to.width / 2 - (from.left + from.width / 2), dy = to.top + to.height / 2 - (from.top + from.height / 2);
      const k = parseFloat(getComputedStyle(mark).transform.split(',')[3]) || 1;
      mark.style.transformOrigin = '100px 70px'; // מרכז העיגול הגדול בתוך הסמל
      mark.animate([{ transform: `scale(${k})` }, { transform: `translate(${dx}px, ${dy}px) scale(${k * s})`, opacity: 0.4 }],
        { duration: dur, easing: 'cubic-bezier(.5, 0, .2, 1)', fill: 'forwards' });
    }
    box.style.pointerEvents = 'none';
    box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur, delay: fast ? 0 : dur * 0.35, easing: 'ease-in', fill: 'forwards' })
      .finished.then(() => box.remove(), () => box.remove());
  };
  const timer = setTimeout(() => finish(false), 1950 / rate);
  box.addEventListener('pointerdown', () => finish(true));
  addEventListener('keydown', () => finish(true), { once: true });
}

// ---------- התקנה כאפליקציה ----------
let installEvent = null;
function setupInstall() {
  const btn = document.getElementById('installBtn');
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  // כשהאפליקציה כבר מותקנת לא מציעים להתקין שוב: בודקים מול הטלפון, וזוכרים בחשבון
  const markInstalled = () => {
    btn.hidden = true; installEvent = null;
    if (!settings.installed) { settings.installed = true; saveSettings(); }
  };
  if (standalone) { markInstalled(); return; }
  // ההצעה להתקין היא לטלפון ולטאבלט בלבד. במחשב (עכבר) לא מציגים אותה
  const touchDevice = () => matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine) and (min-width: 901px)').matches;
  addEventListener('appinstalled', markInstalled);
  const offer = async () => {
    if (settings.installed || !touchDevice()) return;
    if (navigator.getInstalledRelatedApps) {
      try { if ((await navigator.getInstalledRelatedApps()).length) return markInstalled(); } catch (e) {}
    }
    btn.hidden = false;
  };
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; offer(); });
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) offer();
  btn.onclick = async () => {
    if (installEvent) {
      installEvent.prompt();
      const r = await installEvent.userChoice;
      installEvent = null;
      btn.hidden = true;
      if (r && r.outcome === 'accepted') markInstalled();
    } else {
      toast('בספארי: לוחצים על כפתור השיתוף (ריבוע עם חץ), ואז "הוספה למסך הבית"', 7000);
    }
  };
}

// ---------- החלקה בין האזורים (בטלפון ובטאבלט) ----------
// החלקה ימינה עוברת לאזור הבא (משמאל), החלקה שמאלה חוזרת לאזור הקודם, כמו בכיוון הכתיבה בעברית.
// החלקה על ערימת הכרטיסים מטופלת בנפרד (setupStackSwipe).
const VIEW_ORDER = ['edit', 'mine', 'trash'];
let currentView = 'edit';

function setupSwipe() {
  let x0 = null, y0 = null, t0 = 0;
  document.addEventListener('touchstart', e => {
    const t = e.target;
    // לא מפריעים לכתיבה, לרשימות נפתחות ולערימת הכרטיסים
    // לא מהקצוות (שם הטלפון עושה "חזור"), ולא על הכרטיס או סביבו, כדי לא להתבלבל עם הפיכת הכרטיס
    const cx = e.touches[0].clientX;
    if (e.touches.length !== 1 || cx < 28 || cx > innerWidth - 28 || editMode
      || t.closest('textarea, input, button, .dd-menu, .dd.open, .stage, .layer-row, .hs, .hs-track, .modal, .card-row, .landing')) { x0 = null; return; }
    x0 = cx;
    y0 = e.touches[0].clientY;
    t0 = Date.now();
  }, { passive: true });
  document.addEventListener('touchend', e => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    const dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    // רק החלקה ארוכה, אופקית בבירור ומהירה מחליפה אזור
    if (Math.abs(dx) < Math.max(120, innerWidth * 0.35) || Math.abs(dx) < Math.abs(dy) * 2.5 || Date.now() - t0 > 600 || currentView === 'settings') return;
    const i = VIEW_ORDER.indexOf(currentView) + (dx > 0 ? 1 : -1);
    if (i >= 0 && i < VIEW_ORDER.length) showView(VIEW_ORDER[i], dx > 0 ? 'from-left' : 'from-right');
  }, { passive: true });
}

// ---------- החלקה על ערימת הכרטיסים ----------
// כרטיס יחיד: החלקה לצדדים הופכת בין פנים לגב.
// סדרה: עוברים בין הכרטיסים, באותו צד שמוצג (פנים או גב).
//   כרטיס לאורך: החלקה ימינה לכרטיס הבא, שמאלה לקודם.
//   כרטיס לרוחב: החלקה למעלה לכרטיס הבא, למטה לקודם.
function flipAnim() {
  const card = document.getElementById('card');
  card.classList.remove('flip', 'come-next', 'come-prev');
  void card.offsetWidth;
  card.classList.add('flip');
}

async function moveCard(dir, axis, sign) {
  const to = cardIdx + dir;
  const card = document.getElementById('card');
  if (to < 0 || to >= state.cards.length) { card.style.transform = ''; return; }
  // הכרטיס העליון עף החוצה בכיוון ההחלקה, ואז הבא עולה מהערימה
  card.style.transition = 'transform .22s ease-in, opacity .22s ease-in';
  card.style.transform = axis === 'x' ? `translateX(${sign * 120}%) rotate(${sign * 8}deg)` : `translateY(${sign * 120}%)`;
  card.style.opacity = '0';
  await new Promise(r => setTimeout(r, 220));
  card.style.transition = 'none';
  card.style.transform = '';
  card.style.opacity = '';
  goCard(to);
  card.classList.remove('flip', 'come-next', 'come-prev');
  void card.offsetWidth;
  card.classList.add(dir > 0 ? 'come-next' : 'come-prev');
}

function setupStackSwipe() {
  const stack = document.getElementById('stack');
  let x0 = null, y0 = 0, t0 = 0, axis = 'x', panning = false, zx = 0, zy = 0;
  // אחרי צביטה לא מפרשים את האצבע שנשארה כהחלקה או כהקשה, עד שכל האצבעות עוזבות
  let pinch = null, afterPinch = false;
  const pointers = new Set();
  const cancelSwipe = () => {
    x0 = null;
    if (zoom.z > 1) applyZoom(); else document.getElementById('card').style.transform = '';
  };
  let drag = null; // { item, moved } כשגוררים טקסט או תמונה
  stack.addEventListener('pointerdown', e => {
    if (e.button > 0 || e.target.closest('.zoom-reset')) return;
    pointers.add(e.pointerId);
    if (pointers.size > 1 || afterPinch) { if (drag) { renderStack(); drag = null; } cancelSwipe(); return; }
    x0 = e.clientX; y0 = e.clientY; t0 = Date.now();
    const item = hitItem(e);
    drag = item ? { item, moved: false } : null;
    panning = zoom.z > 1;
    zx = zoom.x; zy = zoom.y;
    axis = state.cards.length > 1 && isWide(state) ? 'y' : 'x';
    stack.setPointerCapture(e.pointerId);
    document.getElementById('card').style.transition = 'none';
  });
  stack.addEventListener('pointermove', e => {
    if (x0 === null || pinch) return;
    if (drag) {
      const p = cardPoint(e);
      if (!drag.moved && Math.hypot(e.clientX - x0, e.clientY - y0) < 6) return;
      drag.moved = true;
      drag.dx = p.x - drag.item.p.x;
      drag.dy = p.y - drag.item.p.y;
      dragPreview(drag.item, drag.dx, drag.dy);
      return;
    }
    if (panning) {
      // כרטיס מוגדל: גרירה מזיזה את התצוגה במקום להחליף כרטיס
      zoom.x = zx + e.clientX - x0;
      zoom.y = zy + e.clientY - y0;
      applyZoom();
      return;
    }
    if (state.cards.length < 2 || editMode) return;
    const d = axis === 'x' ? e.clientX - x0 : e.clientY - y0;
    const card = document.getElementById('card');
    card.style.transform = axis === 'x' ? `translateX(${d}px) rotate(${d / 40}deg)` : `translateY(${d}px)`;
  });
  const end = e => {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) setTimeout(() => { if (!pointers.size && !pinch) afterPinch = false; }, 0);
    if (x0 === null) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    x0 = null;
    const card = document.getElementById('card');
    if (drag && drag.moved) {
      const d0 = drag;
      drag = null;
      dragCommit(d0.item, d0.dx || 0, d0.dy || 0);
      return;
    }
    drag = null;
    const d = axis === 'x' ? dx : dy, other = axis === 'x' ? dy : dx;
    const swiped = Math.abs(d) > 50 && Math.abs(d) > Math.abs(other);
    if (Math.hypot(dx, dy) < 10 && Date.now() - t0 < 600) {
      if (!panning) card.style.transform = '';
      onCardTap(e);
      return;
    }
    if (panning) return;
    // במצב עריכה החלקה על הכרטיס לא הופכת ולא מחליפה כרטיס, כדי שגרירה לא תעשה משהו אחר בטעות
    if (editMode) { card.style.transform = ''; return; }
    if (state.cards.length < 2) {
      if (swiped && axis === 'x') {
        // מעבר לצד הבא (בכרטיס מתקפל: שער, בפנים, גב)
        const order = editSides(state);
        if (order.length > 1) { switchSide(order[(order.indexOf(sideKey) + 1) % order.length]); flipAnim(); }
      }
      return;
    }
    if (!swiped) {
      card.style.transition = 'transform .2s ease-out';
      card.style.transform = '';
      return;
    }
    const sign = Math.sign(d);
    // לאורך: ימינה (+) = הבא. לרוחב: למעלה (-) = הבא.
    const dir = axis === 'x' ? (sign > 0 ? 1 : -1) : (sign < 0 ? 1 : -1);
    moveCard(dir, axis, sign);
  };
  stack.addEventListener('pointerup', end);
  stack.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); if (drag) { drag = null; renderStack(); } cancelSwipe(); });

  // צביטה בשתי אצבעות
  const mid = t => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2, d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1 });
  stack.addEventListener('touchstart', e => {
    // אצבע אחת על טקסט או תמונה: גוררים אותם ולא גוללים את הדף
    if (e.touches.length === 1 && hitItem(e.touches[0])) { e.preventDefault(); return; }
    if (e.touches.length !== 2) return;
    e.preventDefault();
    cancelSwipe();
    afterPinch = true;
    const m = mid(e.touches);
    pinch = { d: m.d, z: zoom.z, x: m.x, y: m.y };
  }, { passive: false });
  stack.addEventListener('touchmove', e => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const m = mid(e.touches);
    // גם מגדילים לפי המרחק בין האצבעות וגם מזיזים לפי תנועת מרכזן
    zoom.x += m.x - pinch.x;
    zoom.y += m.y - pinch.y;
    pinch.x = m.x; pinch.y = m.y;
    zoomAt(pinch.z * (m.d / pinch.d), m.x, m.y);
  }, { passive: false });
  const pinchEnd = e => {
    if (!pinch || e.touches.length >= 2) return;
    pinch = null;
    if (!e.touches.length) afterPinch = false;
  };
  stack.addEventListener('touchend', pinchEnd);
  stack.addEventListener('touchcancel', pinchEnd);
  stack.addEventListener('touchend', e => { if (!e.touches.length && !pinch) afterPinch = false; });
  // ספארי באייפון: לא לתת לדף כולו להתקרב
  stack.addEventListener('gesturestart', e => e.preventDefault());

  // גלגלת העכבר (או צביטה במשטח המגע של מחשב נייד) מעל הכרטיס
  stack.addEventListener('wheel', e => {
    // כשהכרטיס לא מוגדל, גלילה כלפי מטה ממשיכה לגלול את הדף
    if (zoom.z === 1 && e.deltaY > 0 && !e.ctrlKey) return;
    e.preventDefault();
    const step = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    zoomAt(zoom.z * Math.exp(-step * 0.002), e.clientX, e.clientY);
  }, { passive: false });
  stack.addEventListener('dblclick', e => { if (zoom.z > 1) resetZoom(); });

  document.getElementById('zoomReset').onclick = resetZoom;
  addEventListener('resize', applyZoom);
}

// ---------- העברה חד-פעמית מגרסאות קודמות ----------
// גרסאות קודמות של האתר שמרו עיצובים ב-localStorage וגופנים ב-IndexedDB.
// בכניסה הראשונה עם גוגל מעבירים אותם לחשבון, ורק אחרי שהשמירה בענן הצליחה מוחקים אותם מהדפדפן.
function legacyDesigns() {
  const out = [];
  try {
    const list = JSON.parse(localStorage.getItem('card-studio-designs'));
    if (Array.isArray(list)) out.push(...list);
  } catch (e) {}
  try {
    const old = JSON.parse(localStorage.getItem('card-studio-v1'));
    if (old && old.fields) out.push(old);
  } catch (e) {}
  return out.map(d => { const u = upgrade(d); u.saved = true; return u; });
}
function legacyFonts() {
  return new Promise(resolve => {
    if (!window.indexedDB) return resolve([]);
    let req;
    try { req = indexedDB.open('card-studio-fonts'); } catch (e) { return resolve([]); }
    req.onupgradeneeded = () => req.transaction.abort(); // אין מסד ישן: לא יוצרים חדש
    req.onerror = () => resolve([]);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('fonts')) { db.close(); return resolve([]); }
      const all = db.transaction('fonts').objectStore('fonts').getAll();
      all.onsuccess = () => { db.close(); resolve(all.result || []); };
      all.onerror = () => { db.close(); resolve([]); };
    };
  });
}
function clearLegacy() {
  for (const k of ['card-studio-designs', 'card-studio-current', 'card-studio-v1', 'card-studio-last-backup']) {
    try { localStorage.removeItem(k); } catch (e) {}
  }
  try { indexedDB.deleteDatabase('card-studio-fonts'); } catch (e) {}
}
async function importLegacy() {
  const list = legacyDesigns();
  const fonts = await legacyFonts();
  if (!list.length && !fonts.length) return 0;
  let added = 0;
  for (const d of list) {
    if (designs.some(x => x.id === d.id)) continue;
    await Cloud.saveDesign(d);
    designs.push(d);
    added++;
  }
  for (const f of fonts) {
    if (uploadedFonts.includes(f.name)) continue;
    await Cloud.saveFont(f.name, f.data);
    await addFontFace(f.name, f.data).catch(() => {});
  }
  clearLegacy();
  return added;
}

// ---------- שיתוף עיצובים ----------
// בעל העיצוב מזמין אנשים לפי כתובת המייל שלהם בגוגל, עם הרשאה: צפייה, צפייה ותגובות, או עריכה.
// ההזמנה מופיעה אצל המוזמן ב"העיצובים שלי", והגישה נפתחת רק אחרי שהוא מאשר (נבדק גם בכללי Firestore).
const ROLES = [
  { id: 'view', name: 'צפייה', hint: 'רואים את העיצוב, מדפיסים ומורידים' },
  { id: 'comment', name: 'תגובות', hint: 'רואים את העיצוב וכותבים תגובות' },
  { id: 'edit', name: 'עריכה', hint: 'משנים את העיצוב יחד איתכם' },
];
const roleName = id => (ROLES.find(r => r.id === id) || ROLES[0]).name;
const ICON_PEOPLE = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 19c.6-3.3 3-5 6-5s5.4 1.7 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 13.6c2.3.2 4 1.7 4.5 4.4"/></svg>';
const ICON_CHAT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4h0A2.5 2.5 0 0 1 4 13.5z"/><path d="M8 8.5h8M8 11.5h5"/></svg>';

let ownShares = [];   // הזמנות ששלחתי
let invites = [];     // הזמנות שקיבלתי (כולל כאלה שכבר אישרתי)
let sharedItems = []; // עיצובים ששותפו איתי ואישרתי: { share, design }
let sharedCtx = null; // כשהעיצוב הפתוח שייך למישהו אחר: { owner, ownerName, role, shareId }
let shareError = '';  // אם הענן סירב (למשל כללי האבטחה עוד לא עודכנו)

const sharesOf = id => ownShares.filter(x => x.designId === id);
function canSave(id) {
  const sh = sharedItems.find(x => x.design.id === id);
  return !sh || sh.share.role === 'edit';
}
const canComment = () => !sharedCtx || sharedCtx.role !== 'view';
// האם לעיצוב הפתוח יש עוד אנשים (כדי להציג תגובות ולעקוב אחרי שינויים)
const openIsShared = () => !!sharedCtx || sharesOf(state.id).some(x => x.status === 'accepted');

// ההזמנות ששלחתי ושקיבלתי מגיעות בזמן אמת מהענן. כשהן משתנות טוענים מחדש את העיצובים ששותפו איתי
let unwatchShares = [];
function startShareWatch() {
  stopShareWatch();
  if (account !== 'user' || !Cloud.user.email) return;
  const fail = e => { console.warn('לא הצלחתי לטעון שיתופים', e); shareError = (e && e.code) || 'error'; };
  unwatchShares = [
    Cloud.watchMyShares(list => {
      ownShares = list;
      shareError = '';
      syncWatch();
      updateCommentsBtn();
      if (sharePeopleRedraw) sharePeopleRedraw();
      if (currentView === 'mine') renderGallery('mine');
    }, fail),
    Cloud.watchInvites(list => { invites = list; shareError = ''; refreshShares(); }, fail),
  ];
}
function stopShareWatch() { unwatchShares.forEach(f => f()); unwatchShares = []; }

async function refreshShares() {
  if (account !== 'user') return;
  const token = refreshShares.token = (refreshShares.token || 0) + 1;
  const accepted = invites.filter(x => x.status === 'accepted');
  const next = [];
  await Promise.all(accepted.map(async sh => {
    const old = sharedItems.find(x => x.share.id === sh.id);
    try {
      const d = await Cloud.loadShared(sh.owner, sh.designId);
      if (!d) return;
      const up = upgrade(d);
      // העיצוב הפתוח נשאר אותו אובייקט, כדי שהעורך לא יאבד אותו
      if (old && old.design === state) { if (!dirty.has(up.id) && (up.updated || 0) > (state.updated || 0)) Object.assign(state, up, { saved: true }); next.push({ share: sh, design: state }); }
      else next.push({ share: sh, design: Object.assign(up, { saved: true }) });
    } catch (e) { console.warn('לא הצלחתי לפתוח עיצוב משותף', sh.id, e); }
  }));
  if (token !== refreshShares.token) return;
  sharedItems = next.sort((a, b) => (b.design.updated || 0) - (a.design.updated || 0));
  if (sharedCtx) {
    const cur = sharedItems.find(x => x.share.id === sharedCtx.shareId);
    if (!cur) { toast('השיתוף של העיצוב הזה הסתיים'); startFresh(); }
    else if (cur.share.role !== sharedCtx.role) {
      setSharedCtx(cur.share);
      toast(`ההרשאה שלכם בעיצוב הזה עכשיו: ${roleName(cur.share.role)}`);
    }
  }
  updateInviteDot();
  syncWatch();
  if (currentView === 'mine') { renderInvites(); renderSharedList(); }
}

function updateInviteDot() {
  const n = invites.filter(x => x.status === 'pending').length;
  const tab = document.querySelector('.tab[data-view=mine]');
  let dot = tab.querySelector('.invite-dot');
  if (!n) { if (dot) dot.remove(); return; }
  if (!dot) { dot = document.createElement('span'); dot.className = 'invite-dot'; tab.appendChild(dot); }
  dot.title = n === 1 ? 'הזמנה חדשה לשיתוף' : `${n} הזמנות חדשות לשיתוף`;
}

// הזמנות שמחכות לאישור, בראש "העיצובים שלי"
function renderInvites() {
  const box = document.getElementById('inviteBox');
  const list = account === 'user' ? invites.filter(x => x.status === 'pending') : [];
  box.hidden = !list.length;
  box.innerHTML = list.length ? `<div class="label-line">הזמנות לשיתוף</div>` : '';
  for (const sh of list) {
    const row = document.createElement('div');
    row.className = 'invite';
    row.innerHTML = `<span class="invite-ic">${ICON_PEOPLE}</span>
      <div class="invite-text">הזמנה מ<b>${escapeXml(sh.ownerName || sh.ownerEmail)}</b> לעיצוב <b>"${escapeXml(sh.designName || 'ללא שם')}"</b>
        <span class="role-pill">${roleName(sh.role)}</span></div>
      <div class="invite-btns"><button class="btn btn-small inv-yes">אישור</button><button class="btn btn-small btn-light inv-no">דחייה</button></div>`;
    row.querySelector('.inv-yes').onclick = e => withBusy(e.currentTarget, 'מאשר...', () => answerInvite(sh, true));
    row.querySelector('.inv-no').onclick = () => confirmThen({ title: 'לדחות את ההזמנה?', text: `העיצוב "${sh.designName || 'ללא שם'}" לא יופיע אצלכם.`, ok: 'לדחות' },
      () => answerInvite(sh, false));
    box.appendChild(row);
  }
}
async function answerInvite(sh, yes) {
  try {
    await Cloud.answerInvite(sh.id, yes);
    sh.status = yes ? 'accepted' : 'declined';
    toast(yes ? 'אישרתם. העיצוב מופיע עכשיו ב"משותפים איתי"' : 'ההזמנה נדחתה');
    await refreshShares();
  } catch (e) { console.warn(e); toast('לא הצלחתי לענות על ההזמנה. נסו שוב', 4000); }
}

// עיצובים ששותפו איתי, מתחת לעיצובים שלי
function renderSharedList() {
  const wrap = document.getElementById('sharedBox');
  const box = document.getElementById('sharedList');
  wrap.hidden = !(account === 'user' && sharedItems.length);
  box.innerHTML = '';
  for (const { share: sh, design: d } of sharedItems) {
    const item = document.createElement('div');
    item.className = 'gitem shared' + (sharedCtx && sharedCtx.shareId === sh.id ? ' current' : '');
    const c0 = d.cards[0];
    item.innerHTML = `
      <div class="gthumb"><div class="gface">${cardSvg(d, c0.sides.front)}</div>
        ${!noBack(d, c0) ? `<div class="gface gback">${cardSvg(d, c0.sides.back)}</div>` : ''}
        <span class="share-badge">${ICON_PEOPLE} ${roleName(sh.role)}</span></div>
      <div class="gname">${escapeXml(designName(d))}</div>
      <div class="gmeta">מאת ${escapeXml(sh.ownerName || sh.ownerEmail)}</div>
      <div class="gmeta">עודכן ${formatDate(d.updated)}</div>
      <div class="gbtns"><button class="btn btn-small sh-open">פתיחה</button><button class="btn btn-small btn-light sh-copy">עותק אצלי</button><button class="btn btn-small btn-danger sh-leave">יציאה</button></div>`;
    item.querySelector('.gthumb').onclick = item.querySelector('.sh-open').onclick = () => openShared(sh.id);
    item.querySelector('.sh-copy').onclick = () => copyShared(d);
    item.querySelector('.sh-leave').onclick = () => confirmThen({ title: 'לצאת מהשיתוף?', text: `"${designName(d)}" לא יופיע אצלכם יותר. אפשר לבקש מ${sh.ownerName || 'הבעלים'} להזמין שוב.`, ok: 'לצאת', danger: true },
      () => leaveShare(sh));
    box.appendChild(item);
  }
}
async function leaveShare(sh) {
  try {
    await Cloud.removeShare(sh.id);
    if (sharedCtx && sharedCtx.shareId === sh.id) startFresh();
    sharedItems = sharedItems.filter(x => x.share.id !== sh.id);
    invites = invites.filter(x => x.id !== sh.id);
    renderGallery('mine');
    toast('יצאתם מהשיתוף');
  } catch (e) { console.warn(e); toast('לא הצלחתי לצאת מהשיתוף. נסו שוב', 4000); }
}
function copyShared(d) {
  const copy = structuredClone(d);
  Object.assign(copy, { id: newId(), name: designName(d), created: Date.now(), updated: Date.now(), deleted: null, saved: true });
  designs.unshift(copy);
  refreshGallery('mine', copy);
  toast('נשמר עותק ב"העיצובים שלי"');
}

function openShared(shareId) {
  const it = sharedItems.find(x => x.share.id === shareId);
  if (!it) return;
  state = it.design;
  setSharedCtx(it.share);
  sideKey = 'front';
  cardIdx = 0;
  setEditMode(false);
  buildEditor();
  resetHistory();
  showStep(sharedCtx.role === 'edit' ? 'design' : 'out');
  showView('edit');
}

// העורך במצב עיצוב משותף: פס עם שם הבעלים וההרשאה. בצפייה ובתגובות רק הדפסה, הורדה ותגובות
function setSharedCtx(sh) {
  sharedCtx = sh ? { owner: sh.owner, ownerName: sh.ownerName || sh.ownerEmail, role: sh.role, shareId: sh.id } : null;
  const ro = !!sharedCtx && sharedCtx.role !== 'edit';
  document.body.classList.toggle('shared-ro', ro);
  document.body.classList.toggle('shared-open', !!sharedCtx);
  const bar = document.getElementById('sharedBar');
  bar.hidden = !sharedCtx;
  if (sharedCtx) {
    bar.innerHTML = `<span class="sb-ic">${ICON_PEOPLE}</span><span class="sb-text">עיצוב של <b>${escapeXml(sharedCtx.ownerName)}</b> · ${
      { view: 'אפשר לצפות, להדפיס ולהוריד', comment: 'אפשר לצפות ולהגיב', edit: 'אפשר לערוך, והשינויים נשמרים אצלו' }[sharedCtx.role]}</span>
      <button class="btn btn-small btn-light sb-copy">עותק אצלי</button>`;
    bar.querySelector('.sb-copy').onclick = () => copyShared(state);
    if (ro && currentStep !== 'out') showStep('out');
    if (ro) setEditMode(false);
  }
  updateCommentsBtn();
  syncWatch();
}

// ---------- חלון השיתוף (אצל בעל העיצוב) ----------
let sharePeopleRedraw = null;
async function openShareSheet(d = state) {
  if (account !== 'user') {
    if (!Cloud.configured()) return toast('שיתוף זמין רק כשהאתר מחובר לענן');
    // חלון הפתיחה מציע כניסה עם גוגל (הכניסה חייבת לצאת ישר מלחיצה, לכן לא מתוך החלון הזה)
    if (await ask({ title: 'שיתוף דורש חשבון', text: 'כדי לשתף עיצוב עם אנשים אחרים צריך להיכנס עם Google.', ok: 'לכניסה' })) showWelcome('choose');
    return;
  }
  if (sharedCtx && d === state) return toast('רק מי שיצר את העיצוב יכול לשתף אותו');
  if (!d.saved) touch();
  flushSaves();
  let role = 'edit';
  const body = openSheet(`שיתוף "${designName(d)}"`, `
    <p class="hint-small">מזמינים לפי כתובת ה-Gmail שאיתה הם נכנסים לאתר. ההזמנה מופיעה אצלם ב"העיצובים שלי", והגישה נפתחת רק אחרי שהם מאשרים.</p>
    ${shareError ? `<p class="share-warn">השיתוף עוד לא פעיל בחשבון הענן של האתר (${escapeXml(shareError)}). צריך לפרסם את כללי האבטחה החדשים ב-Firebase.</p>` : ''}
    <form class="share-form">
      <input class="name-input share-email" type="email" inputmode="email" autocomplete="email" placeholder="example@gmail.com" dir="ltr" required>
      <div class="chips share-roles">${ROLES.map(r => `<button type="button" class="chip" data-role="${r.id}" title="${r.hint}">${r.name}</button>`).join('')}</div>
      <p class="hint-small share-role-hint"></p>
      <button class="btn btn-main share-send" type="submit">שליחת הזמנה</button>
    </form>
    <div class="label-line">משותף עם</div>
    <div class="share-people"></div>`);
  const roleBtns = body.querySelectorAll('.share-roles .chip');
  const syncRole = () => {
    roleBtns.forEach(b => b.classList.toggle('active', b.dataset.role === role));
    body.querySelector('.share-role-hint').textContent = ROLES.find(r => r.id === role).hint;
  };
  roleBtns.forEach(b => (b.onclick = () => { role = b.dataset.role; syncRole(); }));
  syncRole();
  const people = body.querySelector('.share-people');
  const drawPeople = () => {
    const list = sharesOf(d.id).sort((a, b) => a.created - b.created);
    people.innerHTML = list.length ? '' : '<p class="empty small">עוד לא שיתפתם את העיצוב הזה.</p>';
    for (const sh of list) {
      const row = document.createElement('div');
      row.className = 'person';
      const status = { pending: 'ממתין לאישור', accepted: 'אישר', declined: 'דחה' }[sh.status] || '';
      row.innerHTML = `<span class="avatar">${escapeXml((sh.name || sh.email)[0].toUpperCase())}</span>
        <div class="person-who"><b>${escapeXml(sh.name || sh.email)}</b>${sh.name ? `<span dir="ltr">${escapeXml(sh.email)}</span>` : ''}
          <span class="status-pill s-${sh.status}">${status}</span></div>
        <div class="person-tools">
          <div class="chips role-mini">${ROLES.map(r => `<button class="chip${r.id === sh.role ? ' active' : ''}" data-role="${r.id}">${r.name}</button>`).join('')}</div>
          ${sh.status === 'pending' ? '<button class="btn btn-small btn-light p-tell">לספר להם</button>' : ''}
          <button class="lp-close p-del" title="הסרה מהשיתוף" aria-label="הסרה מהשיתוף">✕</button>
        </div>`;
      row.querySelectorAll('.role-mini .chip').forEach(b => (b.onclick = async () => {
        if (b.dataset.role === sh.role) return;
        try { await Cloud.setShareRole(sh.id, b.dataset.role); sh.role = b.dataset.role; drawPeople(); toast(`ההרשאה שונתה ל${roleName(sh.role)}`); }
        catch (e) { console.warn(e); toast('לא הצלחתי לשנות את ההרשאה', 4000); }
      }));
      const tell = row.querySelector('.p-tell');
      if (tell) tell.onclick = () => tellInvite(sh);
      row.querySelector('.p-del').onclick = async () => {
        if (!await ask({ title: 'להפסיק לשתף?', text: `${sh.name || sh.email} לא יוכל יותר לפתוח את העיצוב.`, ok: 'להפסיק לשתף', danger: true })) return;
        try { await Cloud.removeShare(sh.id); ownShares = ownShares.filter(x => x.id !== sh.id); drawPeople(); renderGallery('mine'); updateCommentsBtn(); toast('השיתוף הופסק'); }
        catch (e) { console.warn(e); toast('לא הצלחתי להפסיק את השיתוף', 4000); }
      };
      people.appendChild(row);
    }
  };
  drawPeople();
  sharePeopleRedraw = drawPeople;
  body.querySelector('.share-form').onsubmit = e => {
    e.preventDefault();
    const input = body.querySelector('.share-email');
    const email = input.value.trim().toLowerCase();
    if (!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(email)) { toast('כתובת המייל לא נראית תקינה'); input.focus(); return; }
    if (email === (Cloud.user.email || '').toLowerCase()) { toast('זו הכתובת שלכם'); return; }
    if (sharesOf(d.id).some(x => x.email === email)) { toast('כבר שיתפתם עם הכתובת הזאת. אפשר לשנות לה את ההרשאה ברשימה'); return; }
    withBusy(body.querySelector('.share-send'), 'שולח...', async () => {
      try {
        await flushSaves();
        if (d !== state && account === 'user') await Cloud.saveDesign(d);
        const sh = await Cloud.invite(d, designName(d), email, role);
        if (!ownShares.some(x => x.id === sh.id)) ownShares.push(sh);
        input.value = '';
        drawPeople();
        renderGallery('mine');
        toast('ההזמנה נשלחה. היא תופיע אצלם כשייכנסו לאתר', 4000);
      } catch (err) {
        console.warn(err);
        toast(String(err && err.code).includes('permission') ? 'השיתוף עוד לא פעיל: צריך לפרסם את כללי האבטחה החדשים ב-Firebase' : 'לא הצלחתי לשלוח את ההזמנה. נסו שוב', 5000);
      }
    });
  };
}
// הודעה קצרה בוואטסאפ, כדי שהמוזמן יידע להיכנס ולאשר
function tellInvite(sh) {
  const url = location.origin + location.pathname;
  const text = `שיתפתי איתך את העיצוב "${sh.designName}" בסטודיו לכרטיסים (${roleName(sh.role)}). כדי לפתוח אותו, היכנס/י לאתר עם חשבון Google של ${sh.email} ואשר/י את ההזמנה ב"העיצובים שלי": ${url}`;
  open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
}

// ---------- מעקב חי ותגובות ----------
// כשהעיצוב הפתוח משותף: שינויים של אחרים נכנסים לבד, והתגובות מתעדכנות
let watchKey = '', unwatchDesign = null, unwatchComments = null, comments = [], commentsSeen = 0;
function syncWatch() {
  const owner = sharedCtx ? sharedCtx.owner : Cloud.user && Cloud.user.uid;
  const key = account === 'user' && state.saved && openIsShared() ? `${owner}/${state.id}` : '';
  if (key === watchKey) return;
  if (unwatchDesign) unwatchDesign();
  if (unwatchComments) unwatchComments();
  unwatchDesign = unwatchComments = null;
  comments = [];
  watchKey = key;
  updateCommentsBtn();
  if (!key) return;
  const id = state.id;
  unwatchDesign = Cloud.watchDesign(owner, id, d => applyRemote(d));
  unwatchComments = Cloud.watchComments(owner, id, list => {
    comments = list;
    updateCommentsBtn();
    if (!document.getElementById('sheet').hidden && document.querySelector('.comments-list')) drawComments();
  }, e => console.warn('תגובות', e));
}
// ---------- עריכה משותפת בלי למחוק שינויים של אחרים ----------
// לכל עיצוב משותף זוכרים את הגרסה האחרונה שראינו בענן (syncBase). כשגם אנחנו וגם השותף שינינו,
// ממזגים: מה שרק צד אחד שינה נשמר, ובשינוי של אותו דבר בדיוק (אותו טקסט, אותה שכבה) השינוי שלנו קובע.
// המיזוג הוא לפי כרטיס, צד, ובתוך הצד לפי כל טקסט וכל הגדרה בנפרד.
// כל שמירה של עיצוב משותף מקבלת מזהה גרסה (rev) ואת מזהה הגרסה שעליה נבנתה (parentRev).
// כך, כשמגיעה גרסה של השותף, יודעים מאיזו גרסה הוא התחיל, וממזגים מולה (גם כששנינו שמרנו באותו רגע).
const syncBase = {}, syncRev = {};
const revs = new Map(); // מזהה גרסה -> התוכן שלה (הגרסאות האחרונות שראינו או ששמרנו)
function knownRev(rev, json) {
  if (!rev) return;
  revs.set(rev, json);
  if (revs.size > 60) revs.delete(revs.keys().next().value);
}
const plainJson = d => JSON.stringify(d, (k, v) => (k === 'updated' || k === 'saved' || k === 'rev' || k === 'parentRev' ? undefined : v));
const isSharedDesign = id => (sharedCtx && state.id === id) || sharesOf(id).some(x => x.status === 'accepted') || sharedItems.some(x => x.design.id === id);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function merge3(base, ours, theirs) {
  if (same(ours, theirs)) return structuredClone(ours);
  if (same(base, ours)) return structuredClone(theirs);
  if (same(base, theirs)) return structuredClone(ours);
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  if (isObj(base) && isObj(ours) && isObj(theirs)) {
    const out = {};
    for (const k of new Set([...Object.keys(ours), ...Object.keys(theirs), ...Object.keys(base)])) {
      const inO = k in ours, inT = k in theirs, inB = k in base;
      if (!inO && !inT) continue;
      if (!inO) { if (!inB || !same(base[k], theirs[k])) out[k] = structuredClone(theirs[k]); continue; }   // אנחנו מחקנו, הם לא שינו: נשאר מחוק
      if (!inT) { if (!inB || !same(base[k], ours[k])) out[k] = structuredClone(ours[k]); continue; }
      out[k] = merge3(inB ? base[k] : undefined, ours[k], theirs[k]);
    }
    return out;
  }
  // רשימת הכרטיסים: אם רק צד אחד שינה את מספר הכרטיסים, לוקחים את הרשימה שלו וממזגים כל כרטיס שקיים בשלושתן
  if (Array.isArray(base) && Array.isArray(ours) && Array.isArray(theirs) && base.length && isObj(base[0])) {
    const list = structuredClone(ours.length !== base.length ? ours : theirs);
    const n = Math.min(base.length, ours.length, theirs.length);
    for (let i = 0; i < n; i++) list[i] = merge3(base[i], ours[i], theirs[i]);
    return list;
  }
  return structuredClone(ours);
}
function replaceDesign(target, next) {
  const keep = { id: target.id, saved: target.saved, updated: target.updated, deleted: target.deleted };
  for (const k of Object.keys(target)) delete target[k];
  Object.assign(target, next, keep);
  if (target !== state) return;
  cardIdx = Math.min(cardIdx, state.cards.length - 1);
  hist.base = snap();
  buildFields();
  buildColors();
  render();
}
async function mergeBeforeSave(owner, target) {
  const base = syncBase[target.id];
  const remote = await Cloud.loadShared(owner, target.id).catch(() => null);
  if (!remote) return;
  const theirs = JSON.parse(plainJson(upgrade(remote)));
  const tj = JSON.stringify(theirs);
  knownRev(remote.rev, tj);
  const from = (remote.parentRev && revs.get(remote.parentRev)) || base;
  syncRev[target.id] = remote.rev || null;
  syncBase[target.id] = tj;
  if (!base || tj === base) return;
  replaceDesign(target, merge3(JSON.parse(from), JSON.parse(plainJson(target)), theirs));
}
function applyRemote(d) {
  if (d.id !== state.id) return;
  const theirs = JSON.parse(plainJson(upgrade(d)));
  const tj = JSON.stringify(theirs), mine = plainJson(state);
  knownRev(d.rev, tj);
  // מתחילים מהגרסה שהשותף בנה עליה, אם אנחנו מכירים אותה
  const base = (d.parentRev && revs.get(d.parentRev)) || syncBase[d.id];
  syncBase[d.id] = tj;
  syncRev[d.id] = d.rev || null;
  if (tj === mine) return;                 // השמירה שלנו חזרה מהענן, או שאין שינוי
  if (!base) {
    // פעם ראשונה שרואים את העיצוב בענן: אם אין לנו שינויים שעוד לא נשמרו, מקבלים את הגרסה שלו
    if (dirty.has(d.id) || !((d.updated || 0) > (state.updated || 0))) return;
    replaceDesign(state, JSON.parse(tj));
  } else if (tj === base) {
    return;
  } else if (mine === base && !dirty.has(d.id)) {
    replaceDesign(state, JSON.parse(tj));
  } else {
    // שנינו שינינו: ממזגים, והתוצאה נשמרת בענן
    const merged = merge3(JSON.parse(base), JSON.parse(mine), theirs);
    replaceDesign(state, merged);
    if (plainJson(state) !== tj) persist(state);
  }
  toast('העיצוב עודכן אצל שותף', 2000);
}
function updateCommentsBtn() {
  const b = document.getElementById('commentsBtn');
  if (!b) return;
  b.hidden = !(account === 'user' && openIsShared());
  const n = comments.length;
  b.querySelector('.cm-count').textContent = n || '';
  b.querySelector('.cm-count').hidden = !n;
  b.classList.toggle('has-new', n > commentsSeen && !!watchKey);
}
const commentWhere = c => c.card == null ? '' : `${state.cards.length > 1 ? `כרטיס ${c.card + 1} · ` : ''}${sideName(state, c.side) || ''}`;
function openComments() {
  commentsSeen = comments.length;
  updateCommentsBtn();
  const body = openSheet('תגובות', `
    <div class="comments-list"></div>
    ${canComment() ? `<form class="comment-form">
      <textarea class="comment-text" rows="2" maxlength="2000" placeholder="מה דעתכם? התגובה תופיע ליד ${state.cards.length > 1 ? 'הכרטיס' : 'הצד'} שפתוח עכשיו"></textarea>
      <button class="btn btn-main btn-inline" type="submit">שליחה</button></form>`
      : '<p class="hint-small">יש לכם הרשאת צפייה, אז אפשר לקרוא תגובות אבל לא לכתוב.</p>'}`, () => { commentsSeen = comments.length; updateCommentsBtn(); });
  drawComments();
  const form = body.querySelector('.comment-form');
  if (form) form.onsubmit = e => {
    e.preventDefault();
    const ta = form.querySelector('.comment-text');
    const text = ta.value.trim();
    if (!text) return;
    const owner = sharedCtx ? sharedCtx.owner : Cloud.user.uid;
    withBusy(form.querySelector('button'), 'שולח...', async () => {
      try { await Cloud.addComment(owner, state.id, { text, card: cardIdx, side: sideKey }); ta.value = ''; commentsSeen = comments.length + 1; }
      catch (err) { console.warn(err); toast('התגובה לא נשלחה. נסו שוב', 4000); }
    });
  };
}
function drawComments() {
  const box = document.querySelector('#sheet .comments-list');
  if (!box) return;
  const me = Cloud.user && Cloud.user.uid;
  const owner = sharedCtx ? sharedCtx.owner : me;
  box.innerHTML = comments.length ? '' : '<p class="empty small">עוד אין תגובות.</p>';
  for (const c of comments) {
    const row = document.createElement('div');
    row.className = 'comment' + (c.uid === me ? ' mine' : '');
    const where = commentWhere(c);
    row.innerHTML = `<div class="cm-head"><b>${escapeXml(c.uid === me ? 'אני' : c.name || 'שותף')}</b><span class="cm-time">${formatDate(c.created)}</span>
      ${where ? `<button class="cm-where" title="מעבר לכרטיס">${escapeXml(where)}</button>` : ''}
      ${c.uid === me || owner === me ? '<button class="cm-del" title="מחיקה" aria-label="מחיקת התגובה">✕</button>' : ''}</div>
      <div class="cm-text"></div>`;
    row.querySelector('.cm-text').textContent = c.text;
    const w = row.querySelector('.cm-where');
    if (w) w.onclick = () => { closeSheet(); if (c.card < state.cards.length) goCard(c.card); if (c.side && c.side !== sideKey) switchSide(c.side); };
    const del = row.querySelector('.cm-del');
    if (del) del.onclick = () => Cloud.deleteComment(owner, state.id, c.id).catch(e => { console.warn(e); toast('לא הצלחתי למחוק', 3000); });
    box.appendChild(row);
  }
  box.scrollTop = box.scrollHeight;
}

// ---------- חשבון: כניסה עם גוגל או מצב אורח ----------
function setupAccount() {
  document.getElementById('googleBtn').onclick = e => signInGoogle(e.currentTarget);
  setupLanding();
  document.getElementById('nudgeSignIn').onclick = e => signInGoogle(e.currentTarget);
  document.getElementById('nudgeClose').onclick = () => { guestNudgeClosed = true; document.getElementById('guestNudge').hidden = true; };
  document.getElementById('guestBtn').onclick = () => enterGuest();
  // אורח שסוגר את הדף מאבד את העיצובים, אז הדפדפן שואל לפני
  addEventListener('beforeunload', e => {
    if (account === 'guest' && designs.length) { e.preventDefault(); e.returnValue = ''; }
  });
  addEventListener('pagehide', flushSaves);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSaves(); });

  if (!Cloud.configured()) { enterGuest(); return; }
  showWelcome('loading');
  const startCloud = () => Cloud.start(onAuth).catch(err => {
    console.warn('החיבור ל-Firebase נכשל', err);
    if (!account) showWelcome('choose');
    toast('לא הצלחתי להתחבר לענן. אפשר להמשיך כאורח', 4000);
  });
  // מי שכבר נכנס בעבר: מתחברים מיד. מבקר חדש רואה מיד את דף הנחיתה, ו-Firebase נטען ברקע
  Cloud.hasSavedLogin().then(saved => {
    if (saved) return startCloud();
    if (!account) showWelcome('choose');
    const later = () => (window.requestIdleCallback ? requestIdleCallback(startCloud, { timeout: 2500 }) : setTimeout(startCloud, 800));
    if (document.readyState === 'complete') later(); else addEventListener('load', later, { once: true });
  });
}

function showWelcome(mode) {
  const el = document.getElementById('welcome');
  // בלי חשבון מחובר, מבקר חדש מקבל את דף הנחיתה במקום חלון הבחירה
  if (mode === 'choose' && wantsLanding()) { el.hidden = true; return showLanding(); }
  if (mode) hideLanding();
  el.hidden = !mode;
  if (!mode) return;
  document.getElementById('welcomeLoading').hidden = mode !== 'loading';
  document.getElementById('welcomeChoose').hidden = mode === 'loading';
  document.getElementById('googleBtn').hidden = !Cloud.configured();
  document.getElementById('guestBtn').textContent = account === 'guest' ? 'חזרה כאורח' : 'המשך כאורח';
}

// ---------- דף הנחיתה ----------
// מבקר חדש (לא מחובר, ובלי מקום שמור בכתובת) רואה קודם דף שמסביר מה אפשר לעשות באתר.
// מי שמחובר כבר נכנס ישר לעורך, וגם ריענון (המקום שמור בכתובת) חוזר ישר לאותו מקום.
let landingDone = false;
const wantsLanding = () => !landingDone && !START_LOC.view;

function showLanding() {
  const el = document.getElementById('landing');
  if (!el.hidden) return;
  buildLandingCards();
  document.getElementById('welcome').hidden = true;
  el.hidden = false;
  el.scrollTop = 0;
  document.body.classList.add('landing-open');
  if (!reducedMotion() && el.animate) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out' });
}

function hideLanding() {
  const el = document.getElementById('landing');
  if (el.hidden) return;
  landingDone = true;
  document.body.classList.remove('landing-open');
  if (reducedMotion() || !el.animate) { el.hidden = true; return; }
  el.style.pointerEvents = 'none';
  const done = () => { el.hidden = true; el.style.pointerEvents = ''; };
  el.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(1.015)' }], { duration: 320, easing: 'ease-in' }).finished.then(done, done);
}

// כרטיסים לדוגמה בראש הדף, מצוירים באותו מנוע של העורך (לא נשמרים בשום מקום)
function buildLandingCards() {
  const box = document.getElementById('ldCards');
  if (box.childElementCount) return;
  const make = (kind, layers, fonts, palette, texts) => {
    const d = newDesign(kind);
    d.palette = palette;
    const s = d.cards[0].sides.front;
    s.layers = layers;
    FIELD_KEYS.forEach((key, i) => {
      s.fields[key].font = fonts[i] || null;
      if (texts && texts[i] != null) s.fields[key].text = texts[i];
    });
    return d;
  };
  const samples = [
    make('invite', ['arches'], SERIF, 'gold'),
    make('greeting', ['ripples', 'speckle'], BOLD, 'warm', ['שנה טובה', 'מאחלים לכם\nשנה טובה ומתוקה', 'באהבה, משפחת כהן']),
    make('thanks', ['grid', 'fadelines'], CLEAN, 'olive'),
  ];
  box.innerHTML = samples.map((d, i) => {
    const { w, h } = sizeOf(d);
    return `<div class="ld-card ld-card-${i}" style="aspect-ratio: ${w} / ${h}">${cardSvg(d, d.cards[0].sides.front)}</div>`;
  }).join('');
}

function setupLanding() {
  for (const b of document.querySelectorAll('#landing [data-ld]')) {
    // הכניסה עם Google חייבת לצאת ישר מהלחיצה (אחרת הדפדפן חוסם את החלון)
    b.onclick = e => {
      if (b.dataset.ld === 'google') return signInGoogle(e.currentTarget);
      hideLanding();
      enterGuest();
    };
  }
}

// אפליקציות כמו פייסבוק ואינסטגרם פותחות קישורים בדפדפן פנימי, ו-Google לא מרשה להיכנס משם
function inAppBrowser() {
  const ua = navigator.userAgent || '';
  return /FBAN|FBAV|FB_IAB|Instagram|Line\/|WhatsApp|Snapchat|TikTok|musical_ly|; wv\)/i.test(ua);
}

async function inAppHelp() {
  const android = /Android/i.test(navigator.userAgent);
  const r = await ask({
    title: 'צריך לפתוח את האתר בדפדפן',
    text: 'Google לא מאפשרת להיכנס מתוך האפליקציה שבה נפתח הקישור. ' +
      (android ? 'לחצו "פתיחה ב-Chrome", או בתפריט ⋮ בחרו "פתיחה בדפדפן".' : 'בתפריט ··· או בכפתור השיתוף בחרו "פתיחה ב-Safari", או העתיקו את הקישור והדביקו אותו ב-Safari.'),
    ok: 'העתקת הקישור', cancel: 'סגירה', alt: android ? 'פתיחה ב-Chrome' : '',
  });
  if (r === 'alt') {
    location.href = `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;end`;
  } else if (r) {
    try { await navigator.clipboard.writeText(location.href); toast('הקישור הועתק. הדביקו אותו בדפדפן', 4000); }
    catch { toast(location.href, 8000); }
  }
}

// חייב להיקרא ישר מהלחיצה, בלי לחכות לכלום לפני: אחרת ספארי ודפדפנים אחרים חוסמים את חלון הכניסה
function signInGoogle(btn) {
  if (inAppBrowser()) return inAppHelp();
  let job;
  try { job = Cloud.signIn(); } catch (e) { job = Promise.reject(e); }
  return withBusy(btn, 'נכנסים...', () => job.catch(signInFailed));
}

function signInFailed(e) {
  {
    const code = e && e.code || '';
    if (code.includes('popup-closed') || code.includes('cancelled-popup')) return;
    console.warn('הכניסה נכשלה', e);
    toast(code.includes('popup-blocked') ? 'הדפדפן חסם את חלון הכניסה. אפשרו חלונות קופצים ונסו שוב'
      : code.includes('unauthorized-domain') ? 'האתר עוד לא מאושר לכניסה ב-Firebase'
      : code.includes('network-request-failed') ? 'אין חיבור לאינטרנט. בדקו את החיבור ונסו שוב'
      : code.includes('operation-not-supported') || code.includes('web-storage-unsupported') ? 'הדפדפן הזה לא מאפשר להיכנס. נסו לפתוח את האתר ב-Chrome או ב-Safari'
      : `הכניסה לא הצליחה. נסו שוב${code ? ` (${code.replace('auth/', '')})` : ''}`, 6000);
  }
}

async function signOutNow() {
  await flushSaves();
  await Cloud.signOut();
}

// פס קטן מעל הכרטיס: אורח שהתחיל לעבוד מקבל תזכורת שהעיצוב לא נשמר, עם כניסה בלחיצה אחת
let guestNudgeClosed = false;
function showGuestNudge() {
  const el = document.getElementById('guestNudge');
  el.hidden = guestNudgeClosed || account !== 'guest' || !Cloud.configured();
}

function enterGuest() {
  if (account === 'user') return;
  account = 'guest';
  showWelcome(null);
  updateAccountUi();
  restoreLoc();
}

async function onAuth(user) {
  if (user) return enterUser(user);
  if (account === 'user') {
    // יצאו מהחשבון: מנקים מהמסך את כל מה ששייך לו
    account = null;
    designs = [];
    dirty.clear();
    uploadedFonts.length = 0;
    for (const k in uploadedFontData) delete uploadedFontData[k];
    images = [];
    customPalettes = [];
    myTemplates = [];
    layerRowKey = '';
    lastBackup = 0;
    stopShareWatch();
    ownShares = []; invites = []; sharedItems = [];
    startFresh();
    updateInviteDot();
    syncWatch();
    toast('יצאתם מהחשבון');
  }
  updateAccountUi();
  if (account !== 'guest') showWelcome('choose');
}

async function enterUser(user) {
  showWelcome('loading');
  try {
    const [list, meta] = await Promise.all([Cloud.loadDesigns(), Cloud.getMeta()]);
    const fromGuest = account === 'guest' ? designs.filter(d => d.saved) : [];
    const guestFonts = account === 'guest' ? Object.entries(uploadedFontData) : [];
    const guestImages = account === 'guest' ? images.slice() : [];
    const guestPalettes = account === 'guest' ? customPalettes.slice() : [];
    const guestTemplates = account === 'guest' ? myTemplates.slice() : [];
    account = 'user';
    const all = list.map(upgrade);
    // מנקים מהפח עיצובים ישנים
    const expired = all.filter(d => d.deleted && Date.now() - d.deleted >= TRASH_DAYS * 864e5);
    designs = all.filter(d => !expired.includes(d));
    removeFromCloud(expired.map(d => d.id));
    for (const d of designs) if (!knownSize(d)) d.size = 'a6';
    // מה שעוצב כאורח עובר לחשבון
    for (const d of fromGuest) if (!designs.some(x => x.id === d.id)) designs.push(d);
    if (fromGuest.length) persist(...fromGuest);
    for (const [name, data] of guestFonts) Cloud.saveFont(name, data).catch(() => {});
    lastBackup = meta.lastBackup || 0;
    customPalettes = [...(meta.palettes || []), ...guestPalettes.filter(p => !(meta.palettes || []).some(x => x.id === p.id))];
    if (meta.settings) settings = { ...DEFAULT_SETTINGS, ...meta.settings };
    if (settings.installed) document.getElementById('installBtn').hidden = true;
    applySettings(false);
    buildPalettes();
    myTemplates = [...(meta.templates || []), ...guestTemplates.filter(t => !(meta.templates || []).some(x => x.id === t.id))];
    layerRowKey = '';
    if (guestPalettes.length || guestTemplates.length) saveSettings();
    try {
      images = await Cloud.loadImages();
      images.sort((a, b) => (b.created || 0) - (a.created || 0));
      for (const im of images) { im.url = bufToDataUrl(im.data, im.type); im.parts = Math.max(1, Math.ceil(im.data.byteLength / (700 * 1024))); }
    } catch (e) { console.warn('לא הצלחתי לטעון תמונות', e); images = []; }
    for (const im of guestImages) if (!images.some(x => x.id === im.id)) { images.unshift(im); Cloud.saveImage(im).catch(() => {}); }
    await restoreUploadedFonts();
    let imported = 0;
    try { imported = await importLegacy(); }
    catch (e) { console.warn('ההעברה מהדפדפן לענן נכשלה, ננסה שוב בכניסה הבאה', e); }
    if (!state.saved) {
      const latest = designs.filter(d => !d.deleted).sort((a, b) => b.updated - a.updated)[0];
      if (latest) state = latest;
    }
    // אחרי ריענון: חוזרים לעיצוב, לכרטיס ולצד שהיו פתוחים
    const back = locDesign();
    if (back) { state = back; setSharedCtx(null); }
    sideKey = back && START_LOC.side === 'back' && !back.oneSided ? 'back' : 'front';
    cardIdx = back ? Math.min(START_LOC.card, state.cards.length - 1) : 0;
    buildEditor();
    resetHistory();
    showStep(state.saved ? 'design' : 'kind');
    updateBackupAge();
    showView(currentView);
    updateAccountUi();
    showWelcome(null);
    restoreLoc();
    startShareWatch();
    if (imported) toast(`${imported} עיצובים שהיו שמורים בדפדפן עברו לחשבון ✓`, 4500);
    else if (fromGuest.length) toast('העיצובים שלכם עברו לחשבון ✓');
  } catch (e) {
    console.warn('לא הצלחתי לטעון מהענן', e);
    toast(`לא הצלחתי לטעון את העיצובים מהענן. נסו לרענן את הדף (${String(e && (e.code || e.message) || '').slice(0, 60)})`, 7000);
    await Cloud.signOut().catch(() => {});
  }
}

function updateAccountUi() {
  const user = account === 'user' ? Cloud.user : null;
  const btn = document.getElementById('accountBtn');
  btn.hidden = !account;
  const first = user ? (user.displayName || user.email || '').split(' ')[0] : 'אורח';
  const avatar = user && user.photoURL
    ? `<img class="avatar" src="${escapeXml(user.photoURL)}" alt="" referrerpolicy="no-referrer">`
    : `<span class="avatar">${escapeXml((first || '?')[0])}</span>`;
  btn.innerHTML = `${avatar}<span class="account-name">${escapeXml(first)}</span><span class="gear-badge" aria-hidden="true">
    <svg class="ic-gear" viewBox="0 0 24 24"><path d="M10.34 4.58 L10.70 2.08 L13.30 2.08 L13.66 4.58 L16.07 5.58 L18.09 4.07 L19.93 5.91 L18.42 7.93 L19.42 10.34 L21.92 10.70 L21.92 13.30 L19.42 13.66 L18.42 16.07 L19.93 18.09 L18.09 19.93 L16.07 18.42 L13.66 19.42 L13.30 21.92 L10.70 21.92 L10.34 19.42 L7.93 18.42 L5.91 19.93 L4.07 18.09 L5.58 16.07 L4.58 13.66 L2.08 13.30 L2.08 10.70 L4.58 10.34 L5.58 7.93 L4.07 5.91 L5.91 4.07 L7.93 5.58Z"/><circle cx="12" cy="12" r="3.2"/></svg>
    <svg class="ic-pen" viewBox="0 0 24 24"><path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19z"/><path d="M13.5 7l3.5 3.5"/></svg></span>`;
  setAccountTitle();
  if (currentView === 'settings') buildSettingsPage();
  document.getElementById('storageNote').textContent = user
    ? 'העיצובים שמורים בחשבון שלכם בענן. אפשר גם לשמור קובץ גיבוי ולפתוח אותו בכל מקום.'
    : 'במצב אורח העיצובים נמחקים כשסוגרים או מרעננים את הדף. כדי לשמור אותם, היכנסו עם Google או שמרו קובץ גיבוי.';
  document.body.classList.toggle('is-guest', account === 'guest');
  if (account !== 'guest') document.getElementById('guestNudge').hidden = true;
}


// עיצוב חדש לא נפתח ריק: הפנים מקבלים עיצוב מוכן מתוך הצירופים המתוכננים, ומתחת לכרטיס מוצע "הצעה אחרת"
function dressNew() {
  const s = state.cards[0].sides.front;
  const r = RECIPES[Math.floor(Math.random() * RECIPES.length)];
  s.layers = r.layers.slice();
  s.rot = {};
  s.seed = 0;
  s.color = null;
  FIELD_KEYS.forEach((key, i) => (s.fields[key].font = r.fonts[i] || null));
  suggestion = { key: `${state.id}|0|front` };
}

function startFresh() {
  state = newDesign();
  setSharedCtx(null);
  dressNew();
  sideKey = 'front';
  cardIdx = 0;
  buildEditor();
  resetHistory();
  showStep('kind');
  showView('edit');
}

// ---------- הפעלה ----------
async function init() {
  runIntro();
  for (const d of designs) if (!knownSize(d)) d.size = 'a6';
  applySettings(false);
  setupScrollRows();
  setupSettings();
  buildSelects();
  buildLayers();
  buildPalettes();
  buildTextPos();
  if (!state.saved) dressNew();
  buildEditor();
  resetHistory();
  showStep(state.saved ? 'design' : 'kind');
  updateCounts();
  updateBackupAge();
  setupInstall();
  setupBgMotion();
  setupWorkspace();

  document.querySelectorAll('.step-tab').forEach(b => (b.onclick = () => showStep(b.dataset.step)));
  document.getElementById('undo').onclick = undo;
  document.getElementById('redo').onclick = redo;
  document.addEventListener('keydown', e => {
    if (currentView !== 'edit' || !(e.ctrlKey || e.metaKey) || e.target.closest('textarea, input')) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
  });
  document.getElementById('share').onclick = () => share();
  document.getElementById('modeBtn').onclick = () => setEditMode(!editMode);
  document.getElementById('saveBtn2').onclick = saveNow;
  document.getElementById('backupBtn').onclick = e => withBusy(e.currentTarget, 'שומר...', backup);
  document.getElementById('restoreFile').onchange = e => { if (e.target.files[0]) restoreBackup(e.target.files[0]); e.target.value = ''; };
  // בטלפון: כשהמקלדת פתוחה הכרטיס קטן יותר, כדי שיישאר מקום לכתוב
  document.addEventListener('focusin', e => { if (e.target.matches('textarea, input[type=text]')) document.body.classList.add('typing'); });
  document.addEventListener('focusout', () => setTimeout(() => {
    if (!document.activeElement || !document.activeElement.matches('textarea, input[type=text]')) document.body.classList.remove('typing');
  }, 100));

  for (const t of document.querySelectorAll('.tab')) t.onclick = () => {
    const from = VIEW_ORDER.indexOf(currentView), to = VIEW_ORDER.indexOf(t.dataset.view);
    showView(t.dataset.view, to > from ? 'from-left' : to < from ? 'from-right' : null);
  };
  setupSwipe();
  setupStackSwipe();
  document.getElementById('download').onclick = () => runJob('מכין להורדה', downloadAll);
  document.getElementById('print').onclick = () => startPrint();
  document.getElementById('pdfBtn').onclick = () => runJob('מכין קובץ PDF', () => downloadPdf());
  document.getElementById('shopPdf').onclick = () => runJob('מכין קובץ לבית דפוס', () => downloadShopPdf());
  document.getElementById('saveBtn').onclick = saveNow;
  document.getElementById('versionsBtn').onclick = openVersions;
  document.getElementById('designName').oninput = e => { state.name = e.target.value; touch(); };
  document.getElementById('addCard').onclick = addCard;
  document.getElementById('fewerCards').onclick = () => setCardCount(state.cards.length - 1);
  const cnt = document.getElementById('cardCount');
  cnt.onchange = () => setCardCount(cnt.value);
  // Enter מאשר את המספר. מונעים ממנו "ללחוץ" גם על כפתור בחלון השאלה שנפתח מיד אחריו
  cnt.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); setTimeout(() => cnt.blur(), 0); } };
  cnt.onfocus = () => cnt.select();
  document.getElementById('applySeries').onclick = applyToSeries;
  document.getElementById('fromList').onclick = openNameList;
  document.getElementById('swapSides').onclick = openSwapSides;
  document.getElementById('shareDesign').onclick = () => openShareSheet(state);
  document.getElementById('commentsBtn').onclick = openComments;
  document.getElementById('layerPanelClose').onclick = closeLayerPanel;
  setupLayout();
  // החיצים עושים את אותה תנועה כמו ההחלקה
  const arrowMove = dir => {
    if (settings.view !== 'stack') return goCard(cardIdx + dir);
    const wide = isWide(state);
    moveCard(dir, wide ? 'y' : 'x', wide ? -dir : dir);
  };
  document.getElementById('prevCard').onclick = () => arrowMove(-1);
  document.getElementById('nextCard').onclick = () => arrowMove(1);
  document.getElementById('removeCard').onclick = () => confirmThen({
    title: 'להסיר את הכרטיס מהסדרה?', text: `כרטיס ${cardIdx + 1}, פנים וגב, יוסר מהסדרה. אפשר לחזור אחורה עם ↶.`, ok: 'להסיר את הכרטיס', danger: true,
  }, removeCard);
  document.getElementById('suggestBtn').onclick = () => suggestDesign();
  document.getElementById('shuffle').onclick = shuffle;
  document.getElementById('clearSide').onclick = clearSide;
  const startNew = () => {
    startFresh();
    toast('עיצוב חדש. הקודמים שמורים ב"העיצובים שלי"');
  };
  document.getElementById('newDesign2').onclick = startNew;
  document.getElementById('emptyTrash').onclick = () => confirmThen({
    title: 'לרוקן את הפח?', text: 'כל העיצובים שבפח יימחקו לגמרי, ולא יהיה אפשר להחזיר אותם.', ok: 'לרוקן את הפח', danger: true,
  }, () => {
    removeFromCloud(designs.filter(d => d.deleted).map(d => d.id));
    designs = designs.filter(d => !d.deleted);
    refreshGallery('trash');
    toast('הפח רוקן');
  });
  document.getElementById('imageFile').onchange = e => {
    const files = [...e.target.files];
    e.target.value = '';
    const place = uploadPlace && currentView === 'edit';
    uploadPlace = false;
    if (files.length) addImageFiles(files, place);
  };
  document.getElementById('fontFile').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    const name = file.name.replace(/\.[^.]+$/, '');
    try {
      const data = await file.arrayBuffer();
      await addFontFace(name, data);
      await saveUploadedFont(name, data).catch(() => toast('הגופן נוסף, אבל השמירה שלו בענן לא הצליחה'));
      buildFields();
      toast(`הגופן "${name}" נוסף. אפשר לבחור אותו ברשימת הגופנים`);
    } catch (err) {
      toast('לא הצלחתי לקרוא את קובץ הגופן');
    }
    e.target.value = '';
  };

  setupAccount();
  await loadMyFonts();
  buildFields();
  render();
}

init();
