// בחירת צבע חופשית (כמו בוורד), התאמה של ערכת צבעים לתבנית, והסבר על כל תפקיד בערכה.
// openColorPicker: חלון עם צבעי הערכה וגוונים שלהם, צבעים רגילים, דף עם כל הצבעים, ובחירה מדויקת (קוד צבע).
// palFit: כמה אחוזים הערכה מתאימה לתבנית שבכרטיס: קריאות הטקסט, הצורות על הרקע, הבדל בין ראשי למשני, וסדר הבהירות.

const normHex = c => {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(c || '').trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map(x => x + x).join('') : m[1];
  return '#' + h.toUpperCase();
};
const rgbHex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
function hslHex(h, s, l) {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbHex(f(0) * 255, f(8) * 255, f(4) * 255);
}
// מרחק בין צבעים כמו שהעין רואה (Lab, ΔE76)
function labOf(hex) {
  const lin = hexRgb(hex).map(v => v / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const X = (lin[0] * 0.4124 + lin[1] * 0.3576 + lin[2] * 0.1805) / 0.95047;
  const Y = lin[0] * 0.2126 + lin[1] * 0.7152 + lin[2] * 0.0722;
  const Z = (lin[0] * 0.0193 + lin[1] * 0.1192 + lin[2] * 0.9505) / 1.08883;
  const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
function hexHsl(hex) {
  const [r, g, b] = hexRgb(hex).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, dd = mx - mn;
  if (!dd) return [0, 0, Math.round(l * 100)];
  const s = dd / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / dd) % 6 : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4;
  return [Math.round((h * 60 + 360) % 360), Math.round(s * 100), Math.round(l * 100)];
}
const colorDist = (a, b) => { const p = labOf(a), q = labOf(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
const clamp01 = v => Math.max(0, Math.min(1, v));

// ---------- התפקידים בערכה: מה כל צבע צובע ----------
const ROLE_INFO = {
  cream: { short: 'הרקע של הכרטיס', long: 'צבע הרקע של כל הכרטיס. הגוונים הרכים בתבנית (פסים ועיגולים בהירים) נוצרים מערבוב שלו עם הצבע הראשי. כדאי צבע בהיר, כי כל השאר מצויר עליו.' },
  orange: { short: 'הצורות הבולטות', long: 'הצבע של רוב הצורות, העיגולים והקווים בתבנית: מה שהעין רואה ראשון. ממנו גם נגזרים הגוונים הרכים (יחד עם הרקע).' },
  rust: { short: 'צורות משניות והחתימה', long: 'צורות שמשלימות את הראשי (טבעות, פסים, נקודות) וגם השורה התחתונה (החתימה). כדאי שיהיה שונה מהראשי וכהה ממנו מעט.' },
  dark: { short: 'הכותרת והטקסט', long: 'צבע הכותרת, וממנו (בערבוב עם המשני) צבע הברכה. צריך להיות כהה מספיק כדי שהטקסט יהיה קריא על הרקע.' },
};

// במה התבנית שבצד הזה משתמשת: כמה צורות בכל צבע בסיס, איזה צבע הוא הרקע, ובאיזה צבע כל טקסט
function templateUse(d = state, s = curCard().sides.front) {
  const raw = { ...d, palette: 'warm' };
  delete raw.palColors;
  let svg = '';
  try { svg = cardSvg(raw, s, { withText: false, rounded: false }).toUpperCase(); } catch { svg = ''; }
  const shapes = {};
  for (const [k, hex] of Object.entries(PALETTE)) shapes[k] = svg.split(hex.toUpperCase()).length - 1;
  const bgHex = String(s.panels ? P.cream : bgOf(s)).toUpperCase();
  const bgKey = Object.keys(PALETTE).find(k => PALETTE[k].toUpperCase() === bgHex) || 'cream';
  shapes[bgKey] = Math.max(0, shapes[bgKey] - 1); // הרקע עצמו הוא לא צורה
  const texts = [];
  if (!s.panels) for (const key of fieldKeys(s)) {
    if (!(s.fields[key].text || '').trim()) continue;
    let st;
    try { st = rawFieldStyle(raw, s, key); } catch { continue; }
    const role = Object.keys(PALETTE).find(k => PALETTE[k].toUpperCase() === String(st.color).toUpperCase());
    texts.push({ key, role, color: st.color, size: st.size });
  }
  return { shapes, bgKey, texts };
}

// כמה התבנית תיראה טוב עם הערכה: 0-100, ורשימה של מה שמוריד
function palFit(colors, use = templateUse()) {
  const bg = colors[use.bgKey] || colors.cream;
  const issues = [];
  // 1. קריאות הטקסט (40%): ניגודיות מול הרקע. 4.5 ומעלה = מצוין, מתחת ל-2 = לא קריא
  const txt = use.texts.length ? use.texts : [{ role: 'dark', size: 2 }, { role: 'brown', size: 1 }, { role: 'rust', size: 1 }];
  let tw = 0, ts = 0, worstText = null;
  for (const t of txt) {
    const c = t.role ? colors[t.role] : t.color;
    if (!c) continue;
    const cr = contrastOf(c, bg), sc = clamp01((cr - 2) / 2.5), w = t.size || 1;
    tw += w; ts += sc * w;
    if (sc < 0.8 && (!worstText || sc < worstText.sc)) worstText = { sc, role: t.role };
  }
  const textScore = tw ? ts / tw : 1;
  if (worstText) issues.push(worstText.role === 'rust' ? 'החתימה (בצבע המשני) חלשה על הרקע. כדאי צבע משני כהה יותר.'
    : worstText.role === 'brown' ? 'הברכה לא בולטת מספיק. כדאי צבע כהה יותר לטקסט, או צבע משני כהה יותר.'
    : 'הטקסט לא בולט מספיק על הרקע. כדאי צבע כהה יותר לטקסט, או רקע בהיר יותר.');
  // 2. הצורות נראות על הרקע (25%): לפי כמה צורות יש בכל צבע. הגוונים הרכים אמורים להיות עדינים, ולכן לא נבדקים
  let sw = 0, ss = 0, weakShape = null;
  for (const k of ['orange', 'rust', 'brown', 'dark']) {
    const cnt = use.shapes[k] || 0;
    if (!cnt || k === use.bgKey) continue;
    const sc = clamp01((contrastOf(colors[k], bg) - 1.15) / 0.85);
    sw += cnt; ss += sc * cnt;
    if (sc < 0.7 && (!weakShape || cnt > weakShape.cnt)) weakShape = { k, cnt };
  }
  const shapeScore = sw ? ss / sw : 1;
  if (weakShape) issues.push(weakShape.k === 'orange' ? 'הצורות בצבע הראשי כמעט נבלעות ברקע. כדאי צבע ראשי חזק יותר.' : 'חלק מהצורות כמעט לא נראות על הרקע. כדאי צבע משני כהה יותר.');
  // 3. ראשי ומשני שונים זה מזה (15%), אם התבנית משתמשת בשניהם
  let pairScore = 1;
  if ((use.shapes.orange || 0) && ((use.shapes.rust || 0) || use.texts.some(t => t.role === 'rust'))) {
    pairScore = clamp01(colorDist(colors.orange, colors.rust) / 30);
    if (pairScore < 0.6) issues.push('הצבע הראשי והמשני כמעט זהים, והעיצוב ייראה שטוח. כדאי לבחור משני שונה יותר.');
  }
  // 4. סדר הבהירות (20%): התבניות בנויות לרקע הבהיר ביותר ולטקסט הכהה ביותר
  const L = k => luminance(colors[k]);
  const checks = [L(use.bgKey) >= L('orange') - 0.02, L(use.bgKey) >= L('rust') - 0.02, L('dark') <= Math.max(L('orange'), L('rust')) + 0.05];
  const orderScore = checks.filter(Boolean).length / checks.length;
  if (!checks[0] || !checks[1]) issues.push('הרקע כהה יותר מהצבעים שעליו. התבניות בנויות לרקע בהיר.');
  else if (!checks[2]) issues.push('צבע הטקסט בהיר מהצבעים האחרים. בדרך כלל הוא הכהה ביותר בערכה.');
  const score = Math.round(100 * (0.4 * textScore + 0.25 * shapeScore + 0.15 * pairScore + 0.2 * orderScore));
  return { score, issues };
}
const fitLabel = p => (p >= 85 ? 'מתאים מאוד' : p >= 65 ? 'מתאים' : p >= 45 ? 'בינוני' : 'לא מתאים');
const fitClass = p => (p >= 85 ? 'fit-great' : p >= 65 ? 'fit-good' : p >= 45 ? 'fit-mid' : 'fit-bad');
function fitMeterHtml(fit, title = 'התאמה לתבנית') {
  return `<div class="fit-meter ${fitClass(fit.score)}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${fit.score}" aria-label="${title}">
    <div class="fit-head"><span>${title}</span><b>${fit.score}%</b><em>${fitLabel(fit.score)}</em></div>
    <div class="fit-bar"><i style="width:${fit.score}%"></i></div>
    ${fit.issues.length ? `<ul class="fit-tips">${fit.issues.map(t => `<li>${escapeXml(t)}</li>`).join('')}</ul>` : '<p class="fit-ok">הטקסט קריא, הצורות בולטות והצבעים משתלבים.</p>'}</div>`;
}
// משפט קצר: איפה התפקיד הזה מופיע בתבנית שעל הכרטיס עכשיו
function roleUseText(key, use) {
  if (key === 'cream') return use.bgKey === 'cream' ? 'בתבנית הזו: כל הרקע' : 'בתבנית הזו: גוונים רכים (הרקע כאן הוא גוון שלו)';
  const n = use.shapes[key] || 0;
  const parts = [];
  if (n) parts.push(`${n} ${n === 1 ? 'צורה' : 'צורות וקווים'}`);
  if (key === 'dark' && use.texts.some(t => t.role === 'dark' || t.role === 'brown')) parts.push('הכותרת והברכה');
  if (key === 'rust' && use.texts.some(t => t.role === 'rust')) parts.push('החתימה');
  if (key === 'orange' && ((use.shapes.sand || 0) + (use.shapes.peach || 0))) parts.push(`ועוד ${(use.shapes.sand || 0) + (use.shapes.peach || 0)} בגוונים רכים שלו`);
  return parts.length ? 'בתבנית הזו: ' + parts.join(', ') : 'בתבנית הזו כמעט לא בשימוש';
}

// ---------- חלון בחירת צבע ----------
// צבעים רגילים, כמו בשורה התחתונה של וורד
const STD_COLORS = ['#C00000', '#FF0000', '#FFC000', '#FFFF00', '#92D050', '#00B050', '#00B0F0', '#0070C0', '#002060', '#7030A0'];
// גוונים לכל צבע ערכה: בהיר מאוד, בהיר, בינוני, ואז כהה
const TINTS = [0.8, 0.6, 0.4, -0.25, -0.5];
const shadeOf = (c, t) => (t > 0 ? mixHex(c, '#FFFFFF', t) : mixHex(c, '#000000', -t));
// הדף עם כל הצבעים: 24 גוונים × 9 רמות בהירות, ושורה של אפורים
function spectrumColors() {
  const rows = [];
  for (const l of [92, 84, 74, 64, 54, 44, 34, 25, 16]) {
    const row = [];
    for (let h = 0; h < 360; h += 15) row.push(hslHex(h, l > 85 ? 70 : 78, l));
    rows.push(row);
  }
  rows.push(Array.from({ length: 24 }, (_, i) => hslHex(0, 0, 100 - Math.round(i * 100 / 23))));
  return rows;
}

let cpEl = null;
// { title, current, theme: [hex...], hint, fitFor(hex) -> {score,issues} | null, onPick(hex) }
function openColorPicker(opts) {
  closeColorPicker();
  const cur = normHex(opts.current) || '#FFFFFF';
  let tab = 'grid', chosen = cur;
  const theme = [...new Set((opts.theme || []).map(normHex).filter(Boolean))].slice(0, 10);
  cpEl = document.createElement('div');
  cpEl.className = 'cp-overlay';
  cpEl.innerHTML = `<div class="cp-box" role="dialog" aria-modal="true" aria-label="${escapeXml(opts.title || 'בחירת צבע')}">
    <div class="cp-head"><b>${escapeXml(opts.title || 'בחירת צבע')}</b><button class="lp-close cp-close" aria-label="סגירה" title="סגירה">✕</button></div>
    ${opts.hint ? `<p class="cp-hint">${escapeXml(opts.hint)}</p>` : ''}
    <div class="cp-tabs"><button class="chip cp-tab" data-t="grid">צבעים</button><button class="chip cp-tab" data-t="all">כל הצבעים</button><button class="chip cp-tab" data-t="exact">צבע מדויק</button></div>
    <div class="cp-body"></div>
    <div class="cp-foot">
      <div class="cp-cmp" title="למעלה: הצבע החדש. למטה: הצבע הנוכחי"><i class="cp-new"></i><i class="cp-cur" style="background:${cur}"></i></div>
      <div class="cp-fit"></div>
      <div class="cp-acts"><button class="btn btn-main cp-ok">אישור</button><button class="btn btn-light btn-big-light cp-cancel">ביטול</button></div>
    </div></div>`;
  document.body.appendChild(cpEl);
  const body = cpEl.querySelector('.cp-body');
  const sw = (c, extra = '') => `<button class="cp-sw${c === chosen ? ' on' : ''}${extra}" data-c="${c}" style="background:${c}" title="${c}" aria-label="${c}"></button>`;
  const showFit = c => {
    const f = opts.fitFor && opts.fitFor(c);
    cpEl.querySelector('.cp-fit').innerHTML = f ? `<span class="${fitClass(f.score)}">התאמה לתבנית עם הצבע הזה: <b>${f.score}%</b> · ${fitLabel(f.score)}</span>` : '';
  };
  const setChosen = (c, live = true) => {
    chosen = normHex(c) || chosen;
    cpEl.querySelector('.cp-new').style.background = chosen;
    cpEl.querySelectorAll('.cp-sw').forEach(b => b.classList.toggle('on', b.dataset.c === chosen));
    const hx = cpEl.querySelector('#cpHex'), nat = cpEl.querySelector('#cpNative');
    if (hx && live) hx.value = chosen;
    if (nat) nat.value = chosen.toLowerCase();
    showFit(chosen);
  };
  const draw = () => {
    cpEl.querySelectorAll('.cp-tab').forEach(b => b.classList.toggle('active', b.dataset.t === tab));
    if (tab === 'grid') {
      body.innerHTML = (theme.length ? `<div class="hint-small">צבעי הערכה וגוונים שלהם</div>
        <div class="cp-theme" style="--cols:${theme.length}">${theme.map(c => sw(c, ' cp-base')).join('')}
        ${TINTS.map(t => theme.map(c => sw(shadeOf(c, t))).join('')).join('')}</div>` : '') +
        `<div class="hint-small">צבעים רגילים</div><div class="cp-std">${STD_COLORS.map(c => sw(c)).join('')}</div>`;
    } else if (tab === 'all') {
      body.innerHTML = `<div class="hint-small">לוחצים על צבע. אפשר לדייק אחר כך ב"צבע מדויק"</div>
        <div class="cp-spec">${spectrumColors().map(r => r.map(c => sw(c, ' cp-cell')).join('')).join('')}</div>`;
    } else {
      const hsl0 = hexHsl(chosen);
      body.innerHTML = `<div class="cp-exact">
        <label class="cp-native-wrap" title="פותח את בוחר הצבעים של המכשיר"><input id="cpNative" type="color" value="${chosen.toLowerCase()}"><span>בוחר הצבעים של המכשיר</span></label>
        <label class="hint-small" for="cpHex">קוד צבע</label>
        <input id="cpHex" class="name-input cp-hex" type="text" dir="ltr" maxlength="7" value="${chosen}" spellcheck="false" placeholder="#D9822B">
        <div class="cp-hue"><span class="hint-small">גוון</span><input id="cpHue" type="range" min="0" max="359" value="${hsl0[0]}"><span class="hint-small">רוויה</span><input id="cpSat" type="range" min="0" max="100" value="${hsl0[1]}"><span class="hint-small">בהירות</span><input id="cpLight" type="range" min="3" max="98" value="${hsl0[2]}"></div>
      </div>`;
      const hx = body.querySelector('#cpHex'), nat = body.querySelector('#cpNative');
      nat.oninput = e => setChosen(e.target.value);
      hx.oninput = e => { const v = normHex(e.target.value); hx.classList.toggle('bad', !v); if (v) setChosen(v, false); };
      const hsl = () => setChosen(hslHex(+body.querySelector('#cpHue').value, +body.querySelector('#cpSat').value, +body.querySelector('#cpLight').value));
      body.querySelectorAll('.cp-hue input').forEach(r => (r.oninput = hsl));
    }
    body.querySelectorAll('.cp-sw').forEach(b => {
      b.onclick = () => setChosen(b.dataset.c);
      b.ondblclick = () => { setChosen(b.dataset.c); done(); };
      b.onmouseenter = () => showFit(b.dataset.c);
      b.onmouseleave = () => showFit(chosen);
    });
  };
  const done = () => { const c = chosen; closeColorPicker(); opts.onPick && opts.onPick(c); };
  cpEl.querySelectorAll('.cp-tab').forEach(b => (b.onclick = () => { tab = b.dataset.t; draw(); }));
  cpEl.querySelector('.cp-close').onclick = cpEl.querySelector('.cp-cancel').onclick = closeColorPicker;
  cpEl.querySelector('.cp-ok').onclick = done;
  cpEl.onclick = e => { if (e.target === cpEl) closeColorPicker(); };
  cpEl.onkeydown = e => { if (e.key === 'Escape') closeColorPicker(); if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') done(); };
  draw();
  setChosen(cur);
  cpEl.querySelector('.cp-ok').focus();
}
function closeColorPicker() { if (cpEl) { cpEl.remove(); cpEl = null; } }

// ---------- בשלב "עיצוב": אחוז התאמה על כל ערכה, והסבר מה כל צבע בערכה צובע ----------
let palFitKey = '';
function updatePalFit(s, force = false) {
  const box = document.getElementById('palettes');
  try { s = s || side(); } catch { return; }
  if (!box || !s || !s.layers) return;
  const pal = paletteOf(state);
  const key = JSON.stringify([s.layers, s.rot, s.rots, s.color, !!s.panels, (s.items || []).length, fieldKeys(s), state.size, pal.id, Object.values(pal.colors),
    customPalettes.map(p => p.id + Object.values(p.colors).join())]);
  if (!force && key === palFitKey && (box.querySelector('.pal-fit') || !s.layers.length)) return;
  palFitKey = key;
  const roles = document.getElementById('palRolesBody');
  if (!s.layers.length) {
    box.querySelectorAll('.pal-fit').forEach(e => e.remove());
    if (roles) roles.innerHTML = '<p class="hint-small">בוחרים תבנית, ואז רואים כאן מה כל צבע צובע בה, וכמה כל ערכה מתאימה לה.</p>';
    return;
  }
  const use = templateUse(state, s);
  box.querySelectorAll('.palette[data-id]').forEach(b => {
    const p = allPalettes().find(x => x.id === b.dataset.id);
    if (!p) return;
    const f = palFit(p.colors, use);
    let el = b.querySelector('.pal-fit');
    if (!el) { el = document.createElement('span'); b.appendChild(el); }
    el.className = 'pal-fit ' + fitClass(f.score);
    el.textContent = f.score + '%';
    b.title = `${p.name} · התאמה לתבנית: ${f.score}% (${fitLabel(f.score)})`;
  });
  if (roles) {
    const c = pal.colors;
    roles.innerHTML = fitMeterHtml(palFit(c, use), `ההתאמה של "${escapeXml(pal.name || 'הערכה שלי')}" לתבנית`) +
      `<ul class="role-list">${['cream', 'orange', 'rust', 'dark'].map(k => `<li><i class="role-dot" style="background:${c[k]}"></i>
        <div><b>${PAL_ROLES.find(r => r.key === k).label}: ${ROLE_INFO[k].short}</b><span>${ROLE_INFO[k].long}</span><em>${roleUseText(k, use)}</em></div></li>`).join('')}</ul>
      <p class="hint-small">רוצים לבחור כל צבע בעצמכם? "ערכה משלי" פותחת בחירה מכל הצבעים, עם אחוז התאמה לכל צבע.</p>`;
  }
}

// צבע טקסט חופשי: כפתור "+" בשורת צבעי הטקסט
function pickTextColor() {
  const s = side(), bg = palColor(state, s.panels ? P.cream : bgOf(s));
  const pc = x => palColor(state, x);
  openColorPicker({
    title: 'צבע לכל הטקסט', hint: 'הצבע של כל הטקסט בצד הזה. כדאי צבע שבולט על הרקע.',
    current: normHex(s.color) ? pc(s.color) : pc(PALETTE.dark),
    theme: [bg, pc(PALETTE.dark), pc(PALETTE.brown), pc(PALETTE.rust), pc(PALETTE.orange), pc(PALETTE.peach)],
    fitFor: c => { const cr = contrastOf(c, bg), sc = Math.round(100 * clamp01((cr - 2) / 2.5)); return { score: sc, issues: [] }; },
    onPick: c => { side().color = c; buildColors(); changed(); },
  });
}
