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
  if (s.fields[key].label) return s.fields[key].label; // שדה שנוצר במילוי המהיר (למשל "הורים מימין")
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
  // החתימה מתחילה ריקה: הטקסט לדוגמה שלה מוצג רק כ-placeholder בשדה, ולא מודפס
  return { sides: { front: newSide([], kind.texts.map((t, i) => (FIELD_KEYS[i] === 'sign' ? '' : t))), back: newSide([], []) } };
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
// שמירות יוצאות אחת אחרי השנייה (לא במקביל), כך שמי שמחכה לשמירה יודע מתי היא באמת הסתיימה,
// ושתי שמירות של אותו עיצוב לא עוקפות זו את זו
let saveChain = Promise.resolve(), savesRunning = 0;
function flushSaves() {
  clearTimeout(persist.t);
  savesRunning++;
  const run = saveChain.then(saveDirty);
  saveChain = run.catch(() => {}).finally(() => savesRunning--);
  return saveChain;
}
// האם יש שינויים שעוד לא הגיעו לענן (כדי להזהיר לפני סגירת הדף)
const unsavedWork = () => account === 'user' && (dirty.size > 0 || savesRunning > 0 || settingsPending());
let tooLargeShown = 0;
async function saveDirty() {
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
      if (id === state.id && !dirty.has(id)) noteSaved(true);
    }
    catch (e) {
      console.warn('השמירה בענן נכשלה', e);
      dirty.add(id);
      if (id === state.id) noteSaved(false);
      // עיצוב גדול מדי: ניסיון חוזר לא יעזור. אומרים מה קרה ומה אפשר לעשות, ומנסים שוב רק אחרי השינוי הבא
      if (e && e.code === 'too-large') {
        if (Date.now() - tooLargeShown > 60000) {
          tooLargeShown = Date.now();
          toast('העיצוב גדול מדי לשמירה בענן. כדאי לשמור קובץ גיבוי, ולפצל את הסדרה לשני עיצובים או להוריד ממנה תבנית של קווים מתמונה', 9000);
        }
        return;
      }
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
  // אורח: שום דבר לא נשמר אחרי סגירת הדף, אז לא כותבים "נשמר".
  // מחובר: "שומר…" עד שהענן מאשר, ורק אז "נשמר ✓" (noteSaved)
  el.textContent = account === 'guest' ? 'אורח: לא נשמר' : account === 'user' ? 'שומר…' : 'נשמר ✓';
  if (account === 'guest') showGuestNudge();
  // בלחיצה על "שמירה" ההודעה פורחת מהכפתור, ולכן לא מציגים אותה גם בצד
  if (quiet) { clearTimeout(touch.t); el.classList.remove('on'); return; }
  // כשהתזכורת לאורח פתוחה היא כבר אומרת את זה, ולא מציגים עוד הודעה מעליה
  if (!document.getElementById('guestNudge').hidden) return;
  el.classList.add('on');
  clearTimeout(touch.t);
  // מחובר: ההודעה נשארת עד שהשמירה מסתיימת (ולכל היותר 15 שניות)
  touch.t = setTimeout(() => el.classList.remove('on'), account === 'user' ? 15000 : 1500);
}
// הענן סיים לשמור את העיצוב הפתוח. אם "שומר…" מוצג, הופך ל"נשמר ✓" ונעלם. בכישלון ההודעה נעלמת (יש הודעה אחרת)
function noteSaved(ok) {
  const el = document.getElementById('savedNote');
  if (!el.classList.contains('on')) return;
  clearTimeout(touch.t);
  if (!ok) { el.classList.remove('on'); return; }
  el.textContent = 'נשמר ✓';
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
  // כרטיס מתקפל לשלוש: הגודל שנבחר הוא חלק אחד, ועורכים את הדף הפתוח (שלושה חלקים לרוחב)
  const mm = isTri(d) ? [sz.mm[0] * 3, sz.mm[1]] : sz.mm;
  return { ...sz, mm, w: mm[0] * 10, h: mm[1] * 10 };
}
const kindOf = d => KINDS.find(k => k.id === d.kind) || KINDS[0];
const layersOf = s => s.layers.map(id => LAYERS.find(l => l.id === id)).filter(Boolean);
// התבנית הראשונה שנבחרה בצד קובעת את מיקום הטקסט ואת צבע הרקע
const leadOf = s => layersOf(s).find(l => l.text);
const bgOf = s => layersOf(s).find(l => l.bg)?.bg || P.cream;
const cornerRadius = d => (CORNERS[d.corners || 0]?.r || 0) * scaleOf(sizeOf(d).w, sizeOf(d).h);

function rawFieldStyle(d, s, key) {
  const { w: W, h } = sizeOf(d);
  // כרטיס מתקפל לשלוש: הטקסט מסודר בתוך חלק אחד של הדף (panelOf), ולא על הקיפולים
  const w = isTri(d) ? W / 3 : W, ox = isTri(d) ? panelOf(s) * w : 0;
  const lead = leadOf(s);
  // תבנית מסובבת: הטקסט עובר למרכז, כי המקום שתוכנן לו כבר לא פנוי
  const tb = lead && !rotOf(s, lead.id) ? lead.text(w, h) : defaultText(w, h);
  const base = tb[baseKeyOf(s, key)];
  const f = s.fields[key];
  // יישור ומיקום: כל שלושת הטקסטים זזים יחד, והיישור הוא לפי רוחב הכותרת
  const block = tb.title;
  // יישור של שדה אחד (f.align) גובר על היישור של כל הצד
  const align = f.align || s.align || 'center';
  const x = ox + (align === 'right' ? block.x + block.w / 2 : align === 'left' ? block.x - block.w / 2 : base.x);
  // טקסט לא יורד מתחת ל-2.4 מ"מ (כ-7 נקודות), אחרת בכרטיס קטן (כרטיס ביקור, סימנייה) הוא יוצא לא קריא בהדפסה
  const size = Math.round(Math.max(base.size, MIN_BASE_TEXT) * (f.scale || 1));
  const color = foilOn(d, s, key) ? FOIL_METALS[foilMetal(d)][1] : palColor(d, s.color || base.color);
  const font = f.font || base.font;
  const y = base.y + (s.textDy || 0) * h * TEXT_STEP + (f.dy || 0);
  // שני טורים זה לצד זה (שמות ההורים בהזמנה): כל טור בחצי מרוחב הטקסט, ממורכז בחצי שלו
  if (f.col === 'r' || f.col === 'l') {
    const cx = ox + block.x + (f.col === 'r' ? 1 : -1) * block.w * 0.26, cw = block.w * 0.48;
    // גם טור יכול לקבל יישור משלו (f.align), בתוך החצי שלו
    const ca = f.align || 'center';
    return { font, size, color, x: (ca === 'right' ? cx + cw / 2 : ca === 'left' ? cx - cw / 2 : cx) + (f.dx || 0), y, w: cw, align: ca };
  }
  // בפינה הימנית העליונה (למשל בס"ד), קטן ובצד, לא זז עם שאר הטקסט
  if (f.col === 'corner') {
    const m = Math.max(115 * scaleOf(w, h), typeof safeEdgeOf === 'function' ? safeEdgeOf(d) : 30);
    return { font, size, color, x: ox + w - m + (f.dx || 0), y: m + size * 0.9 + (f.dy || 0), w: w * 0.3, align: 'right' };
  }
  // תיבת טקסט שהמשתמש קבע לה רוחב (כמו בפאוורפוינט): f.box = { cx: המרכז, w: הרוחב }. השורות נשברות לפי הרוחב שלה
  if (f.box) {
    const cx = f.box.cx + (f.dx || 0), bw = f.box.w;
    return { font, size, color, x: align === 'right' ? cx + bw / 2 : align === 'left' ? cx - bw / 2 : cx, y, w: bw, align, box: true };
  }
  return { font, size, color, x: x + (f.dx || 0), y, w: base.w, align };
}
// מרכז ורוחב התיבה של שדה, גם כשעוד לא נקבעה לו תיבה
function fieldFrame(d, s, key) {
  const st = rawFieldStyle(d, s, key);
  const cx = st.align === 'right' ? st.x - st.w / 2 : st.align === 'left' ? st.x + st.w / 2 : st.x;
  return { cx, w: st.w };
}
// הטבעת זהב (d.foil): 'title' = הכותרות, 'text' = כל הטקסט. במסך ובהדפסה בבית הם בצבע זהב,
// ובקובץ לבית דפוס נוסף אחרי כל צד עמוד "שכבת זהב" בשחור, כמו שבתי דפוס מבקשים להטבעה
const FOIL_COLOR = '#B8923E';
// המתכת של ההטבעה (d.foilMetal): זהב (ברירת מחדל), כסף, זהב ורוד או נחושת. במסך ובהדפסה בבית: צבע אחיד שדומה למתכת
const FOIL_METALS = { gold: ['זהב', FOIL_COLOR], silver: ['כסף', '#9EA0A5'], rosegold: ['זהב ורוד', '#B97A68'], copper: ['נחושת', '#A0602A'] };
const foilMetal = d => (FOIL_METALS[d.foilMetal] ? d.foilMetal : 'gold');
const FOILS = [[null, 'בלי'], ['title', 'הכותרות'], ['text', 'כל הטקסט']];
const foilOn = (d, s, key) => !!d.foil && (d.foil === 'text' || (s.fields[key] && baseKeyOf(s, key) === 'title'));
const MIN_BASE_TEXT = 24;

// ---------- טקסט שמתאים את עצמו ----------
// טקסט שלא נכנס למקום שלו קטן מעצמו: מילה ארוכה מרוחב השורה, כותרת או שורה תחתונה שנשברות ליותר משתי שורות,
// או טקסט ארוך שהיה עולה על הכותרת או על השורה התחתונה. לא קטן מתחת ל-55% ולא מתחת לגודל שקריא בהדפסה.
const FIT_MIN = 0.55;
const fitCache = new Map();
// המקום בין הכותרת לשורה התחתונה (או קצה הכרטיס, אם הן ריקות או הוזזו לצד השני)
function bodyRoom(d, s) {
  const { h } = sizeOf(d), st = rawFieldStyle(d, s, 'body');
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
  return Math.max(h * 0.12, 2 * Math.min(st.y - top, bottom - st.y));
}
function fieldStyle(d, s, key) {
  const st = rawFieldStyle(d, s, key);
  const text = (s.fields[key].text || '').trim();
  if (!text) return st;
  const { h } = sizeOf(d);
  const base = baseKeyOf(s, key);
  // בתיבה שהמשתמש קבע, השורות נשברות רק לפי הרוחב שלה
  const maxLines = base === 'body' || st.box ? Infinity : 2;
  let maxH = Infinity;
  if (key === 'body' && !st.box) {
    // אחרי שהזיזו טקסט ביד, המקום של הטקסט המרכזי נשאר כמו שהיה (pinText), כדי שהוא לא ישנה גודל ושורות
    maxH = s.fields.body.room ? s.fields.body.room * h : bodyRoom(d, s);
  }
  // טקסט שהמשתמש לא הזיז (לא גרר, לא קבע תיבה ולא הזיז את כל הטקסט) קטן מעצמו כדי להישאר בתוך האזור הבטוח
  // (5 מ"מ מקו החיתוך). רק אם המשתמש גורר טקסט אל השוליים מופיעה אזהרה בבדיקת הדפוס.
  const f = s.fields[key];
  const placed = !!(f.dx || f.dy || f.box || s.textDy || f.col === 'corner');
  const { w: W } = sizeOf(d);
  const m = placed || typeof safeEdgeOf !== 'function' ? 0 : safeEdgeOf(d);
  const ck = [text, st.font, st.size, Math.round(st.w), maxLines, Math.round(maxH), m, Math.round(st.x), Math.round(st.y), W, h, st.align, f.fit || 1].join('|');
  let size = fitCache.get(ck);
  if (size == null) {
    size = f.fit ? Math.round(st.size * f.fit * 100) / 100 : st.size;
    const floor = Math.min(st.size, Math.max(MIN_TEXT, st.size * FIT_MIN));
    const words = text.split(/\s+/).filter(Boolean);
    for (;;) {
      measureCtx.font = cssFont(st.font, size);
      const wide = words.some(wd => measureCtx.measureText(wd).width > st.w);
      const lines = wide ? [] : layoutText(text, { ...st, size });
      if (!wide && lines.length <= maxLines && lines.length * size * LINE_HEIGHT <= maxH && insideSafe(lines, { ...st, size }, m, W, h)) break;
      if (size <= floor) { size = floor; break; }
      size = Math.max(floor, Math.round(size * 0.94));
    }
    if (fitCache.size > 800) fitCache.clear();
    fitCache.set(ck, size);
  }
  return size === st.size ? st : { ...st, size, fitted: true };
}
// לפני שמזיזים או מותחים תיבת טקסט: קובעים את הגודל שבו הטקסטים נראים עכשיו, כדי שההזזה תשנה רק מיקום.
// room = הגובה הפנוי לטקסט המרכזי (חלק מגובה הכרטיס), fit = כמה התיבה שמזיזים כבר הוקטנה כדי להיכנס.
function pinText(d, s, key) {
  const f = s.fields[key], body = s.fields.body;
  const shown = fieldStyle(d, s, key).size, raw = rawFieldStyle(d, s, key).size;
  const room = body && !body.room && !body.box && (body.text || '').trim() ? bodyRoom(d, s) : 0;
  if (shown < raw) f.fit = shown / raw;
  if (room) body.room = Math.round(room / sizeOf(d).h * 10000) / 10000;
}
// האם השורות (האותיות עצמן) בתוך האזור הבטוח. m = 0: אין בדיקה
function insideSafe(lines, st, m, W, H) {
  if (!m) return true;
  const ls = lines.filter(l => l.text);
  if (!ls.length) return true;
  measureCtx.font = cssFont(st.font, st.size);
  const lw = Math.max(...ls.map(l => measureCtx.measureText(l.text).width));
  const x1 = st.align === 'right' ? st.x - lw : st.align === 'left' ? st.x : st.x - lw / 2;
  const top = ls[0].y - st.size * 0.95, bottom = ls[ls.length - 1].y + st.size * 0.35;
  return x1 >= m && x1 + lw <= W - m && top >= m && bottom <= H - m;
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
  if (st.box) w = st.w; // תיבה שנקבעה: מסמנים את כל הרוחב שלה, כדי שיהיה מה למתוח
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

// ---------- ערבוב צבעים ----------
// סידור ("perm") הוא מחרוזת של 5 ספרות: הספרה במקום i אומרת לאיזה צבע עובר הצבע ה-i ברשימה הזו. '01234' = הצבעים המקוריים.
// s.mix['*'] = סידור לכל העיצובים בצד, s.mix[layerId או id של תבנית שלי] = סידור לעיצוב אחד (גובר על הכללי).
// בעיצובים ישנים בלי mix הסידור נגזר מה-seed, ולכן הם נראים כמו שנשמרו.
const MIX_ROLES = ['orange', 'rust', 'peach', 'brown', 'dark'];
const MIX_NONE = '01234';
function seedPerm(seed) {
  const to = [0, 1, 2, 3, 4];
  if (!seed) return MIX_NONE;
  const rnd = seededRandom(seed);
  for (let i = to.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [to[i], to[j]] = [to[j], to[i]];
  }
  return to.join('');
}
const mixOf = (s, key) => (s.mix && (s.mix[key] || s.mix['*'])) || seedPerm(s.seed);
function recolor(svg, perm) {
  if (perm === MIX_NONE) return svg;
  const map = Object.fromEntries(MIX_ROLES.map((r, i) => [P[r], P[MIX_ROLES[perm[i]]]]));
  return svg.replace(/#[0-9A-F]{6}/g, c => map[c] || c);
}

// ---------- ציור צד של כרטיס ----------
// סיבוב שכבה ב-90, 180 או 270 מעלות. ב-90 ו-270 מציירים אותה על כרטיס "הפוך" ואז מסובבים, כך שהיא ממלאת את הכרטיס.
const rotOf = (s, id) => (s.rot && s.rot[id]) || 0;
// ---------- בהירות ----------
// בהירות של עיצוב (s.bri[layerId]), תמונה (im.bri) או אובייקט (it.bri): מ-0.6- (כהה יותר) עד 0.6 (בהיר יותר, לכיוון לבן).
// מסנן SVG קטן סביב הציור. בשכבות ההטבעה לבית הדפוס הוא מוסר (שם צריך שחור או לבן בלבד).
const BRI_MAX = 0.6;
const briOf = v => Math.max(-BRI_MAX, Math.min(BRI_MAX, Number(v) || 0));
function briWrap(v, inner) {
  const p = Math.round(briOf(v) * 100);
  if (!p || !inner) return inner;
  const id = 'bri' + (p < 0 ? 'm' + -p : p), k = Math.abs(p) / 100;
  const fn = `type="linear" slope="${1 - k}" intercept="${p > 0 ? k : 0}"`;
  return `<filter id="${id}" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB"><feComponentTransfer>` +
    `<feFuncR ${fn}/><feFuncG ${fn}/><feFuncB ${fn}/></feComponentTransfer></filter><g filter="url(#${id})">${inner}</g>`;
}
// מעבר בהירות (יכולת מתקדמת): הבהירות משתנה לאורך העיצוב. נשמר ב-s.fade[layerId] או im.fade:
// { d: כיוון, to: הבהירות בסוף (ההתחלה היא bri), sp: מהירות המעבר 0..1, mid: איפה הוא מתחלף 0..1 }
// [כיוון, שם, חץ, dx, dy, שם ההתחלה, שם הסוף]
const FADE_DIRS = [
  ['down', 'מלמעלה למטה', '↓', 0, 1, 'למעלה', 'למטה'],
  ['up', 'מלמטה למעלה', '↑', 0, -1, 'למטה', 'למעלה'],
  ['left', 'מימין לשמאל', '←', -1, 0, 'בימין', 'בשמאל'],
  ['right', 'משמאל לימין', '→', 1, 0, 'בשמאל', 'בימין'],
  ['dl', 'באלכסון, מהפינה הימנית למעלה', '↙', -1, 1, 'למעלה בימין', 'למטה בשמאל'],
  ['dr', 'באלכסון, מהפינה השמאלית למעלה', '↘', 1, 1, 'למעלה בשמאל', 'למטה בימין'],
  ['out', 'מהמרכז אל הצדדים', '◎', 0, 0, 'במרכז', 'בצדדים'],
];
const fadeDir = f => (f && FADE_DIRS.find(x => x[0] === f.d)) || null;
const unit = (v, def) => (v == null || !isFinite(v) ? def : Math.max(0, Math.min(1, Number(v))));
// הנקודות של המעבר: [מקום לאורך הכיוון, בהירות]. כשעוברים מכהה לבהיר נוספת נקודה באמצע, במקום שבו הבהירות רגילה
function fadePoints(from, f) {
  const half = (1 - unit(f.sp, 0) * 0.96) / 2, mid = unit(f.mid, 0.5), to = briOf(f.to);
  let a = mid - half;
  const b = mid + half;
  if (fadeDir(f)[0] === 'out' && a < 0) { from += (to - from) * (-a / (b - a)); a = 0; }
  const pts = [[a, from], [b, to]];
  if (from * to < 0) pts.splice(1, 0, [a + (b - a) * (from / (from - to)), 0]);
  return pts;
}
// הבהירות של חלק בעיצוב. box = השטח שלאורכו המעבר נמדד. בלי מעבר: מסנן פשוט.
// עם מעבר: שכבה של לבן או שחור בשקיפות משתנה, רק איפה שיש ציור. החישוב זהה לזה של המסנן.
function lookWrap(v, f, box, inner) {
  const dir = fadeDir(f);
  if (!dir || !inner) return briWrap(v, inner);
  const id = 'c' + ++clipCounter, pts = fadePoints(briOf(v), f), a = pts[0][0], b = pts[pts.length - 1][0];
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2, [, , , dx, dy] = dir;
  const at = t => [n(cx + dx * box.w * (t - 0.5)), n(cy + dy * box.h * (t - 0.5))];
  const stop = (t, k, c) => `<stop offset="${t.toFixed(4)}" stop-color="${c}" stop-opacity="${Math.abs(k).toFixed(3)}"/>`;
  const tone = k => (k < 0 ? '#000000' : '#FFFFFF');
  const radial = dir[0] === 'out';
  const off = t => (radial ? t / b : (t - a) / (b - a));
  const stops = pts.map(([t, k], i) => (k ? stop(off(t), k, tone(k))
    : i === 0 ? stop(off(t), 0, tone(pts[1][1]))
    : i === pts.length - 1 ? stop(off(t), 0, tone(pts[i - 1][1]))
    : stop(off(t), 0, tone(pts[i - 1][1])) + stop(off(t), 0, tone(pts[i + 1][1])))).join('');
  const [x1, y1] = at(a), [x2, y2] = at(b);
  const grad = radial
    ? `<radialGradient id="${id}g" gradientUnits="userSpaceOnUse" cx="${n(cx)}" cy="${n(cy)}" r="${n(Math.max(1, Math.hypot(box.w, box.h) / 2 * b))}">${stops}</radialGradient>`
    : `<linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops}</linearGradient>`;
  const m = Math.max(box.w, box.h) / 2;
  const area = `x="${n(box.x - m)}" y="${n(box.y - m)}" width="${n(box.w + 2 * m)}" height="${n(box.h + 2 * m)}"`;
  return `<defs>${grad}<filter id="${id}w" filterUnits="userSpaceOnUse" ${area} color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0"/></filter>` +
    `<mask id="${id}m" maskUnits="userSpaceOnUse" ${area}><g filter="url(#${id}w)"><use href="#${id}s"/></g></mask></defs>` +
    `<g id="${id}s">${inner}</g><rect class="fade-veil" ${area} fill="url(#${id}g)" mask="url(#${id}m)" pointer-events="none"/>`;
}
const BRI_LABEL = v => { const p = Math.round(briOf(v) * 100); return !p ? 'רגיל' : p > 0 ? `בהיר ב-${p}%` : `כהה ב-${-p}%`; };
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
function sideSvg(d, s, { withText = true, rounded = true, focus = null, bleed = 0, guide = false, plain = false, sel = -1, tagShapes = false, selShape = null, foldSide = null, handles = false, mark = true } = {}) {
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
  // plain = בלי בהירות (שכבות ההטבעה לבית הדפוס, שם צריך שחור או לבן בלבד)
  const full = { x: 0, y: 0, w: W, h: H };
  const look = (key, inner) => (plain ? inner : lookWrap(s.bri && s.bri[key], s.fade && s.fade[key], full, inner));
  let art = '';
  for (const layer of layersOf(s)) {
    // העיצוב מצויר תמיד בגודל הכרטיס, בדיוק כמו במסך. עם שוליים לחיתוך הרקע ממשיך אל השוליים,
    // וצורות שיוצאות מהכרטיס ממשיכות לתוכם מעצמן. (פעם העיצוב צויר מחדש בגודל גדול יותר, וזה הזיז אותו ביחס לטקסט.)
    art += look(layer.id, applyShapeEdits(recolor(rotated(layer, W, H, s), mixOf(s, layer.id)), layer.id,
      s.edits && s.edits[layer.id], tagShapes, selShape && selShape.lid === layer.id ? selShape.i : -1));
  }
  // צורות, קווים מתמונה ואובייקטים גזורים מהתבניות שלי (studio.js). מצוירים מעל התבניות, בצבעי הפלטה.
  if (s.items && typeof itemsSvg === 'function') for (const [id, list] of Object.entries(s.items))
    art += look(id, recolor(itemsSvg(W, H, list, tagShapes), mixOf(s, id)));
  svg += look('*', art);
  const pics = look('*', imagesSvg(s, plain));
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
  svg = fxApply(applyPalette(d, svg));
  // התמונות נכנסות אחרי החלפת הצבעים, כדי שהפלטה לא תיגע בהן. הן מתחת לטקסט.
  if (pics) {
    const at = svg.indexOf('<text');
    const end = at >= 0 ? at : svg.indexOf('<!--pics-->');
    svg = svg.slice(0, end) + pics + svg.slice(end);
  }
  svg += qrSvg(d, s);
  if (mark) svg += watermarkSvg(d, s, W, H); // סימן האתר (plan.js)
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
  // קווי קיפול והאזור שהטקסט לא אמור להיכנס אליו (רק במסך, לא בהדפסה)
  if (foldSide && d.fold) svg += foldGuideSvg(d, foldSide);
  // סימון הטקסט שעורכים עכשיו (רק במסך, לא בהדפסה)
  if (focus && withText) {
    const b = fieldBox(d, s, focus);
    const k = scaleOf(W, H);
    svg += `<rect class="focus-box" ${ft ? `transform="${ft}" ` : ''}x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${n(b.h)}" rx="${n(14 * k)}" fill="rgba(232,116,28,0.08)" ` +
      `stroke="#E8741C" stroke-width="${n(5 * k)}" stroke-dasharray="${n(18 * k)} ${n(12 * k)}"/>`;
    // ידיות בצדי התיבה: גוררים כדי לקבוע את הרוחב, והשורות נשברות לפיו
    if (handles) for (const hx of [b.x, b.x + b.w]) {
      svg += `<rect class="focus-box rs-handle" ${ft ? `transform="${ft}" ` : ''}x="${n(hx - 12 * k)}" y="${n(b.y + b.h / 2 - 36 * k)}" width="${n(24 * k)}" height="${n(72 * k)}" rx="${n(12 * k)}" ` +
        `fill="#fff" stroke="#E8741C" stroke-width="${n(5 * k)}"/>`;
    }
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
  // במחשב אין תקרה בפיקסלים: הכרטיס גדל עד הגובה והרוחב הפנויים (וגודל הכרטיס בהגדרות קובע כמה מהם)
  const desk = matchMedia('(min-width: 901px)').matches;
  const cap = desk
    ? (ratio > 1.05 ? '96%' : ratio > 0.9 ? '94%' : ratio > 0.5 ? '92%' : '80%')
    : ratio > 1.05 ? '92%, 640px' : ratio > 0.9 ? '88%, 540px' : ratio > 0.5 ? '86%, 500px' : '80%, 270px';
  el.style.width = `min(${cap}, calc(var(--maxh) * ${ratio.toFixed(4)}))`;
  el.style.setProperty('--r', `${(r / sz.w) * 100}% / ${(r / sz.h) * 100}%`);
  el.classList.toggle('wide', isWide(d));
  el.classList.toggle('many', d.cards.length > 1 && settings.peek);
}
