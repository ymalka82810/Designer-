// המראה של כל חלק בעיצוב: בהירות, מעבר בהירות, וערבוב צבעים. הציור עצמו ב-model.js (lookWrap, recolor).
// חלק מקוד האתר. כל הקבצים חולקים את אותם משתנים גלובליים, ונטענים לפי הסדר ב-index.html.

// העיצובים שבצד, כמו שהמשתמש רואה אותם: תבנית שלי היא חלק אחד, גם כשהיא בנויה מתבנית מוכנה ומפריטים.
// keys = המזהים שלה בתוך s.bri, s.fade ו-s.mix
function designParts(s) {
  const parts = [], taken = new Set();
  for (const t of myTemplates) {
    if (!myTplActive(s, t)) continue;
    const keys = [...(tplItems(t) ? [t.id] : []), ...(t.base && !taken.has(t.base) ? [t.base] : [])];
    if (!keys.length) continue;
    keys.forEach(k => taken.add(k));
    parts.push({ keys, name: t.name });
  }
  for (const l of layersOf(s)) if (!taken.has(l.id)) parts.push({ keys: [l.id], name: l.name });
  // תבנית שלי שנמחקה או השתנתה מאז, ועדיין מצוירת על הכרטיס
  for (const id of Object.keys(s.items || {})) if (!taken.has(id)) parts.push({ keys: [id], name: (myTemplates.find(t => t.id === id) || {}).name || 'תבנית שלי' });
  return parts;
}

// ---------- בהירות ----------
// שינוי של ערך במפה שבצד (bri, fade או mix). ערך ריק מוחק, ומפה ריקה נמחקת
function setSideMap(s, map, keys, v) {
  s[map] = s[map] || {};
  for (const k of keys) if (v) s[map][k] = v; else delete s[map][k];
  if (!Object.keys(s[map]).length) delete s[map];
}
const ALL_KEY = '*'; // כל העיצוב יחד
function briParts(s) {
  const side0 = (id, name, keys) => ({
    id, name,
    bri: () => (side().bri || {})[keys[0]] || 0, setBri: v => setSideMap(side(), 'bri', keys, v),
    fade: () => (side().fade || {})[keys[0]] || null, setFade: f => setSideMap(side(), 'fade', keys, f),
  });
  const parts = designParts(s).map(p => side0(p.keys[0], p.name, p.keys));
  const pics = s.images || [];
  pics.forEach((im, i) => {
    const src = images.find(x => x.id === im.id);
    if (!src) return;
    const cur = () => sideImages()[i] || {};
    const set = (k, v) => { const o = cur(); if (v) o[k] = v; else delete o[k]; };
    parts.push({ id: `im${i}-${im.id}`, name: pics.length > 1 ? `תמונה ${i + 1}` : 'התמונה', img: src.url,
      bri: () => cur().bri || 0, setBri: v => set('bri', v), fade: () => cur().fade || null, setFade: f => set('fade', f) });
  });
  // בהירות לכל העיצוב יחד: יכולת מתקדמת. אם היא כבר בשימוש בכרטיס, היא מוצגת תמיד כדי שיהיה אפשר לשנות אותה
  const all = side0(ALL_KEY, 'הכל יחד', [ALL_KEY]);
  if (parts.length && (settings.advanced || all.bri() || all.fade())) parts.unshift(all);
  return parts;
}
function rangeRow(attr, label, o, value, text, img) {
  return `<label class="bri-row"><span class="bri-name">${img ? `<img src="${img}" alt="">` : ''}<span title="${escapeXml(label)}">${escapeXml(label)}</span></span>` +
    `<input type="range" ${attr} min="${o.min}" max="${o.max}" step="5" value="${value}" aria-label="${escapeXml(o.aria)}"><output>${text}</output></label>`;
}
const BRI_RANGE = { min: -BRI_MAX * 100, max: BRI_MAX * 100 };
const pct = v => Math.round(v * 100);
// המחוונים של חלק אחד: איך קוראים את הערך, איך כותבים אותו, ומה כתוב לידו
const LOOK_FIELDS = {
  bri: { get: p => briOf(p.bri()), set: (p, v) => p.setBri(v), text: BRI_LABEL },
  to: { get: p => briOf(p.fade().to), set: (p, v) => p.setFade({ ...p.fade(), to: v }), text: BRI_LABEL },
  sp: { get: p => unit(p.fade().sp, 0), set: (p, v) => p.setFade({ ...p.fade(), sp: v }), text: v => (v < 0.05 ? 'הדרגתי' : v > 0.95 ? 'חד' : `${pct(v)}%`) },
  mid: { get: p => unit(p.fade().mid, 0.5), set: (p, v) => p.setFade({ ...p.fade(), mid: v }), text: v => (pct(v) === 50 ? 'באמצע' : `${pct(v)}%`) },
};
const openFades = new Set(); // חלקים שבהם פתוח "מעבר בהירות"
function fadeHtml(p) {
  const dir = fadeDir(p.fade()), open = openFades.has(p.id);
  // בלי היכולות המתקדמות מוצג רק מעבר שכבר קיים בכרטיס, כדי שיהיה אפשר לשנות או לבטל אותו
  if (!settings.advanced && !dir) return '';
  let html = `<button type="button" class="fade-btn" data-fade aria-expanded="${open}">מעבר בהירות${dir ? ': ' + dir[1] : ''}</button>`;
  if (!open) return html;
  html += `<div class="fade-box"><div class="chips fade-dirs" role="group" aria-label="כיוון המעבר">
    <button type="button" class="chip${dir ? '' : ' active'}" data-dir="" aria-pressed="${!dir}">בלי</button>` +
    FADE_DIRS.map(d => `<button type="button" class="chip${dir === d ? ' active' : ''}" data-dir="${d[0]}" title="${d[1]}" aria-label="${d[1]}" aria-pressed="${dir === d}"><span dir="ltr">${d[2]}</span></button>`).join('') + '</div>';
  if (!dir) return html + '<p class="hint-small fade-now">בוחרים לאיזה כיוון הבהירות משתנה.</p></div>';
  const row = (k, label, o) => { const F = LOOK_FIELDS[k], v = F.get(p); return rangeRow(`data-k="${k}"`, label, { ...o, aria: `${label}: ${p.name}` }, pct(v), F.text(v)); };
  return html + row('bri', dir[5], BRI_RANGE) + row('to', dir[6], BRI_RANGE) +
    row('sp', 'מהירות המעבר', { min: 0, max: 100 }) + row('mid', 'איפה מתחלף', { min: 0, max: 100 }) + '</div>';
}
let briKey = '';
function buildLayerBri() {
  const box = document.getElementById('layerBri');
  const parts = briParts(side());
  box.hidden = !parts.length;
  const key = JSON.stringify([!!settings.advanced, parts.map(p => [p.id, p.name, p.img ? p.img.length : 0, (p.fade() || {}).d, openFades.has(p.id)])]);
  if (key !== briKey) {
    briKey = key;
    box.innerHTML = parts.length ? '<div class="bri-title">בהירות</div>' + parts.map(p => {
      const editing = openFades.has(p.id) && fadeDir(p.fade()); // כשהמעבר פתוח, המחוון של ההתחלה נמצא בתוכו
      const v = LOOK_FIELDS.bri.get(p);
      return `<div class="bri-part" data-part="${escapeXml(p.id)}">` +
        (editing ? `<div class="bri-name">${p.img ? `<img src="${p.img}" alt="">` : ''}<span>${escapeXml(p.name)}</span></div>`
          : rangeRow('data-k="bri"', p.name, { ...BRI_RANGE, aria: `בהירות: ${p.name}` }, pct(v), BRI_LABEL(v), p.img)) + fadeHtml(p) + '</div>';
    }).join('') : '';
    box.querySelectorAll('.bri-part').forEach((el, i) => wireBriPart(el, parts[i]));
    return;
  }
  // אותם חלקים: רק מעדכנים את הערכים (למשל אחרי ↶), בלי לבנות מחדש מחוון שגוררים
  box.querySelectorAll('.bri-part').forEach((el, i) => el.querySelectorAll('input').forEach(inp => {
    const F = LOOK_FIELDS[inp.dataset.k], v = F.get(parts[i]);
    if (Number(inp.value) !== pct(v)) inp.value = pct(v);
    inp.parentElement.querySelector('output').textContent = F.text(v);
  }));
}
// בגרירה רק מציירים מחדש, ובשחרור נשמר שינוי אחד. לחיצה כפולה מחזירה לרגיל
function wireBriPart(el, p) {
  el.querySelectorAll('input').forEach(inp => {
    const F = LOOK_FIELDS[inp.dataset.k];
    const apply = () => { const v = inp.value / 100; F.set(p, v); inp.parentElement.querySelector('output').textContent = F.text(v); };
    inp.oninput = () => { apply(); renderStack(); };
    inp.onchange = () => { apply(); changed(); };
    inp.ondblclick = () => { inp.value = inp.dataset.k === 'mid' ? 50 : 0; apply(); changed(); };
  });
  const btn = el.querySelector('[data-fade]');
  if (btn) btn.onclick = () => { if (!openFades.delete(p.id)) openFades.add(p.id); buildLayerBri(); };
  el.querySelectorAll('[data-dir]').forEach(b => (b.onclick = () => {
    const d = b.dataset.dir, f = p.fade();
    if (!d) p.setFade(null);
    // מעבר חדש מתחיל מהבהירות הנוכחית ומסתיים בהיר (או כהה, אם העיצוב כבר בהיר), כדי שיראו מיד מה קורה
    else p.setFade(f ? { ...f, d } : { d, to: briOf(p.bri()) > 0.2 ? -0.3 : 0.5, sp: 0, mid: 0.5 });
    changed();
  }));
}

// ---------- ערבוב צבעים ----------
// כל האפשרויות: כל הדרכים לחלק את הצבעים שבעיצובים האלה בין הצורות.
// בעיצוב אחד הצבעים נלקחים מכל העיצובים שבצד. כשיש פחות משלושה צבעים, מכל צבעי הערכה.
function usedMixColors(d, s, keys) {
  const { w: W, h: H } = sizeOf(d);
  let svg = '';
  for (const k of keys) {
    const l = s.layers.includes(k) && LAYERS.find(x => x.id === k);
    if (l) svg += rotated(l, W, H, s);
    if (s.items && s.items[k]) svg += itemsSvg(W, H, s.items[k]);
  }
  return MIX_ROLES.map((r, i) => i).filter(i => svg.includes(P[MIX_ROLES[i]]));
}
function mixOptions(used, pool) {
  const out = [];
  const go = (k, to) => {
    if (k === used.length) {
      // הצבעים שלא מופיעים בעיצוב משלימים את הסידור (כל אחד במקומו, אם הוא פנוי)
      const full = MIX_ROLES.map((r, i) => (used.includes(i) ? to[used.indexOf(i)] : to.includes(i) ? -1 : i));
      const free = MIX_ROLES.map((r, i) => i).filter(i => !full.includes(i));
      out.push(full.map(v => (v < 0 ? free.shift() : v)).join(''));
      return;
    }
    for (const c of pool) if (!to.includes(c)) go(k + 1, [...to, c]);
  };
  go(0, []);
  const moved = p => used.filter(i => +p[i] !== i).length;
  return out.sort((a, b) => moved(a) - moved(b)); // קודם המקורי, ואז מה שהכי קרוב אליו
}
let mixTarget = ALL_KEY, mixKey = '', mixSeen = null, mixNow = null;
function buildMix() {
  const box = document.getElementById('mixBox'), s = side();
  const parts = designParts(s).map(p => ({ ...p, used: usedMixColors(state, s, p.keys) })).filter(p => p.used.length);
  box.hidden = !parts.length;
  if (!parts.length) { mixKey = ''; return; }
  if (parts.length < 2 || !parts.some(p => p.keys[0] === mixTarget)) mixTarget = ALL_KEY;
  const part = parts.find(p => p.keys[0] === mixTarget);
  const union = [...new Set(parts.flatMap(p => p.used))].sort();
  const pool = union.length < 3 ? MIX_ROLES.map((r, i) => i) : union;
  const targets = part ? [part] : parts;
  // בחירה לכולם יחד מחליפה גם סידור שנבחר קודם לעיצוב אחד
  const withMix = perm => ({ ...s, mix: part ? { ...s.mix, ...Object.fromEntries(part.keys.map(k => [k, perm])) } : { [ALL_KEY]: perm } });
  mixNow = { withMix, pick: perm => { side().mix = withMix(perm).mix; changed(); } };

  const names = document.getElementById('mixParts');
  const namesHtml = parts.length < 2 ? '' : [{ keys: [ALL_KEY], name: 'הכל יחד' }, ...parts].map(p =>
    `<button type="button" class="chip${p.keys[0] === mixTarget ? ' active' : ''}" data-part="${escapeXml(p.keys[0])}" aria-pressed="${p.keys[0] === mixTarget}">${escapeXml(p.name)}</button>`).join('');
  if (names._html !== namesHtml) {
    names._html = names.innerHTML = namesHtml;
    names.querySelectorAll('button').forEach(b => (b.onclick = () => { mixTarget = b.dataset.part; buildMix(); }));
  }

  // בונים את השורה מחדש רק כשמשהו שמשפיע על התמונות השתנה, ולא בכל הקלדה או בחירה
  const others = part ? Object.entries(s.mix || {}).filter(([k]) => !part.keys.includes(k)) : null;
  const key = JSON.stringify([state.id, cardIdx, sideKey, mixTarget, state.size, state.mm, state.fold, s.layers, s.rot, s.seed, s.edits, s.items, s.bri, s.fade, s.fit, others, paletteOf(state).colors]);
  const row = document.getElementById('mixRow');
  if (key !== mixKey) {
    mixKey = key;
    const list = mixOptions([...new Set(targets.flatMap(p => p.used))].sort(), pool);
    const { w, h } = sizeOf(state), keep = row.scrollLeft;
    row.innerHTML = list.map((p, i) => `<button type="button" class="mix-opt" data-mix="${p}" aria-label="ערבוב צבעים: ${i ? `אפשרות ${i + 1} מתוך ${list.length}` : 'הצבעים המקוריים'}">
      <span class="mix-thumb" style="aspect-ratio:${w}/${h}"></span>${i ? i + 1 : 'מקורי'}</button>`).join('');
    row.scrollLeft = keep;
    row.querySelectorAll('.mix-opt').forEach(b => (b.onclick = () => mixNow.pick(b.dataset.mix)));
    // עד 120 אפשרויות: מציירים רק את מה שנראה בשורה
    if (mixSeen) mixSeen.disconnect();
    mixSeen = new IntersectionObserver(ents => {
      for (const e of ents) if (e.isIntersecting) {
        mixSeen.unobserve(e.target);
        e.target.querySelector('.mix-thumb').innerHTML = cardSvg(state, { ...mixNow.withMix(e.target.dataset.mix), images: [], qr: null }, { withText: false, rounded: false, mark: false });
      }
    }, { root: row, rootMargin: '0px 300px' });
    row.querySelectorAll('.mix-opt').forEach(b => mixSeen.observe(b));
  }
  row.querySelectorAll('.mix-opt').forEach(b => {
    const on = targets.every(p => p.used.every(i => mixOf(s, p.keys[0])[i] === b.dataset.mix[i]));
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on);
  });
}
