// רכיבי ממשק: שורות נגללות, תצוגת שורה והשוואה, תנועה ברקע, פתיחה, התקנה והחלקות.
// חלק מקוד האתר (לפני כן app.js אחד). כל הקבצים חולקים את אותם משתנים גלובליים, ונטענים לפי הסדר ב-index.html.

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
  // סוג, פינות, יישור וסידור ההדפסה הם תפריטים נפתחים: הם לא בתוך שורת גלילה, אחרת התפריט נחתך ונבלע בתוכה
  for (const id of ['stepTabs', 'palettes', 'mixRow', 'colors', 'layerRow', 'imageRow', 'cardRow'])
    hscroll(document.getElementById(id));
  setupRowScroll();
  setupStepPager();
}

// ---------- לשוניות השלבים כשהכלים צרים (במחשב) ----------
// כשארבע הלשוניות לא נכנסות ברוחב, רואים רק את השלב הנוכחי, וחצים מעבירים לשלב הקודם או הבא
// (במקום שורה שצריך לגלול לצדדים, מה שבמחשב כמעט אי אפשר לעשות)
function setupStepPager() {
  const tabs = document.getElementById('stepTabs');
  const wrap = tabs.parentElement;
  const btn = (cls, label, txt, dir) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'round-btn sp-arrow ' + cls;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.innerHTML = `<span dir="ltr">${txt}</span>`;
    b.onclick = e => {
      e.stopPropagation();
      const order = STEP_ORDER().filter(st => !document.querySelector(`.step-tab[data-step="${st}"]`).hidden);
      const next = order[order.indexOf(currentStep) + dir];
      if (next) showStep(next);
    };
    wrap.appendChild(b);
    return b;
  };
  // מימין לשמאל: השלב הקודם מימין (החץ פונה ימינה), הבא משמאל
  const prev = btn('sp-prev', 'לשלב הקודם', '›', -1);
  const next = btn('sp-next', 'לשלב הבא', '‹', 1);
  const update = () => {
    const desk = matchMedia('(min-width: 901px)').matches;
    wrap.classList.remove('paged');
    // כמה רוחב צריכות כל הלשוניות בשורה אחת
    let need = 0;
    const r = document.createRange();
    for (const t of tabs.children) {
      if (!t.getClientRects().length) continue;
      r.selectNodeContents(t);
      need += r.getBoundingClientRect().width + 22;   // התוכן, הריווח בצדדים והרווח בין הלשוניות
    }
    const paged = desk && need + 14 > wrap.clientWidth;
    wrap.classList.toggle('paged', paged);
    const order = STEP_ORDER(), i = order.indexOf(currentStep);
    prev.disabled = i <= 0;
    next.disabled = i < 0 || i >= order.length - 1;
  };
  updateStepPager = update;
  new ResizeObserver(() => requestAnimationFrame(update)).observe(wrap);
  update();
}
let updateStepPager = () => {};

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
  const common = JSON.stringify([state.size, state.palette, state.corners, state.bleed, state.fold, sideKey, editMode, Plan.clean(state)]);
  [...row.children].forEach((it, i) => {
    const s = state.cards[i].sides[sideKey];
    const cur = i === cardIdx;
    // מציירים מחדש רק כרטיס שהשתנה
    const key = common + JSON.stringify(s) + (cur ? '|cur|' + focusField : '');
    if (it.dataset.key !== key) {
      it.innerHTML = cardSvg(state, s, cur ? { focus: focusField, handles: editMode, guide: !!state.bleed, foldSide: sideKey } : {}) +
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
  const common = JSON.stringify([state.size, state.palette, state.corners, state.bleed, state.fold, sides, editMode, Plan.clean(state)]);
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
          cardSvg(state, card.sides[s], on ? { focus: focusField, handles: editMode, guide: !!state.bleed, foldSide: s } : {}) +
          (cmp.both ? `<span class="grid-side">${sideName(state, s)}</span>` : '') + '</div>';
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
// ההחלטה אם להציע התקנה היא לפי המכשיר הזה בלבד (לא נשמרת בחשבון):
// מי שהתקין במחשב צריך לראות את ההצעה בטלפון, ומי שמחק את האפליקציה יראה אותה שוב.
let installEvent = null;
let appInstalled = false;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// ההצעה להתקין היא לטלפון ולטאבלט בלבד. במחשב (עכבר) לא מציגים אותה
const touchDevice = () => matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine) and (min-width: 901px)').matches;
// אפשר להציע התקנה: לא בתוך האפליקציה עצמה, ולא כשהיא כבר מותקנת בטלפון הזה
const canOfferInstall = () => !isStandalone() && !appInstalled;

function setupInstall() {
  const btn = document.getElementById('installBtn');
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  const refresh = () => {
    btn.hidden = !(canOfferInstall() && touchDevice());
    if (currentView === 'settings' && setSection === 'basic') buildSettingsPage();
  };
  const markInstalled = () => { appInstalled = true; installEvent = null; refresh(); };
  if (isStandalone()) { btn.hidden = true; return; }
  addEventListener('appinstalled', markInstalled);
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; appInstalled = false; refresh(); });
  if (navigator.getInstalledRelatedApps) {
    navigator.getInstalledRelatedApps().then(a => { if (a.length) markInstalled(); }, () => {});
  }
  refresh();
  btn.onclick = installApp;
}

// כפתור ההתקנה: כשהדפדפן מאפשר, פותחים את חלון ההתקנה שלו. אחרת מסבירים איך מתקינים מהתפריט
async function installApp() {
  if (installEvent) {
    const ev = installEvent;
    installEvent = null;
    try {
      ev.prompt();
      const r = await ev.userChoice;
      if (r && r.outcome === 'accepted') { appInstalled = true; document.getElementById('installBtn').hidden = true; toast('האפליקציה מותקנת. היא תופיע במסך הבית', 5000); }
      return;
    } catch (e) { /* נופלים להסבר */ }
  }
  installHelp();
}

function installHelp() {
  const ua = navigator.userAgent || '';
  const android = /Android/i.test(ua);
  const samsung = /SamsungBrowser/i.test(ua);
  const step = (n, html) => `<li><span class="ih-num">${n}</span><span>${html}</span></li>`;
  let steps, note = '';
  if (typeof inAppBrowser === 'function' && inAppBrowser()) {
    steps = step(1, android ? 'בתפריט <b>⋮</b> בוחרים <b>"פתיחה ב-Chrome"</b> (או "פתיחה בדפדפן")' : 'בתפריט <b>···</b> בוחרים <b>"פתיחה ב-Safari"</b>') +
      step(2, 'שם לוחצים שוב על <b>"התקנה כאפליקציה"</b>');
    note = 'האתר נפתח עכשיו בתוך אפליקציה אחרת (וואטסאפ, פייסבוק וכדומה), ומשם אי אפשר להתקין.';
  } else if (isIOS()) {
    steps = step(1, 'לוחצים על כפתור <b>השיתוף</b> (ריבוע עם חץ למעלה) בתחתית ספארי') +
      step(2, 'גוללים ובוחרים <b>"הוספה למסך הבית"</b>') +
      step(3, 'לוחצים <b>"הוסף"</b> למעלה');
  } else if (samsung) {
    steps = step(1, 'לוחצים על <b>☰</b> (התפריט בתחתית המסך)') +
      step(2, 'בוחרים <b>"הוספת דף אל"</b>, ואז <b>"מסך הבית"</b>') +
      step(3, 'לוחצים <b>"הוסף"</b>');
  } else {
    steps = step(1, 'לוחצים על <b>⋮</b> (שלוש הנקודות של Chrome, למעלה או למטה במסך)') +
      step(2, 'בוחרים <b>"הוספה למסך הבית"</b> או <b>"התקנת אפליקציה"</b>') +
      step(3, 'לוחצים <b>"התקנה"</b>. סמל הכרטיסים יופיע במסך הבית');
    note = 'אם בתפריט כתוב "פתיחה באפליקציה", האפליקציה כבר מותקנת: מחפשים את הסמל "כרטיסים" במסך הבית או ברשימת האפליקציות.';
  }
  const body = openSheet('התקנה כאפליקציה',
    `<p class="hint-small">אחרי ההתקנה האתר נפתח מסמל במסך הבית, במסך מלא ובלי שורת הכתובת.</p>
     <ol class="install-steps">${steps}</ol>
     ${note ? `<p class="ih-note">${note}</p>` : ''}
     <div class="actions"><button class="btn btn-main" id="ihOk">הבנתי</button></div>`);
  body.querySelector('#ihOk').onclick = closeSheet;
}

// ---------- בטלפון: מה שנגלל אל התצוגה לא נחבא מאחורי הכרטיס הצמוד למעלה או הלשוניות למטה ----------
// (למשל שדה טקסט שמקבל פוקוס). הגובה של אזור הכרטיס נמדד ונשמר ב-scroll-padding של הדף
function setupScrollPadding() {
  const stage = document.querySelector('#view-edit .stage');
  if (!stage || !window.ResizeObserver) return;
  const set = () => document.documentElement.style.setProperty('--stage-h', Math.round(stage.offsetHeight) + 'px');
  new ResizeObserver(set).observe(stage);
  set();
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
    const item = hitHandle(e) || hitItem(e);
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
      if (drag.item.type === 'resize') { resizeMove(drag.item, p); return; }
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
      if (d0.item.type === 'resize') changed(); else dragCommit(d0.item, d0.dx || 0, d0.dy || 0);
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
    if (e.touches.length === 1 && (hitHandle(e.touches[0]) || hitItem(e.touches[0]))) { e.preventDefault(); return; }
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

// ---------- גרירה בפריסת שורה ובהשוואה ----------
// גם שם גוררים טקסט ותמונות (ואת ידיות הרוחב) על הכרטיס שעורכים עכשיו, בדיוק כמו בערימה.
function setupFlatDrag(box, cardSel) {
  let drag = null, skipClick = false;
  const hit = e => (e.target.closest(cardSel) ? hitHandle(e) || hitItem(e) : null);
  const cancel = () => {
    if (drag && drag.moved) { staleDrawing(currentSvg()); renderStack(); }
    drag = null;
  };
  // אצבע על טקסט או תמונה: גוררים אותם, ולא גוללים ולא מותחים את השורה
  box.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) { cancel(); return; }
    if (hitHandle(e.touches[0]) || hitItem(e.touches[0])) {
      if (!e.target.closest(cardSel)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, { passive: false, capture: true });
  box.addEventListener('pointerdown', e => {
    skipClick = false;
    if (e.button > 0 || drag) return;
    const item = hit(e);
    if (item) drag = { item, id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, moved: false };
  });
  box.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      drag.moved = true;
      box.setPointerCapture(e.pointerId);
    }
    const p = cardPoint(e);
    if (!p) return;
    if (drag.item.type === 'resize') { resizeMove(drag.item, p); return; }
    drag.dx = p.x - drag.item.p.x;
    drag.dy = p.y - drag.item.p.y;
    dragPreview(drag.item, drag.dx, drag.dy);
  });
  box.addEventListener('pointerup', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.moved) {
      // במגע מנענו את הלחיצה הרגילה של הדפדפן, ולכן פותחים את הטקסט מכאן
      if (e.pointerType === 'touch') onCardTap(e);
      return;
    }
    skipClick = true;
    if (d.item.type === 'resize') changed(); else dragCommit(d.item, d.dx, d.dy);
  });
  box.addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.id) cancel(); });
  // סוף גרירה הוא לא לחיצה על הכרטיס
  box.addEventListener('click', e => { if (skipClick) { skipClick = false; e.stopImmediatePropagation(); } }, true);
}

// ---------- הסברים ----------
// כל הסבר (p.hint-small.tip עם data-tip) מוצג בתוך הלוח רק בפעם הראשונה שרואים אותו.
// בפעמים הבאות הוא מוסתר, והכותרת של האזור (ה-label-line שלפניו) פותחת אותו כחלון צף.
const TIPS_KEY = 'cardStudio.tipsSeen';
let tipsSeen = {};
try { tipsSeen = JSON.parse(localStorage.getItem(TIPS_KEY) || '{}') || {}; } catch (e) {}
let tipPop = null;
function closeTip() {
  if (!tipPop) return;
  tipPop.el.remove();
  tipPop.head.classList.remove('tip-open');
  tipPop.head.setAttribute('aria-expanded', 'false');
  tipPop = null;
}
function openTip(head, text) {
  const same = tipPop && tipPop.head === head;
  closeTip();
  if (same) return;
  const el = document.createElement('div');
  el.className = 'tip-pop';
  el.setAttribute('role', 'tooltip');
  el.textContent = text;
  document.body.appendChild(el);
  const r = head.getBoundingClientRect(), w = el.offsetWidth;
  // ממוקם מתחת לכותרת, מיושר לצד ימין שלה (האתר מימין לשמאל), ולא יוצא מהמסך
  const left = Math.max(12, Math.min(innerWidth - w - 12, r.right - w));
  let top = r.bottom + 8;
  if (top + el.offsetHeight > innerHeight - 12) top = Math.max(12, r.top - el.offsetHeight - 8);
  el.style.left = left + 'px';
  el.style.top = top + 'px';
  el.style.setProperty('--arrow', Math.max(12, Math.min(w - 22, left + w - r.right + 14)) + 'px');
  head.classList.add('tip-open');
  head.setAttribute('aria-expanded', 'true');
  tipPop = { el, head };
}
function setupTips() {
  const seen = id => { if (!tipsSeen[id]) { tipsSeen[id] = 1; try { localStorage.setItem(TIPS_KEY, JSON.stringify(tipsSeen)); } catch (e) {} } };
  // ההסבר נחשב "נראה" רק אחרי שהיה על המסך. בביקור הזה הוא נשאר במקומו, ובביקור הבא כבר מוסתר
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(ents => {
    for (const e of ents) if (e.isIntersecting) { seen(e.target.dataset.tip); io.unobserve(e.target); }
  }, { threshold: 0.6 }) : null;
  for (const p of document.querySelectorAll('p.hint-small.tip[data-tip]')) {
    let head = p.previousElementSibling;
    while (head && !head.classList.contains('label-line')) head = head.previousElementSibling;
    if (!head) continue;
    if (tipsSeen[p.dataset.tip]) p.classList.add('tip-folded');
    else if (io) io.observe(p);
    head.classList.add('has-tip');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tip-i';
    btn.textContent = 'i';
    btn.setAttribute('aria-label', 'הסבר');
    btn.title = 'הסבר';
    head.appendChild(btn);
    const show = e => { e.stopPropagation(); openTip(head, p.textContent.trim()); };
    btn.onclick = show;
    // כותרת שגם פותחת וסוגרת את האזור (בשלב ההדפסה): שם רק הכפתור הקטן פותח את ההסבר
    head.addEventListener('click', e => { if (!head.classList.contains('og-head')) show(e); });
  }
  document.addEventListener('click', e => { if (tipPop && !tipPop.el.contains(e.target)) closeTip(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeTip(); });
  addEventListener('resize', closeTip);
  document.addEventListener('scroll', closeTip, true);
}
