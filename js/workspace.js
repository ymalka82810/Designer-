// סביבת העבודה: פריסה במחשב, הגדלת הכרטיס, ביטול וחזרה, גרסאות קודמות, מעברים והמקום בכתובת.
// חלק מקוד האתר (לפני כן app.js אחד). כל הקבצים חולקים את אותם משתנים גלובליים, ונטענים לפי הסדר ב-index.html.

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
  // גודל הכרטיס בהגדרות: גדול ממלא את כל הגובה הפנוי, בינוני ו-קטן פחות (קודם גדול ובינוני יצאו אותו דבר)
  const k = Math.min(1, (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--card-k')) || 1) / CARD_K.l);
  const free = Math.max(200, stage.clientHeight - used - 6);
  const v = Math.round(free * k) + 'px';
  if (stage.style.getPropertyValue('--maxh') !== v) { stage.style.setProperty('--maxh', v); applyZoom(); }
  sizeGrid();
}
// ---------- פס גרירה בין לוח הכלים לכרטיס (במחשב) ----------
// כמו בפאוורפוינט: גוררים את הפס כדי לתת יותר מקום לכרטיס או לכלים. הגודל נשמר בהגדרות.
// אפשר להקטין את הכלים עד רוחב של לשונית שלב אחת. אז הלשוניות והשורות נגללות לצדדים
const PANEL_W = { def: 460, min: 240, stageMin: 380 };
// כמה רוחב צריכים הכפתורים שמעל הכרטיס בשורה אחת, כדי שהכלים לא יעלו עליהם
function toolbarNeed() {
  const bar = document.querySelector('#view-edit .stage-bar');
  if (!bar) return 0;
  const gap = parseFloat(getComputedStyle(bar).columnGap) || 0;
  let w = 0, n = 0;
  for (const el of bar.children) {
    if (!el.getClientRects().length || getComputedStyle(el).position !== 'static') continue;
    w += el.getBoundingClientRect().width; n++;
  }
  return Math.ceil(w + gap * Math.max(0, n - 1) + 24);
}
function panelMax() {
  const lay = document.getElementById('view-edit');
  const cs = getComputedStyle(lay);
  const inner = lay.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  return Math.max(PANEL_W.min, inner - Math.max(PANEL_W.stageMin, toolbarNeed()) - 28);
}
function applyPanelW() {
  const w = settings.panelW;
  if (w) document.documentElement.style.setProperty('--panel-w', w + 'px');
  else document.documentElement.style.removeProperty('--panel-w');
}
// במעבר בין מחשב לטלפון (שינוי רוחב החלון) מחשבים מחדש את גודל הכרטיס
deskMQ.addEventListener('change', () => { styleStack(document.getElementById('stack'), state); fitSoon(); });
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

// ---------- מצב מיקוד ----------
// העורך (הכלים והכרטיס) על כל המסך, בלי הכותרת והפרסומות. הדפדפן עובר למסך מלא כשאפשר (בטלפונים שאין בהם מסך מלא, רק הדף מתמלא)
const inFocus = () => document.body.classList.contains('focus-mode');
function setFocusMode(on) {
  if (on === inFocus()) return;
  document.body.classList.toggle('focus-mode', on);
  const btn = document.getElementById('focusBtn');
  btn.setAttribute('aria-pressed', on);
  btn.querySelector('.focus-label').textContent = on ? 'יציאה ממיקוד' : 'מיקוד';
  btn.title = on ? 'יציאה ממצב מיקוד (Esc)' : 'מצב מיקוד: הכרטיס על כל המסך';
  btn.setAttribute('aria-label', btn.title);
  const root = document.documentElement;
  if (on && !document.fullscreenElement && root.requestFullscreen) root.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  if (!on && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  renderStack();
  fitSoon();
}
function setupFocusMode() {
  const btn = document.getElementById('focusBtn');
  if (!btn) return;
  btn.onclick = () => setFocusMode(!inFocus());
  // יציאה ממסך מלא (Esc בדפדפן) יוצאת גם ממצב המיקוד
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && inFocus()) setFocusMode(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && inFocus() && !document.fullscreenElement) setFocusMode(false); });
  // מעבר לאזור אחר (העיצובים שלי, פח) יוצא ממצב המיקוד
  document.querySelectorAll('.tab[data-view]').forEach(t => t.addEventListener('click', () => setFocusMode(false)));
}

// ---------- תפריט "עוד" ----------
// תלת ממד, מיקוד, שכפול והסרה של כרטיס: בתפריט אחד, כדי שמעל ומתחת לכרטיס יישארו רק הכלים העיקריים
function setMoreMenu(open) {
  const btn = document.getElementById('moreBtn'), menu = document.getElementById('moreMenu');
  if (!btn || !menu) return;
  menu.hidden = !open;
  btn.setAttribute('aria-expanded', open);
  btn.classList.toggle('open', open);
}
function setupMoreMenu() {
  const btn = document.getElementById('moreBtn'), menu = document.getElementById('moreMenu');
  if (!btn || !menu) return;
  btn.onclick = e => { e.stopPropagation(); setMoreMenu(menu.hidden); };
  // בחירה בפעולה סוגרת את התפריט (הפעולה עצמה רצה מהכפתור שלה)
  menu.addEventListener('click', e => { if (e.target.closest('.more-item')) setMoreMenu(false); });
  document.addEventListener('click', e => { if (!menu.hidden && !e.target.closest('.more-wrap')) setMoreMenu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) setMoreMenu(false); });
}

function setupWorkspace() {
  setupFocusMode();
  setupMoreMenu();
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
  setSvg(top, cardSvg(state, side(), { focus: focusField, handles: editMode, guide: !!state.bleed, foldSide: sideKey, sel: currentStep === 'design' ? selImg : -1 }));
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
  buildLayerBri();
  const nameEl = document.getElementById('designName');
  if (document.activeElement !== nameEl) nameEl.value = state.name || '';
  buildKindPicker();
  document.getElementById('eventSetBox').hidden = state.kind !== 'invite' || !!sharedCtx;
  applyFeatures();
  Plan.buildBox();
  buildFoil();
  buildCornersPicker();
  document.querySelectorAll('.side-btn').forEach(b => b.classList.toggle('active', b.dataset.side === sideKey));
  buildFacesPicker();
  document.querySelector('.side-switch').hidden = editSides(state).length < 2;
  document.querySelector('.side-switch').classList.toggle('three', state.fold === 'book');
  document.querySelectorAll('.side-btn').forEach(b => { b.hidden = !editSides(state).includes(b.dataset.side); b.textContent = sideName(state, b.dataset.side); });
  document.getElementById('faces').closest('.faces-wrap').hidden = !!state.fold;
  buildFoldPicker();
  const twoSides = editSides(state).length >= 2, hasDesign = s.layers.length > 0;
  document.getElementById('swapSides').hidden = !twoSides;
  // ערבוב והסרה רק כשיש עיצוב בצד הזה. ההסרה היא רק של הצד הזה בכרטיס הזה
  document.getElementById('shuffle').hidden = !hasDesign;
  document.getElementById('clearSide').hidden = !hasDesign;
  document.querySelector('#clearSide .cs-label').textContent = `הסרת העיצוב מה${sideName(state, sideKey)}`;
  document.getElementById('cardActionsTitle').textContent = state.cards.length > 1 ? `כרטיס ${cardIdx + 1}` : 'הכרטיס הזה';
  document.querySelectorAll('.palette').forEach(b => b.classList.toggle('active', b.dataset.id === paletteOf(state).id));
  updatePalFit(s);
  buildAlignPicker();
  buildPanelPicker(state, sideKey, s);

  // תמונות קטנות של כל שכבה, על הצד הנוכחי (בשורה, ובחלון הצף אם הוא פתוח)
  buildLayers();
  const series = state.cards.length > 1;
  document.getElementById('seriesActions').hidden = !series;
  if (series) document.querySelector('#applySeries .as-label').textContent = `החלת העיצוב של כרטיס ${cardIdx + 1} על כל הסדרה`;
  document.querySelector('.design-actions').hidden = !twoSides && !hasDesign && !series;
  for (const t of myTemplates) {
    const btns = document.querySelectorAll(`.tpl[data-my="${t.id}"]`);
    if (!btns.length) continue;
    const svg = cardSvg(state, tplSide(t, s), { rounded: false, mark: false });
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
    const svg = cardSvg(state, preview, { rounded: false, mark: false });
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
  if (!keepSuggestion) { suggestion = null; noteSelfEdit(); }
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

// הרשימה וההשוואה עצמן נפתחות מ"העיצובים שלי" (js/versions.js)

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
  updateStepPager();
  // כשהלשוניות צרות ונגללות: הלשונית הפעילה נגללת לתוך התצוגה
  const tabs = document.getElementById('stepTabs'), act = tabs.querySelector('.step-tab.active');
  if (act && tabs.scrollWidth > tabs.clientWidth + 2) {
    const tr = tabs.getBoundingClientRect(), ar = act.getBoundingClientRect();
    if (ar.left < tr.left || ar.right > tr.right) tabs.scrollBy({ left: ar.left + ar.width / 2 - (tr.left + tr.width / 2), behavior: 'smooth' });
  }
  document.querySelectorAll('.panel .step').forEach(el => (el.hidden = el.dataset.step !== name));
  if (name === 'out') orderOutGroups();
  syncPrintBw();
  if (name !== 'text' && focusField) focusField = null;
  renderStack();
  if (name === 'text') document.querySelectorAll('#fields textarea').forEach(autoGrow);
  // במחשב לוח הכלים נגלל בתוכו: שלב חדש נפתח מלמעלה
  if (from >= 0 && to !== from) {
    document.querySelector('.panel').scrollTop = 0;
    const st = document.querySelector(`.panel .step[data-step="${name}"]`);
    if (st) st.scrollTop = 0;
  }
  // בטלפון (הלשוניות בתחתית המסך): אם גללנו למטה, השלב החדש נפתח מתחילתו, מתחת לכרטיס
  if (from >= 0 && to !== from && matchMedia('(max-width: 900px)').matches) {
    const panel = document.querySelector('#view-edit .panel'), stage = document.querySelector('#view-edit .stage');
    const top = panel.getBoundingClientRect().top + scrollY - stage.offsetHeight - 6;
    if (scrollY > top) scrollTo({ top, behavior: 'instant' });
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

// בשלב "הדפסה ושליחה": מה שבחרו באשף (הדפסה בבית, בית דפוס או וואטסאפ) מופיע ראשון, מיד אחרי שם העיצוב
function orderOutGroups() {
  const step = document.querySelector('.panel .step[data-step="out"]');
  if (!step) return;
  const groups = [...step.querySelectorAll(':scope > .out-group')];
  if (!groups.length) return;
  const want = ['digital', 'home', 'shop'];
  const first = state && want.includes(state.output) ? state.output : 'digital';
  const order = [first, ...want.filter(k => k !== first)];
  const anchor = groups[0].previousElementSibling;
  order.map(k => groups.find(g => g.dataset.out === k)).filter(Boolean).reduce((prev, g) => {
    if (prev.nextElementSibling !== g) prev.after(g);
    return g;
  }, anchor);
  // מה שלא נבחר באשף סגור, כדי שהשלב לא יהיה ארוך. לחיצה על הכותרת פותחת (עיצוב שנוצר בלי האשף: הכל פתוח)
  const chosen = state && want.includes(state.output);
  for (const g of groups) {
    const head = g.querySelector(':scope > .label-line');
    if (!head) continue;
    const can = chosen && g.dataset.out !== first;
    if (!can) { g.classList.remove('og-closed'); head.classList.remove('og-head'); head.removeAttribute('role'); head.removeAttribute('tabindex'); head.querySelector('.og-more')?.remove(); continue; }
    if (!head.classList.contains('og-head')) {
      head.classList.add('og-head');
      head.setAttribute('role', 'button');
      head.tabIndex = 0;
      head.insertAdjacentHTML('beforeend', '<span class="og-more"></span>');
      const toggle = () => { outOpen[g.dataset.out] = g.classList.contains('og-closed'); syncOutGroup(g); };
      head.onclick = toggle;
      head.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
    }
    syncOutGroup(g);
  }
}
const outOpen = {};
function syncOutGroup(g) {
  const open = !!outOpen[g.dataset.out];
  g.classList.toggle('og-closed', !open);
  const head = g.querySelector(':scope > .og-head');
  head.setAttribute('aria-expanded', String(open));
  head.querySelector('.og-more').textContent = open ? 'הסתרה ▴' : 'הצגה ▾';
}
