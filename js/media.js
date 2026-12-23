// תמונות שמעלים, תמונות על הכרטיס, גרירה, והתבניות שלי.
// חלק מקוד האתר (לפני כן app.js אחד). כל הקבצים חולקים את אותם משתנים גלובליים, ונטענים לפי הסדר ב-index.html.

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
  let fresh = [];
  for (const f of files) {
    try { fresh.push(await prepareImage(f)); }
    catch (e) {
      console.warn('לא הצלחתי לקרוא תמונה', e);
      toast('לא הצלחתי לפתוח את הקובץ הזה כתמונה');
    }
  }
  if (!fresh.length) return;
  fresh = await offerBgRemoval(fresh); // אפשר להסיר רקע כבר בהעלאה (js/bgremove.js)
  for (const im of fresh) {
    images.unshift(im);
    if (account === 'user') await Cloud.saveImage(im).catch(e => { console.warn(e); toast('התמונה נוספה, אבל השמירה שלה בחשבון לא הצליחה', 4000); });
  }
  const added = fresh.length, last = fresh[fresh.length - 1];
  buildImageRow();
  if (currentView === 'settings') buildSettingsPage();
  if (placeOnCard && last) placeImage(last.id);
  else toast(added > 1 ? `נוספו ${added} תמונות` : 'התמונה נוספה. אפשר לשים אותה על הכרטיס בשלב "עיצוב"');
}

function removeImage(id) {
  const im = images.find(i => i.id === id);
  if (!im) return;
  const used = designs.filter(d => d.cards.some(c => Object.values(c.sides).some(s => (s.images || []).some(x => x.id === id)))).length;
  const inTpl = myTemplates.filter(t => (t.items || []).some(it => it.type === 'cut' && it.img === id));
  const parts = [];
  if (used) parts.push(`התמונה נמצאת על כרטיסים ב-${used} עיצובים, ותיעלם מהם.`);
  if (inTpl.length) parts.push(`היא חלק מ${inTpl.length > 1 ? `-${inTpl.length} תבניות` : `התבנית "${inTpl[0].name}"`}, ותיעלם גם משם.`);
  confirmThen({
    title: 'למחוק את התמונה?',
    text: parts.length ? parts.join(' ') : 'התמונה תימחק מהרשימה שלכם.',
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
      <button class="chip" data-a="bg">הסרת רקע</button>
      <button class="chip" data-a="tpl">הפיכה לתבנית</button>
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
  if (a === 'bg') return void removeImageBg(im.id, { onCard: true });
  if (a === 'tpl') return imageToTemplate(im.id);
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
function imagesSvg(s, plain = false) {
  let out = '';
  (s.images || []).forEach((im, i) => {
    const src = imageUrl(im.id);
    if (!src) return;
    const h = im.w / im.ar;
    out += lookWrap(plain ? 0 : im.bri, plain ? null : im.fade, imageBox(im), `<image data-im="${i}" href="${src}" x="${n(im.x - im.w / 2)}" y="${n(im.y - h / 2)}" width="${n(im.w)}" height="${n(h)}" preserveAspectRatio="none"` +
      (im.rot ? ` transform="rotate(${im.rot} ${n(im.x)} ${n(im.y)})"` : '') + '/>');
  });
  return out;
}

// ---------- גרירה על הכרטיס ----------
// מה נמצא מתחת לאצבע: טקסט (מעל) או תמונה
// הציור של הכרטיס שעורכים עכשיו, בכל פריסה (ערימה, שורה או השוואה)
const currentSvg = () => document.querySelector(settings.view === 'row' ? '.row-card.current svg'
  : settings.view === 'grid' ? '.grid-card.current svg' : '#card svg');
function cardPoint(e) {
  const el = currentSvg();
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
// איזה טקסט נמצא בנקודה. כשתיבות עולות זו על זו: קודם התיבה שכבר נבחרה, ואחריה זו שהנקודה הכי קרובה לאמצע שלה
function textAt(s, p) {
  let best = null, bestD = Infinity;
  for (const key of fieldKeys(s)) {
    if (!s.fields[key].text.trim()) continue;
    const b = fieldBox(state, s, key);
    if (p.x < b.x || p.x > b.x + b.w || p.y < b.y || p.y > b.y + b.h) continue;
    if (key === focusField) return key;
    const d = Math.abs(p.y - b.y - b.h / 2) / b.h;
    if (d < bestD) { bestD = d; best = key; }
  }
  return best;
}
function hitItem(e) {
  if (!editMode) return null;
  const p = cardPoint(e);
  if (!p) return null;
  const s = side();
  const key = textAt(s, p);
  if (key) return { type: 'text', key, p };
  const list = s.images || [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (!imageUrl(list[i].id)) continue;
    const b = imageBox(list[i]);
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return { type: 'img', i, p };
  }
  return null;
}
// ידיות הרוחב של תיבת הטקסט הנבחרת (במצב עריכה), כמו בפאוורפוינט
function hitHandle(e) {
  if (!editMode || !focusField) return null;
  const s = side();
  if (!s.fields[focusField]) return null;
  const p = cardPoint(e);
  if (!p) return null;
  const b = fieldBox(state, s, focusField), tol = 18 * p.k;
  if (p.y < b.y - tol || p.y > b.y + b.h + tol) return null;
  const edge = Math.abs(p.x - b.x) < tol ? 'l' : Math.abs(p.x - b.x - b.w) < tol ? 'r' : null;
  if (!edge) return null;
  return { type: 'resize', key: focusField, edge, p, frame: fieldFrame(state, s, focusField) };
}
let resizeQueued = false;
function resizeMove(item, p) {
  const s = side(), f = s.fields[item.key];
  // תיבה חדשה: הטקסט נשאר בגודל שבו הוא נראה עכשיו (גם אם הוא הוקטן אוטומטית כדי להיכנס), ולא קופץ לגודל המלא
  if (!f.box) {
    const shown = fieldStyle(state, s, item.key).size, raw = rawFieldStyle(state, s, item.key).size;
    pinText(state, s, item.key);
    delete f.fit; // בתיבה עם רוחב קבוע הגודל נשמר ב-scale
    if (shown < raw) f.scale = Math.round((f.scale || 1) * shown / raw * 100) / 100;
  }
  const { cx, w } = item.frame;
  let L = cx - w / 2, R = cx + w / 2;
  const d = p.x - item.p.x;
  if (item.edge === 'l') L += d; else R += d;
  const min = Math.max(120, fieldStyle(state, s, item.key).size * 2);
  if (R - L < min) { if (item.edge === 'l') L = R - min; else R = L + min; }
  f.box = { cx: Math.round((L + R) / 2 - (f.dx || 0)), w: Math.round(R - L) };
  if (resizeQueued) return;
  resizeQueued = true;
  requestAnimationFrame(() => { resizeQueued = false; renderStack(); });
}

// הציור במסך שונה מהשמור: בציור הבא מציירים מחדש
function staleDrawing(svg) {
  document.getElementById('card')._svgKey = null;
  const it = svg && svg.closest('.row-card, .grid-item');
  if (it) it.dataset.key = '';
}
// בזמן הגרירה מזיזים רק את האלמנט במסך, ובסוף שומרים
function dragPreview(item, dx, dy) {
  const svg = currentSvg();
  if (!svg) return;
  staleDrawing(svg);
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
    pinText(state, s, item.key);
    f.dx = (f.dx || 0) + dx;
    f.dy = (f.dy || 0) + dy;
    // טקסט שנגרר אל קיפול זז קצת הצידה, כדי שלא יישבר על הקיפול
    if (nudgeOffFold(state, sideKey, s, item.key)) toast('הטקסט הוזז קצת, כדי שלא יהיה על הקיפול', 3000);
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
  return { ...base, layers: t.base ? [t.base] : [], rot: t.base ? { [t.base]: t.rot || 0 } : {}, edits, items, images: [], seed: 0, fit: 1,
    mix: undefined, bri: undefined, fade: undefined }; // התבנית כפי שהיא, בלי מה ששינו בכרטיס
}
// תצוגה של תבנית לבד, בגודל ובצבעים של העיצוב הנוכחי
function tplPreviewSvg(t, d = state) {
  return cardSvg(d, tplSide(t), { withText: false, rounded: true, mark: false });
}
// תבנית שאין בה מה לצייר (ריקה, או שהתמונה שלה נמחקה): הסבר קצר במקום כרטיס ריק
const tplMissingImgs = t => (t.items || []).filter(it => it.type === 'cut' && !imageUrl(it.img));
function tplBlankNote(t) {
  if (t.base || (t.items || []).some(it => it.type !== 'cut' || imageUrl(it.img))) return '';
  return `<span class="tpl-blank">${tplMissingImgs(t).length ? 'התמונה של התבנית נמחקה' : 'התבנית ריקה. "עריכה" כדי להוסיף בה ציור'}</span>`;
}
const tplHasContent = d => !!(d.base || (d.items && d.items.length));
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
