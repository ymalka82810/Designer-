// הלוגיקה של האתר: אזורים (עיצוב, העיצובים שלי, פח), עריכה, שמירה, הגרלה, הדפסה והורדה.

const FIELD_KEYS = ['title', 'body', 'sign'];
const FIELD_ROWS = { title: 1, body: 3, sign: 1 };
const TEXT_COLORS = [null, PALETTE.dark, PALETTE.brown, PALETTE.rust, PALETTE.orange, '#FFFFFF'];
const LINE_HEIGHT = 1.35;
const DESIGNS_KEY = 'card-studio-designs';
const CURRENT_KEY = 'card-studio-current';
const OLD_KEY = 'card-studio-v1';
const TRASH_DAYS = 30; // אחרי כמה ימים עיצוב בפח נמחק לגמרי

// ---------- עיצובים ושמירה ----------
// עיצוב = { id, created, updated, deleted, saved, kind, size, tpl, seed, color, fields }
const newId = () => 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function newDesign(kindId = 'greeting') {
  const kind = KINDS.find(k => k.id === kindId) || KINDS[0];
  const fields = {};
  FIELD_KEYS.forEach((key, i) => (fields[key] = { text: kind.texts[i], font: null, scale: 1 }));
  return {
    id: newId(), created: Date.now(), updated: Date.now(), deleted: null, saved: false,
    kind: kind.id, size: kind.size, tpl: 'ripples', seed: 0, color: null, fields,
  };
}

function loadDesigns() {
  try {
    const list = JSON.parse(localStorage.getItem(DESIGNS_KEY));
    if (Array.isArray(list)) return list;
  } catch (e) {}
  // העברה מהגרסה הקודמת של האתר (עיצוב אחד שמור)
  try {
    const old = JSON.parse(localStorage.getItem(OLD_KEY));
    if (old && old.fields) return [Object.assign(newDesign(), old, { kind: 'greeting', saved: true, size: old.size || 'a6' })];
  } catch (e) {}
  return [];
}

let designs = loadDesigns()
  // מנקים מהפח עיצובים ישנים
  .filter(d => !d.deleted || Date.now() - d.deleted < TRASH_DAYS * 864e5);

let state = designs.find(d => d.id === localStorage.getItem(CURRENT_KEY) && !d.deleted) || newDesign();
const uploadedFonts = [];

function persist() {
  try {
    localStorage.setItem(DESIGNS_KEY, JSON.stringify(designs));
    localStorage.setItem(CURRENT_KEY, state.id);
  } catch (e) { toast('אין מספיק מקום לשמירה בדפדפן'); }
}

// נקרא אחרי כל שינוי בעיצוב הפתוח: שומר אותו אוטומטית
function touch() {
  state.updated = Date.now();
  if (!state.saved) { state.saved = true; designs.unshift(state); }
  persist();
  updateCounts();
  const el = document.getElementById('savedNote');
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

// גופנים שנטענו מהמחשב נשמרים בדפדפן (IndexedDB) כדי שיישארו גם אחרי רענון
function fontDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('card-studio-fonts', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('fonts', { keyPath: 'name' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function saveUploadedFont(name, data) {
  const db = await fontDb();
  db.transaction('fonts', 'readwrite').objectStore('fonts').put({ name, data });
}
async function restoreUploadedFonts() {
  try {
    const db = await fontDb();
    const all = await new Promise((resolve, reject) => {
      const req = db.transaction('fonts').objectStore('fonts').getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    for (const { name, data } of all) await addFontFace(name, data);
  } catch (e) { console.warn('לא הצלחתי לשחזר גופנים', e); }
}
async function addFontFace(name, data) {
  const face = new FontFace(name, data);
  document.fonts.add(await face.load());
  if (!uploadedFonts.includes(name)) uploadedFonts.push(name);
}

// ---------- חישוב מיקום הטקסט ----------
const measureCtx = document.createElement('canvas').getContext('2d');

function sizeOf(d) {
  const sz = SIZES.find(s => s.id === d.size) || SIZES[0];
  return { ...sz, w: sz.mm[0] * 10, h: sz.mm[1] * 10 };
}
const tplOf = d => TEMPLATES.find(t => t.id === d.tpl) || TEMPLATES[0];
const kindOf = d => KINDS.find(k => k.id === d.kind) || KINDS[0];

function fieldStyle(d, tpl, key) {
  const { w, h } = sizeOf(d);
  const base = tpl.text(w, h)[key];
  const f = d.fields[key];
  return {
    font: f.font || base.font,
    size: Math.round(base.size * (f.scale || 1)),
    color: d.color || base.color,
    x: base.x, y: base.y, w: base.w,
  };
}

const cssFont = (name, size) => `${size}px "${name}"`;

// מפרק טקסט לשורות לפי רוחב, ומחזיר שורות עם גובה (קו בסיס) לכל אחת
function layoutText(text, st) {
  measureCtx.font = cssFont(st.font, st.size);
  const lines = [];
  for (const para of (text || '').split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { lines.push(''); continue; }
    let cur = words[0];
    for (const w of words.slice(1)) {
      const test = cur + ' ' + w;
      if (measureCtx.measureText(test).width > st.w) { lines.push(cur); cur = w; }
      else cur = test;
    }
    lines.push(cur);
  }
  const lh = st.size * LINE_HEIGHT;
  const top = st.y - (lines.length * lh) / 2;
  return lines.map((t, i) => ({ text: t, y: top + lh * i + lh / 2 + st.size * 0.35 }));
}

function escapeXml(s) {
  return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// ---------- הגרלת צבעים ----------
// כל "seed" מחליף בין צבעי הצורות, בתוך אותה פלטה חום-כתום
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

// ---------- ציור הכרטיס ----------
function cardSvg(d, tpl = tplOf(d), withText = true) {
  const { w: W, h: H } = sizeOf(d);
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`;
  svg += `<rect width="${W}" height="${H}" fill="${tpl.bg}"/>`;
  svg += recolor(tpl.shapes(W, H), d.seed);
  if (withText) {
    for (const key of FIELD_KEYS) {
      const st = fieldStyle(d, tpl, key);
      for (const ln of layoutText(d.fields[key].text, st)) {
        if (!ln.text) continue;
        svg += `<text x="${st.x}" y="${ln.y}" text-anchor="middle" direction="rtl" ` +
          `font-family="'${escapeXml(st.font)}'" font-size="${st.size}" fill="${st.color}">${escapeXml(ln.text)}</text>`;
      }
    }
  }
  return svg + '</svg>';
}

async function fontsReady(list = [state]) {
  const names = new Set();
  for (const d of list) for (const tpl of TEMPLATES) for (const key of FIELD_KEYS) names.add(fieldStyle(d, tpl, key).font);
  await Promise.all([...names].map(n => document.fonts.load(cssFont(n, 40), 'אבג abc').catch(() => {})));
}

let renderToken = 0;
async function render() {
  const token = ++renderToken;
  await fontsReady();
  if (token !== renderToken) return;
  const sz = sizeOf(state);
  const card = document.getElementById('card');
  const ratio = sz.w / sz.h;
  card.style.aspectRatio = `${sz.w} / ${sz.h}`;
  card.style.width = ratio > 1.05 ? 'min(100%, 680px)' : ratio > 0.9 ? 'min(100%, 560px)' : ratio > 0.5 ? 'min(100%, 520px)' : 'min(100%, 280px)';
  card.innerHTML = cardSvg(state);
  document.getElementById('sizeSelect').value = sz.id;
  document.getElementById('kindSelect').value = state.kind;
  for (const tpl of TEMPLATES) {
    const btn = document.querySelector(`.tpl[data-id="${tpl.id}"]`);
    if (!btn) continue;
    btn.querySelector('.thumb').innerHTML = cardSvg(state, tpl);
    btn.classList.toggle('active', tpl.id === state.tpl);
  }
}

// כל שינוי בעיצוב עובר כאן: מצייר ושומר
function changed() {
  render();
  touch();
}

// ---------- אזורים (לשוניות) ----------
function showView(name) {
  for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== 'view-' + name;
  for (const t of document.querySelectorAll('.tab')) t.classList.toggle('active', t.dataset.view === name);
  if (name === 'mine' || name === 'trash') renderGallery(name);
  if (name === 'edit') render();
  updateCounts();
  window.scrollTo(0, 0);
}

function updateCounts() {
  document.getElementById('countMine').textContent = designs.filter(d => !d.deleted).length;
  document.getElementById('countTrash').textContent = designs.filter(d => d.deleted).length;
}

function designName(d) {
  const first = (d.fields.title.text || d.fields.body.text || '').split('\n')[0].trim();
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
    item.innerHTML = `
      <div class="gthumb">${cardSvg(d)}</div>
      <div class="gname">${escapeXml(designName(d))}</div>
      <div class="gmeta">${escapeXml(kindOf(d).name)} · ${escapeXml(sizeOf(d).name)}</div>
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
    if (mine) {
      item.querySelector('.gthumb').onclick = () => openDesign(d.id);
      add('פתיחה', '', () => openDesign(d.id));
      add('שכפול', 'btn-light', () => duplicateDesign(d.id));
      add('לפח', 'btn-danger', () => trashDesign(d.id));
    } else {
      add('שחזור', '', () => restoreDesign(d.id));
      add('מחיקה לצמיתות', 'btn-danger', b => confirmClick(b, () => deleteForever(d.id)));
    }
    box.appendChild(item);
  }
}

function refreshGallery(which) {
  persist();
  renderGallery(which);
  updateCounts();
}

function openDesign(id) {
  state = designs.find(x => x.id === id) || state;
  persist();
  buildEditor();
  showView('edit');
}

function duplicateDesign(id) {
  const copy = structuredClone(designs.find(x => x.id === id));
  Object.assign(copy, { id: newId(), created: Date.now(), updated: Date.now(), deleted: null, saved: true });
  designs.unshift(copy);
  refreshGallery('mine');
  toast('נוצר עותק');
}

function trashDesign(id) {
  designs.find(x => x.id === id).deleted = Date.now();
  if (state.id === id) state = newDesign();
  refreshGallery('mine');
  toast('העיצוב הועבר לפח. אפשר לשחזר אותו משם');
}

function restoreDesign(id) {
  designs.find(x => x.id === id).deleted = null;
  refreshGallery('trash');
  toast('העיצוב חזר ל"העיצובים שלי"');
}

function deleteForever(id) {
  designs = designs.filter(x => x.id !== id);
  refreshGallery('trash');
  toast('נמחק לצמיתות');
}

// פעולה שאי אפשר לבטל: לוחצים פעמיים כדי לא למחוק בטעות
function confirmClick(btn, fn) {
  if (btn.dataset.armed) return fn();
  btn.dataset.armed = '1';
  const old = btn.textContent;
  btn.textContent = 'בטוח? ללחוץ שוב';
  setTimeout(() => { delete btn.dataset.armed; btn.textContent = old; }, 3000);
}

// ---------- בניית העורך ----------
function buildSelects() {
  const sizeSel = document.getElementById('sizeSelect');
  sizeSel.innerHTML = SIZES.map(s =>
    `<option value="${s.id}">${s.name} (${s.mm[0] / 10}×${s.mm[1] / 10} ס"מ)${s.note ? ' · ' + s.note : ''}</option>`).join('');
  sizeSel.onchange = () => { state.size = sizeSel.value; changed(); };

  const kindSel = document.getElementById('kindSelect');
  kindSel.innerHTML = KINDS.map(k => `<option value="${k.id}">${k.name}</option>`).join('');
  kindSel.onchange = () => {
    const oldKind = kindOf(state);
    const kind = KINDS.find(k => k.id === kindSel.value);
    // טקסט שלא שונה מהדוגמה מתחלף בדוגמה של הסוג החדש
    FIELD_KEYS.forEach((key, i) => {
      if (state.fields[key].text === oldKind.texts[i]) state.fields[key].text = kind.texts[i];
    });
    state.kind = kind.id;
    state.size = kind.size;
    buildFields();
    changed();
  };
}

function buildTemplates() {
  const box = document.getElementById('templates');
  box.innerHTML = '';
  for (const tpl of TEMPLATES) {
    const b = document.createElement('button');
    b.className = 'tpl';
    b.dataset.id = tpl.id;
    b.innerHTML = `<div class="thumb"></div><span>${tpl.name}</span>`;
    b.onclick = () => { state.tpl = tpl.id; changed(); };
    box.appendChild(b);
  }
}

function buildFields() {
  const box = document.getElementById('fields');
  box.innerHTML = '';
  const kind = kindOf(state);
  FIELD_KEYS.forEach((key, i) => {
    const f = state.fields[key];
    const label = kind.labels[i];
    const wrap = document.createElement('div');
    wrap.className = 'field';
    wrap.innerHTML = `
      <label class="title" for="f-${key}">${label}</label>
      <textarea id="f-${key}" rows="${FIELD_ROWS[key]}"></textarea>
      <div class="opts">
        <select aria-label="גופן ל${label}"></select>
        <button class="size-btn" data-d="-1" title="להקטין">א-</button>
        <button class="size-btn" data-d="1" title="להגדיל">א+</button>
      </div>`;
    const ta = wrap.querySelector('textarea');
    ta.value = f.text;
    ta.oninput = () => { f.text = ta.value; changed(); };

    const sel = wrap.querySelector('select');
    sel.innerHTML = `<option value="">גופן של התבנית</option>` +
      allFonts().map(o => `<option value="${escapeXml(o.name)}">${escapeXml(o.label)}</option>`).join('');
    sel.value = f.font || '';
    sel.onchange = () => { f.font = sel.value || null; changed(); };

    wrap.querySelectorAll('.size-btn').forEach(btn => {
      btn.onclick = () => {
        const d = Number(btn.dataset.d);
        f.scale = Math.min(2.5, Math.max(0.4, Math.round(((f.scale || 1) + d * 0.1) * 10) / 10));
        changed();
      };
    });
    box.appendChild(wrap);
  });
}

function buildColors() {
  const box = document.getElementById('colors');
  box.innerHTML = '';
  for (const c of TEXT_COLORS) {
    const s = document.createElement('button');
    s.className = 'swatch' + (state.color === c ? ' active' : '');
    s.title = c ? c : 'הצבעים של התבנית';
    s.style.background = c || `conic-gradient(${PALETTE.dark} 0 33%, ${PALETTE.brown} 0 66%, ${PALETTE.rust} 0)`;
    s.onclick = () => { state.color = c; buildColors(); changed(); };
    box.appendChild(s);
  }
}

function buildEditor() {
  buildFields();
  buildColors();
  render();
}

// ---------- הפתעה: הגרלת עיצוב ----------
// מגריל תבנית, סידור צבעים וצירוף גופנים. הטקסט, הסוג והגודל נשארים.
function surprise() {
  const others = TEMPLATES.filter(t => t.id !== state.tpl);
  state.tpl = others[Math.floor(Math.random() * others.length)].id;
  state.seed = Math.random() < 0.25 ? 0 : 1 + Math.floor(Math.random() * 1e6);
  const combos = FONT_COMBOS.slice();
  // אם יש גופנים שלכם, הם נכנסים להגרלה של הכותרת
  for (const name of [...MY_FONTS.map(f => f.name), ...uploadedFonts]) combos.push([name, 'Heebo', name]);
  const combo = combos[Math.floor(Math.random() * combos.length)];
  FIELD_KEYS.forEach((key, i) => (state.fields[key].font = combo[i]));
  state.color = null;
  buildFields();
  buildColors();
  changed();
}

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), 2500);
}

// ---------- יצוא לתמונה ----------
// הצורות מצוירות מתוך ה-SVG, והטקסט נכתב ישירות על הקנבס כדי שהגופנים (גם אלה שנטענו) ייצאו נכון.
async function cardPng(scale = 3) {
  await fontsReady();
  const d = state;
  const tpl = tplOf(d);
  const { w: W, h: H } = sizeOf(d);
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(cardSvg(d, tpl, false));
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.direction = 'rtl';
  for (const key of FIELD_KEYS) {
    const st = fieldStyle(d, tpl, key);
    ctx.font = cssFont(st.font, st.size);
    ctx.fillStyle = st.color;
    for (const ln of layoutText(d.fields[key].text, st)) {
      if (ln.text) ctx.fillText(ln.text, st.x, ln.y);
    }
  }
  return new Promise(resolve => canvas.toBlob(blob => resolve(URL.createObjectURL(blob)), 'image/png'));
}

async function downloadPng() {
  const url = await cardPng(3);
  const a = document.createElement('a');
  a.href = url;
  a.download = `card-${state.size}-${Date.now() % 100000}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast('התמונה ירדה למחשב');
}

async function printCard() {
  const { mm } = sizeOf(state);
  const img = document.getElementById('printImg');
  img.src = await cardPng(3);
  await img.decode();
  img.style.width = mm[0] + 'mm';
  img.style.height = mm[1] + 'mm';
  document.getElementById('pageSize').textContent = `@page { size: ${mm[0]}mm ${mm[1]}mm; margin: 0; }`;
  window.print();
}

// ---------- הפעלה ----------
async function init() {
  for (const d of designs) if (!SIZES.some(s => s.id === d.size)) d.size = 'a6';
  buildSelects();
  buildTemplates();
  buildEditor();
  updateCounts();

  for (const t of document.querySelectorAll('.tab')) t.onclick = () => showView(t.dataset.view);
  document.getElementById('download').onclick = downloadPng;
  document.getElementById('print').onclick = printCard;
  document.getElementById('surprise').onclick = surprise;
  const startNew = () => {
    state = newDesign();
    persist();
    buildEditor();
    showView('edit');
    toast('עיצוב חדש. הקודמים שמורים ב"העיצובים שלי"');
  };
  document.getElementById('newDesign').onclick = startNew;
  document.getElementById('newDesign2').onclick = startNew;
  document.getElementById('emptyTrash').onclick = e => confirmClick(e.currentTarget, () => {
    designs = designs.filter(d => !d.deleted);
    refreshGallery('trash');
    toast('הפח רוקן');
  });
  document.getElementById('fontFile').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    const name = file.name.replace(/\.[^.]+$/, '');
    try {
      const data = await file.arrayBuffer();
      await addFontFace(name, data);
      await saveUploadedFont(name, data).catch(() => {});
      buildFields();
      toast(`הגופן "${name}" נוסף. אפשר לבחור אותו ברשימת הגופנים`);
    } catch (err) {
      toast('לא הצלחתי לקרוא את קובץ הגופן');
    }
    e.target.value = '';
  };

  await Promise.all([loadMyFonts(), restoreUploadedFonts()]);
  buildFields();
  render();
}

init();
