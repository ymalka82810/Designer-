// הלוגיקה של האתר: בחירת תבנית, עריכת טקסט, תצוגה, הדפסה והורדה.

const FIELDS = [
  { key: 'title', label: 'כותרת', rows: 1 },
  { key: 'body', label: 'ברכה', rows: 3 },
  { key: 'sign', label: 'חתימה', rows: 1 },
];

const DEFAULT_STATE = {
  tpl: 'ripples',
  size: 'a6',
  color: null, // null = הצבעים של התבנית
  fields: {
    title: { text: 'חג שמח', font: null, scale: 1 },
    body: { text: 'מאחלים לכם\nשנה של בריאות, שמחה ונחת', font: null, scale: 1 },
    sign: { text: 'באהבה, משפחת כהן', font: null, scale: 1 },
  },
};

const TEXT_COLORS = [null, PALETTE.dark, PALETTE.brown, PALETTE.rust, PALETTE.orange, '#FFFFFF'];
const LINE_HEIGHT = 1.35;
const STORAGE_KEY = 'card-studio-v1';

let state = loadState();
const uploadedFonts = []; // גופנים שנטענו מהמחשב

// ---------- שמירת מצב ----------
function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && saved.fields) return saved;
  } catch (e) {}
  return structuredClone(DEFAULT_STATE);
}
function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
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

function currentSize() {
  const sz = SIZES.find(s => s.id === state.size) || SIZES[0];
  return { ...sz, w: sz.mm[0] * 10, h: sz.mm[1] * 10 };
}

function fieldStyle(tpl, key) {
  const { w, h } = currentSize();
  const base = tpl.text(w, h)[key];
  const f = state.fields[key];
  return {
    font: f.font || base.font,
    size: Math.round(base.size * (f.scale || 1)),
    color: state.color || base.color,
    x: base.x,
    y: base.y,
    w: base.w,
  };
}

function cssFont(name, size) {
  return `${size}px "${name}"`;
}

// מפרק טקסט לשורות לפי רוחב, ומחזיר שורות עם גובה (קו בסיס) לכל אחת
function layoutText(text, st) {
  measureCtx.font = cssFont(st.font, st.size);
  const lines = [];
  for (const para of text.split('\n')) {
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
  return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// ---------- ציור הכרטיס ----------
function cardSvg(tpl, withText = true) {
  const { w: W, h: H } = currentSize();
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`;
  svg += `<rect width="${W}" height="${H}" fill="${tpl.bg}"/>`;
  svg += tpl.shapes(W, H);
  if (withText) {
    for (const { key } of FIELDS) {
      const st = fieldStyle(tpl, key);
      for (const ln of layoutText(state.fields[key].text, st)) {
        if (!ln.text) continue;
        svg += `<text x="${st.x}" y="${ln.y}" text-anchor="middle" direction="rtl" ` +
          `font-family="'${escapeXml(st.font)}'" font-size="${st.size}" fill="${st.color}">${escapeXml(ln.text)}</text>`;
      }
    }
  }
  return svg + '</svg>';
}

function currentTpl() {
  return TEMPLATES.find(t => t.id === state.tpl) || TEMPLATES[0];
}

async function fontsReady() {
  const names = new Set();
  for (const tpl of TEMPLATES) for (const { key } of FIELDS) names.add(fieldStyle(tpl, key).font);
  await Promise.all([...names].map(n => document.fonts.load(cssFont(n, 40), 'אבג abc').catch(() => {})));
}

let renderToken = 0;
async function render() {
  const token = ++renderToken;
  await fontsReady();
  if (token !== renderToken) return;
  const sz = currentSize();
  const card = document.getElementById('card');
  card.style.aspectRatio = `${sz.w} / ${sz.h}`;
  card.style.width = sz.w > sz.h ? 'min(100%, 680px)' : sz.w === sz.h ? 'min(100%, 580px)' : 'min(100%, 520px)';
  document.getElementById('sizeSelect').value = sz.id;
  document.getElementById('card').innerHTML = cardSvg(currentTpl());
  for (const tpl of TEMPLATES) {
    const el = document.querySelector(`.tpl[data-id="${tpl.id}"] .thumb`);
    if (el) el.innerHTML = cardSvg(tpl);
    document.querySelector(`.tpl[data-id="${tpl.id}"]`)?.classList.toggle('active', tpl.id === state.tpl);
  }
  saveState();
}

// ---------- בניית הממשק ----------
function buildTemplates() {
  const box = document.getElementById('templates');
  box.innerHTML = '';
  for (const tpl of TEMPLATES) {
    const b = document.createElement('button');
    b.className = 'tpl';
    b.dataset.id = tpl.id;
    b.innerHTML = `<div class="thumb"></div><span>${tpl.name}</span>`;
    b.onclick = () => { state.tpl = tpl.id; render(); };
    box.appendChild(b);
  }
}

function buildSizes() {
  const sel = document.getElementById('sizeSelect');
  sel.innerHTML = SIZES.map(s =>
    `<option value="${s.id}">${s.name} (${s.mm[0] / 10}×${s.mm[1] / 10} ס"מ)${s.note ? ' · ' + s.note : ''}</option>`).join('');
  sel.value = state.size;
  sel.onchange = () => { state.size = sel.value; render(); };
}

function buildFields() {
  const box = document.getElementById('fields');
  box.innerHTML = '';
  for (const { key, label, rows } of FIELDS) {
    const f = state.fields[key];
    const wrap = document.createElement('div');
    wrap.className = 'field';
    wrap.innerHTML = `
      <label class="title" for="f-${key}">${label}</label>
      <textarea id="f-${key}" rows="${rows}"></textarea>
      <div class="opts">
        <select aria-label="גופן ל${label}"></select>
        <button class="size-btn" data-d="-1" title="להקטין">א-</button>
        <button class="size-btn" data-d="1" title="להגדיל">א+</button>
      </div>`;
    const ta = wrap.querySelector('textarea');
    ta.value = f.text;
    ta.oninput = () => { f.text = ta.value; render(); };

    const sel = wrap.querySelector('select');
    sel.innerHTML = `<option value="">גופן של התבנית</option>` +
      allFonts().map(o => `<option value="${escapeXml(o.name)}">${escapeXml(o.label)}</option>`).join('');
    sel.value = f.font || '';
    sel.onchange = () => { f.font = sel.value || null; render(); };

    wrap.querySelectorAll('.size-btn').forEach(btn => {
      btn.onclick = () => {
        const d = Number(btn.dataset.d);
        f.scale = Math.min(2.5, Math.max(0.4, Math.round(((f.scale || 1) + d * 0.1) * 10) / 10));
        render();
      };
    });
    box.appendChild(wrap);
  }
}

function buildColors() {
  const box = document.getElementById('colors');
  box.innerHTML = '';
  for (const c of TEXT_COLORS) {
    const s = document.createElement('button');
    s.className = 'swatch' + (state.color === c ? ' active' : '');
    s.title = c ? c : 'הצבעים של התבנית';
    s.style.background = c || `conic-gradient(${PALETTE.dark} 0 33%, ${PALETTE.brown} 0 66%, ${PALETTE.rust} 0)`;
    s.onclick = () => { state.color = c; buildColors(); render(); };
    box.appendChild(s);
  }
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
async function cardPng(scale = 2) {
  await fontsReady();
  const tpl = currentTpl();
  const { w: W, h: H } = currentSize();
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(cardSvg(tpl, false));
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
  for (const { key } of FIELDS) {
    const st = fieldStyle(tpl, key);
    ctx.font = cssFont(st.font, st.size);
    ctx.fillStyle = st.color;
    for (const ln of layoutText(state.fields[key].text, st)) {
      if (ln.text) ctx.fillText(ln.text, st.x, ln.y);
    }
  }
  return new Promise(resolve => canvas.toBlob(blob => resolve(URL.createObjectURL(blob)), 'image/png'));
}

async function downloadPng() {
  const url = await cardPng(3);
  const a = document.createElement('a');
  a.href = url;
  a.download = `card-${currentSize().id}-${Date.now() % 100000}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast('התמונה ירדה למחשב');
}

async function printCard() {
  const { mm } = currentSize();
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
  if (!SIZES.some(s => s.id === state.size)) state.size = 'a6';
  buildSizes();
  buildTemplates();
  buildFields();
  buildColors();
  render();

  await Promise.all([loadMyFonts(), restoreUploadedFonts()]);
  buildFields();
  render();

  document.getElementById('download').onclick = downloadPng;
  document.getElementById('print').onclick = printCard;
  document.getElementById('reset').onclick = () => {
    state = structuredClone(DEFAULT_STATE);
    buildFields();
    buildColors();
    render();
  };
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
}

init();
