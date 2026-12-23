// העורך: אזורים, חלונות אישור, בניית שלבי העריכה, סדרות, החלפת צדדים, שמירה והצעת עיצוב.
// חלק מקוד האתר (לפני כן app.js אחד). כל הקבצים חולקים את אותם משתנים גלובליים, ונטענים לפי הסדר ב-index.html.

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
      add('גרסאות', 'btn-light btn-versions', () => openVersions(d));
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
  if (el.closest('.step[data-step="out"]')) el.classList.add('dd-flow'); // נפתח בתוך הדף (ראו style.css)
  el.innerHTML = `<button type="button" class="dd-btn">${cur.btn || cur.html || escapeXml(cur.label)}<span class="dd-arrow"></span></button>
    <div class="dd-menu" hidden>${options.map(o =>
      `<button type="button" class="dd-item${o.cls ? ' ' + o.cls : ''}${o.value === value ? ' active' : ''}" data-v="${escapeXml(o.value)}"${o.attrs || ''}>${o.html || escapeXml(o.label)}</button>`).join('')}</div>`;
  const menu = el.querySelector('.dd-menu');
  el.querySelector('.dd-btn').onclick = e => {
    e.stopPropagation();
    const open = menu.hidden;
    closeDropdowns();
    menu.hidden = !open;
    el.classList.toggle('open', open);
    // תפריט ארוך נפתח כשהבחירה הנוכחית באמצע שלו
    const act = open && menu.querySelector('.dd-item.active');
    if (act) menu.scrollTop = act.offsetTop - (menu.clientHeight - act.offsetHeight) / 2;
    // התפריט נפתח לכיוון שיש בו מקום (למטה, ואם אין אז למעלה), בלי לגלול את הדף.
    // המקום נמדד בתוך האזור הנראה: המסך, לוח הכלים שנגלל בתוכו (במחשב), ובטלפון מעל לשוניות השלבים שבתחתית
    if (open) placeMenu(el, menu);
  };
  menu.querySelectorAll('.dd-item').forEach(b => (b.onclick = e => {
    e.stopPropagation();
    closeDropdowns();
    onChange(b.dataset.v);
  }));
}
// אפשרות פשוטה לתפריט נפתח: שם, ושורה קטנה מתחתיו אם יש. ico = סמל משמאל לשם
const ddOpt = (value, label, small = '', ico = '', extra = {}) => ({ value, label,
  html: `${ico}<span class="dd-text"><b>${escapeXml(label)}</b>${small ? `<small>${escapeXml(small)}</small>` : ''}</span>`, ...extra });
function placeMenu(el, menu) {
  el.classList.remove('up');
  menu.style.maxHeight = '';
  if (el.classList.contains('dd-flow')) {
    // התפריט בתוך הדף: רק דואגים שכולו ייראה
    requestAnimationFrame(() => menu.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' }));
    return;
  }
  let top = 0, bottom = innerHeight;
  const bar = document.querySelector('#view-edit .hs:has(> #stepTabs)');
  if (bar && getComputedStyle(bar).position === 'fixed') bottom = Math.min(bottom, bar.getBoundingClientRect().top);
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowY)) {
      const r = p.getBoundingClientRect();
      top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom);
    }
  }
  const btn = el.querySelector('.dd-btn').getBoundingClientRect();
  const gap = 14, need = Math.min(menu.scrollHeight, parseFloat(getComputedStyle(menu).maxHeight) || Infinity);
  const below = bottom - btn.bottom - gap, above = btn.top - top - gap;
  const up = need > below && above > below;
  el.classList.toggle('up', up);
  const room = up ? above : below;
  if (need > room) menu.style.maxHeight = Math.max(160, room) + 'px';
  const act = menu.querySelector('.dd-item.active');
  if (act) menu.scrollTop = act.offsetTop - (menu.clientHeight - act.offsetHeight) / 2;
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
  buildKindPicker();
  buildFacesPicker();
  buildCornersPicker();
  document.querySelectorAll('.side-btn').forEach(b => (b.onclick = () => switchSide(b.dataset.side)));
}

// סוג הכרטיס: תפריט נפתח, כמו בחירת הגודל
function buildKindPicker() {
  const opts = KINDS.map(k => ddOpt(k.id, k.name, k.hints.filter(Boolean).join(' · '), '', { cls: 'kind-chip', attrs: ` data-id="${k.id}"` }));
  dropdown(document.getElementById('kindPicker'), opts, state.kind, id => setKind(id));
}
function setKind(id) {
  const oldKind = kindOf(state);
  const kind = KINDS.find(k => k.id === id);
  // טקסט בפנים שלא שונה מהדוגמה מתחלף בדוגמה של הסוג החדש
  for (const c of state.cards) {
    const front = c.sides.front.fields;
    FIELD_KEYS.forEach((key, i) => {
      if (key === 'sign') return; // החתימה היא של המשתמש; הדוגמה שלה רק placeholder
      if (front[key].text === oldKind.texts[i]) front[key].text = kind.texts[i];
    });
  }
  // עיצוב חדש שעוד לא נגעו בו (ההצעה הראשונה) מקבל עיצוב חגיגי כשעוברים להזמנה, ולהפך
  const fresh = suggestion && suggestion.key === `${state.id}|0|front` && state.cards.length === 1 && !state.saved;
  if (fresh && recipesFor(kind.id) !== recipesFor(oldKind.id)) {
    const pool = recipesFor(kind.id);
    applyRecipe(state, state.cards[0].sides.front, pool[Math.floor(Math.random() * pool.length)]);
    if (!recipesFor(kind.id).some(r => r.palette)) delete state.palette;
  }
  state.kind = kind.id;
  state.size = kind.size;
  // חד צדדי או דו צדדי לפי הסוג, רק כשאין עדיין כלום בגב
  if (!state.cards.some(c => !sideIsEmpty(c.sides.back))) { if (kind.oneSided) state.oneSided = true; else delete state.oneSided; }
  if (kind.fold) { state.fold = kind.fold; delete state.oneSided; } else if (oldKind.fold && state.fold === oldKind.fold) delete state.fold;
  if (state.oneSided) sideKey = 'front';
  buildFields();
  changed();
}

// פינות: תפריט נפתח
function buildCornersPicker() {
  const opts = CORNERS.map((c, i) => ddOpt(String(i), c.label, '', `<span class="corner-demo" style="border-radius:${i * 6}px"></span>`));
  dropdown(document.getElementById('corners'), opts, String(state.corners || 0), v => { state.corners = Number(v); changed(); });
}

// חד צדדי או דו צדדי: תפריט נפתח, כמו בחירת הגודל
const FACES = [['2', 'דו צדדי', 'פנים וגב'], ['1', 'חד צדדי', 'רק פנים']];
function buildFacesPicker() {
  const opts = FACES.map(([v, l, sm]) => ({ value: v, label: l,
    html: `<span class="faces-ico faces-${v}"></span><span class="dd-text"><b>${l}</b><small>${sm}</small></span>` }));
  dropdown(document.getElementById('faces'), opts, state.oneSided ? '1' : '2', v => setOneSided(v === '1'));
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
  mk.textContent = '+ יצירת תבנית משלכם';
  mk.onclick = () => { closeLayerPanel(); newTemplate(); };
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
// תפריט נפתח, כמו שאר הבחירות. הכפתור מראה את הברכה שכתובה עכשיו בכרטיס (אם היא אחת המוכנות)
function buildReadyTexts() {
  const list = READY_TEXTS[state.kind] || [];
  document.getElementById('readyBox').hidden = !list.length;
  const box = document.getElementById('readyTexts');
  if (!list.length) { box.innerHTML = ''; return; }
  const f = side().fields;
  const cur = list.findIndex(([, t, b]) => f[FIELD_KEYS[0]].text === t && f[FIELD_KEYS[1]].text === b);
  const firstLine = t => t.split('\n')[0];
  const opts = [ddOpt('', 'בחירת ברכה מוכנה', `${list.length} ברכות. הכותרת והתוכן מתחלפים, החתימה נשארת`),
    ...list.map(([name, title, body], i) => ddOpt(String(i), name, `${title} · ${firstLine(body)}`, '', { cls: 'ready-opt', attrs: ` data-i="${i}"` }))];
  dropdown(box, opts, cur < 0 ? '' : String(cur), v => {
    if (v === '') return;
    const [, title, body] = list[+v];
    const fs = side().fields;
    fs[FIELD_KEYS[0]].text = title;
    fs[FIELD_KEYS[1]].text = body;
    buildFields();
    changed();
  });
}

// שדה טקסט שגדל עם הכתיבה, בלי ידית לשינוי גודל
function autoGrow(ta) {
  ta.style.height = 'auto';
  // בשלב מוסתר (למשל אחרי ריענון) אין גובה למדוד: משאירים אוטומטי, וכשהשלב נפתח מחשבים שוב
  if (ta.scrollHeight) ta.style.height = ta.scrollHeight + 4 + 'px';
}
// כשרוחב התיבה משתנה (מצב מיקוד, מסך מלא, גרירת רוחב הלוח, סיבוב הטלפון) מספר השורות משתנה, ולכן מחשבים את הגובה מחדש.
// בלי זה התיבה נשארת בגובה שנמדד כשהייתה צרה (למשל באמצע המעבר למסך מלא) ונהיית ענקית
const fieldWidths = new WeakMap();
const fieldResize = window.ResizeObserver ? new ResizeObserver(entries => {
  entries.forEach(e => {
    const w = Math.round(e.contentRect.width);
    if (!w || fieldWidths.get(e.target) === w) return;
    fieldWidths.set(e.target, w);
    autoGrow(e.target);
  });
}) : null;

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
    // היישור של התיבה הזו גלוי תמיד ליד השם שלה (ולא מוסתר מאחורי Aa): כל תיבה מיושרת בנפרד
    const curAlign = f.align || s.align || 'center';
    wrap.innerHTML = `
      <div class="field-head"><label class="title" for="f-${key}">${label}${hint ? ` <span class="field-hint">${escapeXml(hint)}</span>` : ''}</label>
        <div class="fa-row" role="group" aria-label="יישור התיבה הזו">${[['right', 'ימין'], ['center', 'אמצע'], ['left', 'שמאל']].map(([a, l]) =>
          `<button class="fa-btn${curAlign === a ? ' active' : ''}" data-fa="${a}" title="יישור התיבה הזו ל${l}" aria-label="יישור ל${l}"><span class="align-ico a-${a}"><i></i><i></i><i></i></span></button>`).join('')}</div>
        ${isExtra(key) ? '<button class="field-del" title="להסיר את השדה">✕ הסרה</button>' : ''}</div>
      <div class="field-row">
        <textarea id="f-${key}" rows="${rows}" placeholder="${escapeXml(key === 'sign' && kind.texts[2] ? `למשל: ${kind.texts[2]}` : 'אפשר להשאיר ריק')}"></textarea>
        <button class="aa-btn${open ? ' active' : ''}" title="גופן וגודל">Aa</button>
      </div>
      <div class="opts"${open ? '' : ' hidden'}>
        <div class="font-dd"></div>
        <button class="size-btn" data-d="-1" title="להקטין">א-</button>
        <div class="tsize-dd"></div>
        <button class="size-btn" data-d="1" title="להגדיל">א+</button>
        <button class="size-btn fa-reset" title="התיבה חוזרת לרוחב וליישור הרגילים"${f.box || f.align ? '' : ' hidden'}>↺ תיבה רגילה</button>
        <p class="hint-small fa-hint">במצב עריכה גוררים את הידיות שבצדי התיבה כדי לקבוע את הרוחב שלה, והשורות נשברות לפיו.</p>
      </div>`;
    const ta = wrap.querySelector('textarea');
    ta.value = f.text;
    ta.oninput = () => { f.text = ta.value; autoGrow(ta); changed(); };
    requestAnimationFrame(() => autoGrow(ta));
    if (fieldResize) fieldResize.observe(ta);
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

    // גודל הטקסט במספרים: 1 הוא הכי קטן, וכל מספר גדול בצעד אחד. בתפריט רואים את כל הגדלים זה מתחת לזה
    const sdd = wrap.querySelector('.tsize-dd');
    const setScale = v => { f.scale = Math.min(TEXT_SCALE_MAX, Math.max(TEXT_SCALE_MIN, Math.round(v * 10) / 10)); refreshSize(); changed(); };
    const refreshSize = () => dropdown(sdd, textSizeOptions(s, key), String(textLevel(f.scale)), v => setScale(levelScale(Number(v))));
    refreshSize();
    // יישור השורות ורוחב התיבה של השדה הזה בלבד
    const showAlign = () => {
      const a = f.align || s.align || 'center';
      wrap.querySelectorAll('.fa-btn').forEach(x => x.classList.toggle('active', x.dataset.fa === a));
      wrap.querySelector('.fa-reset').hidden = !(f.box || f.align);
    };
    wrap.querySelectorAll('.fa-btn').forEach(b => (b.onclick = () => {
      // יישור כמו של כל הצד = בלי יישור משלה, כדי ש"יישור כל הטקסט" ימשיך לחול עליה
      if (b.dataset.fa === (s.align || 'center')) delete f.align; else f.align = b.dataset.fa;
      focusField = key;
      showAlign();
      changed();
    }));
    wrap.querySelector('.fa-reset').onclick = () => {
      delete f.box; delete f.align;
      showAlign();
      changed();
    };
    wrap.querySelectorAll('.size-btn[data-d]').forEach(btn => {
      btn.onclick = () => setScale((f.scale || 1) + Number(btn.dataset.d) * 0.1);
    });
    box.appendChild(wrap);
  });
  document.querySelectorAll('#addFields [data-t]').forEach(b => (b.onclick = () => addField(b.dataset.t)));
}

// ---------- השוואת גדלי טקסט ----------
// הגודל נשמר כמכפלה (0.4 עד 2.5). למשתמש הוא מספר: 1 הכי קטן, ומשם עולים בצעדים של 10%
const TEXT_SCALE_MIN = 0.4, TEXT_SCALE_MAX = 2.5;
const textLevel = sc => Math.round(((sc || 1) - TEXT_SCALE_MIN) * 10) + 1;
const levelScale = n => Math.round((TEXT_SCALE_MIN + (n - 1) / 10) * 10) / 10;
const TEXT_LEVELS = textLevel(TEXT_SCALE_MAX);
// כל הגדלים לשדה הזה: דוגמה בגודל יחסי, ובערך כמה נקודות זה יוצא בהדפסה
function textSizeOptions(s, key) {
  const f = s.fields[key];
  const st = rawFieldStyle(state, s, key);
  const base = st.size / (f.scale || 1); // 0.1 מ"מ ליחידה
  const font = escapeXml(st.font || '');
  const cur = textLevel(f.scale);
  return Array.from({ length: TEXT_LEVELS }, (_, i) => {
    const n = i + 1, sc = levelScale(n);
    const pt = Math.round(base * sc * 0.1 / 0.3528);
    const diff = n === cur ? 'הגודל עכשיו' : `${n > cur ? '+' : '−'}${Math.abs(n - cur) * 10}% מהגודל עכשיו`;
    return { value: String(n), label: `גודל ${n}`,
      html: `<span class="ts-num">${n}</span><span class="ts-sample" style="font-family:'${font}';font-size:${Math.round(16 * sc)}px">אבג</span>` +
        `<span class="dd-text ts-info"><b>${pt} נק'</b><small>${diff}</small></span>`,
      btn: `<span class="ts-num">${n}</span><span class="dd-text"><b>גודל ${n}</b><small>${pt} נק' · מתוך ${TEXT_LEVELS}</small></span>` };
  });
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
    b.style.background = c ? cssFill(pc(c)) : `conic-gradient(${fxBase(pc(PALETTE.dark))} 0 33%, ${fxBase(pc(PALETTE.brown))} 0 66%, ${fxBase(pc(PALETTE.rust))} 0)`;
    b.onclick = () => { side().color = c; buildColors(); changed(); };
    box.appendChild(b);
  }
  // צבע שבחרו בעצמם (לא מהשורה): מוצג כסימן פעיל, ו"+" פותח בחירה מכל הצבעים
  const own = side().color && !TEXT_COLORS.includes(side().color);
  if (own) box.insertAdjacentHTML('beforeend', `<button class="swatch active" title="הצבע שבחרתם: ${escapeXml(fxName(side().color))}" style="background:${cssFill(side().color)}"></button>`);
  box.insertAdjacentHTML('beforeend', '<button class="swatch swatch-more" title="עוד צבעים: כל הצבעים וקוד צבע" aria-label="עוד צבעים לטקסט"><span>+</span></button>');
  box.querySelector('.swatch-more').onclick = pickTextColor;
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
    <span class="pal-dots">${['orange', 'rust', 'peach', 'dark'].map(k => `<i style="background:${cssFill(p.colors[k])}"></i>`).join('')}</span>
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
  updatePalFit(side(), true);
}

// יישור והזזה של הטקסט בצד הנוכחי
function buildTextPos() {
  const box = document.getElementById('alignBtns');
  box.innerHTML = `<div id="alignPicker"></div><div class="chips move-row">
    <button class="chip move-btn" data-dy="-1" title="להזיז למעלה">▲ למעלה</button>
    <button class="chip move-btn" data-dy="1" title="להזיז למטה">▼ למטה</button>
    <button class="chip move-btn" data-dy="0" title="מבטל את ההזזה למעלה ולמטה. טקסט שגררתם נשאר במקומו">באמצע</button></div>`;
  buildAlignPicker();
  document.querySelectorAll('.move-btn').forEach(b => (b.onclick = () => {
    const d = Number(b.dataset.dy), s = side();
    // רק מבטל את ההזזה של החצים. מיקומים שהמשתמש גרר ביד לא נמחקים אף פעם
    if (!d) { if (!s.textDy) return; s.textDy = 0; return changed(); }
    s.textDy = Math.max(-12, Math.min(12, (s.textDy || 0) + d));
    changed();
  }));
}

// יישור כל הטקסט בצד: תפריט נפתח. חל על כל התיבות, גם על אלה שיושרו קודם כל אחת לחוד.
// תיבה אחת מיישרים בכפתורים שליד השם שלה (buildFields)
const ALIGNS = [['right', 'כל הטקסט לימין'], ['center', 'כל הטקסט לאמצע'], ['left', 'כל הטקסט לשמאל']];
function buildAlignPicker() {
  const box = document.querySelector('#alignPicker');
  if (!box) return;
  const s = side();
  const mixed = fieldKeys(s).some(k => s.fields[k].align && s.fields[k].align !== (s.align || 'center'));
  const opts = ALIGNS.map(([a, l]) => ddOpt(a, l, mixed ? 'יש תיבות עם יישור משלהן. הבחירה תחול על כולן' : '', `<span class="align-ico a-${a}"><i></i><i></i><i></i></span>`, { cls: 'align-btn', attrs: ` data-a="${a}"` }));
  dropdown(box, opts, s.align || 'center', a => {
    s.align = a;
    for (const k of fieldKeys(s)) delete s.fields[k].align;
    buildFields();
    changed();
  });
}

// לחיצה על הכרטיס: אם לחצו על טקסט, פותחים אותו לעריכה
function onCardTap(e) {
  // לחיצה על סימן האתר: איך מסירים אותו
  const cur = document.querySelector(settings.view === 'row' ? '.row-card.current' : settings.view === 'grid' ? '.grid-card.current' : '#card');
  if (cur && hitMark(cur, e)) return Plan.open();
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
  const inside = textAt(s, { x, y });
  if (inside) return editField(inside);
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
// כרטיס חדש בסדרה מתחיל ריק (בלי עיצוב ובלי טקסט), ועוברים אליו
async function addCard() {
  const cur = state.cards.length;
  await setCardCount(cur + 1);
  if (state.cards.length > cur) goCard(state.cards.length - 1);
}
// שכפול הכרטיס הנוכחי: העתק מדויק (עיצוב וטקסט) נכנס מיד אחריו, ועוברים אליו
function duplicateCard() {
  if (state.cards.length >= MAX_CARDS) return;
  keepVersion('לפני שכפול כרטיס');
  state.cards.splice(cardIdx + 1, 0, structuredClone(curCard()));
  cardIdx++;
  sideKey = 'front';
  selImg = -1;
  buildFields();
  buildColors();
  changed();
  toast(`הכרטיס שוכפל. זה כרטיס ${cardIdx + 1} מתוך ${state.cards.length}`);
}
const emptyCard = () => ({ sides: { front: newSide([], []), back: newSide([], []) } });

// קובעים כמה כרטיסים יהיו בסדרה. כרטיסים חדשים מתחילים ריקים,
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
    for (let i = cur; i < n; i++) state.cards.push(emptyCard());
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
  el.querySelector('.sheet-card').className = 'modal-card sheet-card';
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

// ---------- סדר הכרטיסים בסדרה ----------
// גוררים כרטיס למקום חדש, או מזיזים אותו בחצים. הסדר נשמר רק בלחיצה על "שמירת הסדר"
function openOrderCards() {
  if (state.cards.length < 2) return;
  const design = state, cards = state.cards.slice(), current = curCard();
  const ico = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const body = openSheet('סדר הכרטיסים', `
    <p class="hint-small">גוררים כרטיס למקום החדש שלו, או מזיזים אותו בחצים. בטלפון גוררים מהידית שמעל הכרטיס.</p>
    <div class="swap-grid order-grid">${cards.map((c, i) => `
      <div class="order-tile" data-i="${i}">
        <span class="swap-num"></span>
        <span class="order-grip" title="גרירה למקום אחר">${ico('M8 6h.01M12 6h.01M16 6h.01M8 11h.01M12 11h.01M16 11h.01')}</span>
        <span class="order-face">${cardSvg(state, c.sides[sideKey] || c.sides.front)}</span>
        <span class="order-btns">
          <button class="round-btn" data-move="-1">${ico('M9 5l7 7-7 7')}</button>
          <button class="round-btn" data-move="1">${ico('M15 5l-7 7 7 7')}</button>
        </span>
      </div>`).join('')}</div>
    <div class="dlg-btns"><button class="btn btn-main order-go">שמירת הסדר</button><button class="btn btn-light btn-big-light order-cancel">ביטול</button></div>`);
  const grid = body.querySelector('.order-grid');
  const order = () => [...grid.children].map(t => +t.dataset.i);
  const sync = () => {
    [...grid.children].forEach((t, k, all) => {
      t.querySelector('.swap-num').textContent = k + 1;
      const [back, fwd] = t.querySelectorAll('[data-move]');
      back.disabled = k === 0;
      fwd.disabled = k === all.length - 1;
      back.title = `להקדים את כרטיס ${k + 1}`;
      fwd.title = `לאחר את כרטיס ${k + 1}`;
      back.setAttribute('aria-label', back.title);
      fwd.setAttribute('aria-label', fwd.title);
    });
    body.querySelector('.order-go').disabled = order().every((v, k) => v === k);
  };
  // מעביר כרטיס למקום to, והשאר זזים בעדינות
  const place = (tile, to) => {
    const from = [...grid.children].indexOf(tile);
    if (to < 0 || to >= grid.children.length || to === from) return;
    const before = new Map([...grid.children].map(t => [t, t.getBoundingClientRect()]));
    grid.insertBefore(tile, to > from ? grid.children[to].nextSibling : grid.children[to]);
    sync();
    if (reducedMotion()) return;
    before.forEach((o, t) => {
      const r = t.getBoundingClientRect(), dx = o.left - r.left, dy = o.top - r.top;
      if (dx || dy) t.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 200, easing: 'ease-out' });
    });
  };
  grid.querySelectorAll('[data-move]').forEach(b => (b.onclick = () => {
    const tile = b.closest('.order-tile');
    place(tile, [...grid.children].indexOf(tile) + Number(b.dataset.move));
  }));
  let held = null, lastSwap = 0;
  grid.onpointerdown = e => {
    const tile = e.target.closest('.order-tile');
    if (!tile || e.button > 0 || e.target.closest('button')) return;
    // באצבע רק מהידית, כדי שאפשר יהיה לגלול את החלון
    if (e.pointerType !== 'mouse' && !e.target.closest('.order-grip')) return;
    e.preventDefault();
    held = tile;
    tile.classList.add('held');
    grid.setPointerCapture(e.pointerId);
  };
  grid.onpointermove = e => {
    if (!held || Date.now() - lastSwap < 220) return; // מחכים שהתזוזה הקודמת תסתיים
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.order-tile');
    if (!over || over === held || !grid.contains(over)) return;
    lastSwap = Date.now();
    place(held, [...grid.children].indexOf(over));
  };
  grid.onpointerup = grid.onpointercancel = () => { if (held) held.classList.remove('held'); held = null; };
  body.querySelector('.order-cancel').onclick = closeSheet;
  body.querySelector('.order-go').onclick = () => {
    const next = order().map(i => cards[i]);
    closeSheet();
    // העיצוב השתנה בינתיים (למשל עריכה משותפת): לא דורסים אותו
    if (state !== design || state.cards.length !== cards.length || state.cards.some((c, i) => c !== cards[i])) {
      return toast('הסדרה השתנתה בינתיים. פותחים שוב את סדר הכרטיסים ומסדרים', 4000);
    }
    keepVersion('לפני שינוי סדר הכרטיסים');
    state.cards = next;
    cardIdx = Math.max(0, next.indexOf(current)); // ממשיכים לערוך את אותו כרטיס, במקומו החדש
    selImg = -1;
    buildFields();
    buildColors();
    changed();
    toast('הסדר נשמר. אפשר לחזור אחורה עם ↶');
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
  document.getElementById('seriesPos').textContent = many ? `כרטיס ${cardIdx + 1} מתוך` : 'כרטיסים';
  document.getElementById('seriesPos').classList.toggle('single', !many);
  document.getElementById('prevCard').hidden = !many;
  document.getElementById('nextCard').hidden = !many;
  document.getElementById('prevCard').disabled = cardIdx === 0;
  document.getElementById('nextCard').disabled = cardIdx >= n - 1;
  document.getElementById('removeCard').hidden = !many;
  document.getElementById('orderCards').hidden = !many;
  const cnt = document.getElementById('cardCount');
  if (document.activeElement !== cnt) cnt.value = n;
  document.getElementById('fewerCards').disabled = n < 2;
  document.getElementById('addCard').disabled = n >= MAX_CARDS;
  document.getElementById('dupCard').disabled = n >= MAX_CARDS;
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
// למשתמש מחובר "נשמר ✓" מופיע רק אחרי שהענן באמת קיבל את העיצוב
async function saveNow(e) {
  state.name = document.getElementById('designName').value;
  touch(true);
  const btn = e && e.currentTarget;
  if (btn) btn.disabled = true;
  if (account === 'user') await flushSaves();
  if (btn) btn.disabled = false;
  const msg = account === 'guest' ? 'נשמר עד שסוגרים את הדף'
    : account === 'user' && dirty.has(state.id) ? 'עוד לא נשמר בענן. ננסה שוב' : 'נשמר ✓';
  if (btn && btn.isConnected) bloomFrom(btn, msg); else toast(msg);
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
// הזמנות לאירועים וכרטיסים נלווים: התבניות החגיגיות, עם גופנים מכובדים ופלטה מתאימה
const FESTIVE = ['Bellefair', 'David Libre', 'David Libre'];
const EVENT_RECIPES = [
  { layers: ['double-frame'], fonts: FESTIVE, palette: 'ivory' },
  { layers: ['arch-window'], fonts: FESTIVE, palette: 'ivory' },
  { layers: ['fine-corners'], fonts: FESTIVE, palette: 'navy' },
  { layers: ['branch'], fonts: FESTIVE, palette: 'sage' },
  { layers: ['branch', 'fine-corners'], fonts: ['Frank Ruhl Libre', 'David Libre', 'Bellefair'], palette: 'ivory' },
  { layers: ['double-frame'], fonts: ['Frank Ruhl Libre', 'Frank Ruhl Libre', 'Bellefair'], palette: 'navy' },
  { layers: ['arches'], fonts: FESTIVE, palette: 'gold' },
];
const EVENT_KINDS = ['invite', 'menu', 'table', 'place'];
const recipesFor = kind => (EVENT_KINDS.includes(kind) ? EVENT_RECIPES : RECIPES);
// מלבישים את הצד במתכון: תבניות, גופנים, ופלטה אם יש למתכון פלטה משלו
function applyRecipe(d, s, r) {
  s.layers = r.layers.slice();
  s.rot = {};
  s.seed = 0; // הצבעים והבהירות כפי שתוכננו בתבנית
  delete s.mix; delete s.bri; delete s.fade;
  s.color = null;
  FIELD_KEYS.forEach((key, i) => (s.fields[key].font = r.fonts[i] || null));
  if (r.palette && !d.palColors) d.palette = r.palette;
}
// לגב: טקסטורה שקטה מאותה "משפחה" של הפנים (עיגולים או קווים)
const FAMILY = { ripples: 'round', sunrise: 'round', arches: 'round', floating: 'round', hanging: 'round', frame: 'round',
  grid: 'line', pinwheel: 'line', sketch: 'line', 'sketch-center': 'line', scatter: 'line',
  'double-frame': 'line', 'arch-window': 'round', 'fine-corners': 'round', branch: 'line' };
const BACKS = { round: [['speckle'], ['cluster'], ['fadegrid']], line: [['fadelines'], ['cornerlines'], ['stripes']] };
const familyOf = s => s.layers.map(id => FAMILY[id]).find(Boolean) || null;

let suggestion = null; // ההצעה האחרונה, כדי לאפשר "הצעה אחרת"
let keepSuggestion = false;
// "ליצור עבורך עיצוב?" לא חוזר אחרי שבחרו "אבחר בעצמי", הסירו את כל העיצובים,
// או ערכו את הכרטיס בעצמם כשתי דקות. הסימון (state.noSuggest) נשמר עם העיצוב.
const SELF_EDIT_MS = 2 * 60 * 1000;
let selfEdit = { id: null, since: 0 };
function stopSuggesting() {
  if (state.noSuggest) return;
  state.noSuggest = true;
}
// נקרא בכל שינוי שהמשתמש עשה בעצמו (לא הצעה של האתר)
function noteSelfEdit() {
  if (state.noSuggest) return;
  const now = Date.now();
  if (selfEdit.id !== state.id) selfEdit = { id: state.id, since: now };
  if (now - selfEdit.since >= SELF_EDIT_MS) stopSuggesting();
}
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
  let pool = recipesFor(state.kind).filter(r => !same(r.layers));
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
  applyRecipe(state, s, sideKey === 'front' ? r : { ...r, palette: null });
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
  let mode = '';
  if (suggestion && suggestion.key === suggestKey() && !empty) mode = 'made';
  else if (empty && !state.noSuggest) mode = 'offer-' + sideKey;
  // הכפתור בכלי העיצוב רק כשהצד ריק והפס שמתחת לכרטיס כבר לא מציע את זה
  document.getElementById('suggestBtn').hidden = !empty || mode.startsWith('offer');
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
  on('.sg-no', () => { stopSuggesting(); touch(true); renderSuggest(); showStep('design'); });
}

function clearSide() {
  if (!side().layers.length) return;
  confirmThen({ title: 'להסיר את כל העיצובים?', text: `כל הצורות והטקסטורות יוסרו מה${sideName(state, sideKey)} של הכרטיס. הטקסט נשאר. אפשר לחזור אחורה עם ↶.`, ok: 'להסיר הכל', danger: true }, () => {
    keepVersion('לפני הסרת כל העיצובים מצד');
    side().layers = [];
    stopSuggesting();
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
