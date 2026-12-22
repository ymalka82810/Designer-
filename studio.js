// ---------- עורך התבניות במסך מלא ----------
// תבנית שלי יכולה להכיל, מעל תבנית בסיס (או דף ריק), "פריטים":
//   צורה:   { id, type: 'shape', kind, x, y, w, h, rot, fx, c, f, sw, o }
//   קווים:  { id, type: 'trace', parts: [{ c, p: 'x y x y ...', z }, { c, o: 'cx cy r' }], ar, x, y, w, h, rot, fx, c, sw, o }
//   גזור:   { id, type: 'cut', img, ar, x, y, w, h, rot, fx, o }
// x, y = מרכז הפריט כחלק מרוחב וגובה הכרטיס. w, h = גודל כחלק מהצלע הקצרה של הכרטיס, כך שהפריט מתאים לכל גודל כרטיס.
// c, f = תפקיד צבע בפלטה (orange, brown...), כך שהחלפת ערכת צבעים צובעת גם את הפריטים.
// בקווים מתמונה, הנקודות שמורות ביחידות של 0 עד 1000 לרוחב (והגובה 1000 / ar).

const ITEM_ROLES = ['orange', 'rust', 'peach', 'brown', 'dark', 'sand', 'cream'];
const SHAPE_KINDS = {
  circle: { name: 'עיגול', w: 0.42, h: 0.42, closed: true },
  dot: { name: 'עיגול מלא', w: 0.16, h: 0.16, solid: true },
  ring: { name: 'טבעת כפולה', w: 0.42, h: 0.42 },
  target: { name: 'עיגולים בתוך עיגול', w: 0.46, h: 0.46 },
  half: { name: 'חצי עיגול', w: 0.44, h: 0.22, solid: true },
  arc: { name: 'קשת', w: 0.6, h: 0.3 },
  line: { name: 'קו', w: 0.6, h: 0.03 },
  wave: { name: 'גל', w: 0.6, h: 0.1 },
  dots: { name: 'שורת נקודות', w: 0.6, h: 0.05, solid: true },
  rays: { name: 'שמש', w: 0.46, h: 0.46 },
  rect: { name: 'מלבן', w: 0.5, h: 0.34, closed: true },
  rrect: { name: 'מלבן מעוגל', w: 0.5, h: 0.34, closed: true },
  tri: { name: 'משולש', w: 0.4, h: 0.36, closed: true },
  heart: { name: 'לב', w: 0.34, h: 0.3, closed: true },
};
const SW_STEPS = [[3, 'דק'], [6, 'רגיל'], [11, 'עבה'], [18, 'עבה מאוד']];
const OPACITY_STEPS = [[1, 'מלא'], [0.7, 'חצי שקוף'], [0.4, 'שקוף']];
const BRI_STEPS = [[-0.4, 'כהה מאוד'], [-0.2, 'כהה'], [0, 'רגיל'], [0.25, 'בהיר'], [0.5, 'בהיר מאוד']];

// ---------- ציור הפריטים ----------
function itemGeom(W, H, it) {
  const S = Math.min(W, H);
  return { cx: it.x * W, cy: it.y * H, w: it.w * S, h: it.h * S };
}
function shapeMarkup(kind, w, h, sw, col, fill) {
  const hw = w / 2, hh = h / 2, i = sw / 2;
  const st = `fill="none" stroke="${col}" stroke-width="${n(sw)}" stroke-linecap="round" stroke-linejoin="round"`;
  const fl = fill && fill !== 'none' ? fill : 'none';
  const ell = (k, f = 'none') => `<ellipse rx="${n(Math.max(1, hw * k - i))}" ry="${n(Math.max(1, hh * k - i))}" fill="${f}" stroke="${col}" stroke-width="${n(sw)}"/>`;
  switch (kind) {
    case 'circle': return ell(1, fl);
    case 'dot': return `<ellipse rx="${n(hw)}" ry="${n(hh)}" fill="${col}"/>`;
    case 'ring': return ell(1, fl) + ell(0.74);
    case 'target': return ell(1, fl) + ell(0.66) + ell(0.32);
    case 'half': return `<path d="M${n(-hw)} ${n(hh)} A${n(hw)} ${n(h)} 0 0 1 ${n(hw)} ${n(hh)} Z" fill="${col}"/>`;
    case 'arc': return `<path d="M${n(-hw + i)} ${n(hh - i)} A${n(Math.max(1, hw - i))} ${n(Math.max(1, h - sw))} 0 0 1 ${n(hw - i)} ${n(hh - i)}" ${st}/>`;
    case 'line': return `<line x1="${n(-hw + i)}" y1="0" x2="${n(hw - i)}" y2="0" ${st}/>`;
    case 'wave': {
      const pts = [];
      for (let k = 0; k <= 64; k++) pts.push(`${n(-hw + i + (w - sw) * k / 64)},${n(Math.sin(k / 64 * Math.PI * 5) * Math.max(0, hh - i))}`);
      return `<polyline points="${pts.join(' ')}" ${st}/>`;
    }
    case 'dots': {
      const r = Math.min(hh, w / 6), count = Math.max(2, Math.round(w / (r * 3)));
      let out = '';
      for (let k = 0; k < count; k++) out += `<circle cx="${n(-hw + r + (w - 2 * r) * k / (count - 1))}" cy="0" r="${n(r)}" fill="${col}"/>`;
      return out;
    }
    case 'rays': {
      let out = ell(0.36, fl);
      for (let k = 0; k < 12; k++) {
        const a = k / 12 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        out += `<line x1="${n(c * hw * 0.55)}" y1="${n(s * hh * 0.55)}" x2="${n(c * (hw - i))}" y2="${n(s * (hh - i))}" ${st}/>`;
      }
      return out;
    }
    case 'rect': return `<rect x="${n(-hw + i)}" y="${n(-hh + i)}" width="${n(Math.max(1, w - sw))}" height="${n(Math.max(1, h - sw))}" fill="${fl}" stroke="${col}" stroke-width="${n(sw)}"/>`;
    case 'rrect': return `<rect x="${n(-hw + i)}" y="${n(-hh + i)}" width="${n(Math.max(1, w - sw))}" height="${n(Math.max(1, h - sw))}" rx="${n(Math.min(w, h) * 0.2)}" fill="${fl}" stroke="${col}" stroke-width="${n(sw)}" stroke-linejoin="round"/>`;
    case 'tri': return `<polygon points="0,${n(-hh + sw)} ${n(hw - sw)},${n(hh - i)} ${n(-hw + sw)},${n(hh - i)}" fill="${fl}" stroke="${col}" stroke-width="${n(sw)}" stroke-linejoin="round"/>`;
    case 'heart': {
      const X = v => n(v * (hw - i)), Y = v => n(v * (hh - i));
      return `<path d="M0 ${Y(1)} C${X(-0.35)} ${Y(0.7)} ${X(-1)} ${Y(0.25)} ${X(-1)} ${Y(-0.35)} C${X(-1)} ${Y(-0.85)} ${X(-0.45)} ${Y(-1.05)} 0 ${Y(-0.55)} ` +
        `C${X(0.45)} ${Y(-1.05)} ${X(1)} ${Y(-0.85)} ${X(1)} ${Y(-0.35)} C${X(1)} ${Y(0.25)} ${X(0.35)} ${Y(0.7)} 0 ${Y(1)} Z" fill="${fl}" stroke="${col}" stroke-width="${n(sw)}" stroke-linejoin="round"/>`;
    }
  }
  return '';
}
// קו חלק שעובר דרך הנקודות (Catmull-Rom לעקומות בזייה)
function smoothPath(pts, closed) {
  const m = pts.length;
  if (m < 2) return '';
  if (m === 2) return `M${n(pts[0][0])} ${n(pts[0][1])}L${n(pts[1][0])} ${n(pts[1][1])}`;
  const at = k => closed ? pts[(k + m) % m] : pts[Math.max(0, Math.min(m - 1, k))];
  let d = `M${n(pts[0][0])} ${n(pts[0][1])}`;
  const last = closed ? m : m - 1;
  for (let k = 0; k < last; k++) {
    const p0 = at(k - 1), p1 = at(k), p2 = at(k + 1), p3 = at(k + 2);
    d += `C${n(p1[0] + (p2[0] - p0[0]) / 6)} ${n(p1[1] + (p2[1] - p0[1]) / 6)} ${n(p2[0] - (p3[0] - p1[0]) / 6)} ${n(p2[1] - (p3[1] - p1[1]) / 6)} ${n(p2[0])} ${n(p2[1])}`;
  }
  return closed ? d + 'Z' : d;
}
function traceMarkup(it, w, h, sw, tagParts = false) {
  const ar = it.ar || 1, sx = w / 1000, sy = h / (1000 / ar);
  let out = '';
  for (const part of it.parts || []) {
    const col = P[it.c || part.c] || P.brown;
    let el;
    if (part.o) {
      const [cx, cy, r] = part.o.split(' ').map(Number);
      el = (stroke, wd) => `<ellipse cx="${n(cx * sx - w / 2)}" cy="${n(cy * sy - h / 2)}" rx="${n(r * sx)}" ry="${n(r * sy)}" fill="none" stroke="${stroke}" stroke-width="${n(wd)}"/>`;
    } else {
      const v = part.p.split(' ').map(Number), pts = [];
      for (let k = 0; k + 1 < v.length; k += 2) pts.push([v[k] * sx - w / 2, v[k + 1] * sy - h / 2]);
      const d = smoothPath(pts, !!part.z);
      el = (stroke, wd) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${n(wd)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    // בתצוגה המקדימה: כל קו אפשר לבחור (ולמחוק) בנגיעה, עם אזור נגיעה רחב
    out += tagParts ? `<g data-part="${part.k}">${el('transparent', sw * 5)}${el(col, sw)}</g>` : el(col, sw);
  }
  return out;
}
function itemSvg(W, H, it, tag) {
  const g = itemGeom(W, H, it), k = scaleOf(W, H);
  const sw = (it.sw || 6) * k;
  let inner = '';
  if (it.type === 'shape') inner = shapeMarkup(it.kind, g.w, g.h, sw, P[it.c] || P.brown, it.f && it.f !== 'none' ? P[it.f] : 'none');
  else if (it.type === 'trace') inner = traceMarkup(it, g.w, g.h, sw);
  else if (it.type === 'cut') {
    const src = typeof imageUrl === 'function' && imageUrl(it.img);
    if (src) inner = `<image href="${src}" x="${n(-g.w / 2)}" y="${n(-g.h / 2)}" width="${n(g.w)}" height="${n(g.h)}" preserveAspectRatio="none"/>`;
  }
  if (!inner && !tag) return '';
  if (tag) { const hh = Math.max(g.h, 30 * k); inner = `<rect x="${n(-g.w / 2)}" y="${n(-hh / 2)}" width="${n(g.w)}" height="${n(hh)}" fill="transparent"/>` + inner; }
  const tr = `translate(${n(g.cx)} ${n(g.cy)})` + (it.rot ? ` rotate(${n(it.rot)})` : '') + (it.fx ? ' scale(-1 1)' : '');
  return `<g${tag ? ` data-item="${it.id}"` : ''} transform="${tr}"${it.o != null && it.o < 1 ? ` opacity="${it.o}"` : ''}>${briWrap(it.bri, inner)}</g>`;
}
function itemsSvg(W, H, s, tag) {
  let out = '';
  for (const list of Object.values(s.items || {})) for (const it of list || []) out += itemSvg(W, H, it, tag);
  return out;
}

// ---------- המרת תמונה לקווים ועיגולים ----------
const Trace = (() => {
  async function load(src, max) {
    const img = new Image();
    img.src = src;
    await img.decode();
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(8, Math.round(img.naturalWidth * k)), h = Math.max(8, Math.round(img.naturalHeight * k));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    return { w, h, data: ctx.getImageData(0, 0, w, h).data, canvas: c };
  }
  function lum(data, w, h) {
    const L = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const a = data[i * 4 + 3] / 255;
      L[i] = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) * a + 255 * (1 - a);
    }
    return L;
  }
  function blur(src, w, h, r) {
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      let acc = 0;
      const row = y * w;
      for (let x = -r; x <= r; x++) acc += src[row + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        tmp[row + x] = acc / (2 * r + 1);
        acc += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        out[y * w + x] = acc / (2 * r + 1);
        acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
    return out;
  }
  // ציור ביד: הקווים הכהים ביחס לסביבה הקרובה (כך צל ותאורה לא מפריעים)
  function inkMask(L, w, h, detail) {
    const S = blur(L, w, h, 1);
    const mean = blur(S, w, h, Math.max(4, Math.round(Math.max(w, h) / 36)));
    // כמה כהה כל פיקסל ביחס לסביבה. הסף נקבע לפי התמונה עצמה, כך שגם עט חלש בצילום נתפס
    const dark = new Float32Array(w * h);
    let sum = 0, sum2 = 0;
    for (let i = 0; i < w * h; i++) { const v = Math.max(0, mean[i] - S[i]); dark[i] = v; sum += v; sum2 += v * v; }
    const avg = sum / (w * h), sd = Math.sqrt(Math.max(0, sum2 / (w * h) - avg * avg));
    // סף כפול: פיקסלים כהים בבירור מתחילים קו, וממשיכים ממנם אל פיקסלים כהים מעט (כך הקו לא נקטע)
    const hi = Math.max([8, 6, 5][detail], avg + [3.2, 2.6, 2][detail] * sd);
    const lo = Math.max([3.5, 2.8, 2.2][detail], avg + [1.2, 0.8, 0.5][detail] * sd);
    const m = new Uint8Array(w * h), stack = [];
    for (let i = 0; i < w * h; i++) if (dark[i] > hi) { m[i] = 1; stack.push(i); }
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx;
        if (!m[j] && dark[j] > lo) { m[j] = 1; stack.push(j); }
      }
    }
    // סוגרים רווחים קטנים בקו (עט שנקטע בצילום)
    return close(m, w, h, Math.max(1, Math.round(Math.max(w, h) / 400)));
  }
  function dilate(m, w, h, r) {
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!m[y * w + x]) continue;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h && dx * dx + dy * dy <= r * r + r) out[yy * w + xx] = 1;
      }
    }
    return out;
  }
  function close(m, w, h, r) {
    const d = dilate(m, w, h, r);
    const inv = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) inv[i] = d[i] ? 0 : 1;
    const e = dilate(inv, w, h, r);
    for (let i = 0; i < w * h; i++) d[i] = e[i] ? 0 : 1;
    return d;
  }
  // תמונה: קווי מתאר (Canny פשוט)
  function edgeMask(L, w, h, detail) {
    const r = [3, 2, 1][detail];
    const B = blur(blur(L, w, h, r), w, h, r);
    const mag = new Float32Array(w * h), dir = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = B[i - w + 1] + 2 * B[i + 1] + B[i + w + 1] - B[i - w - 1] - 2 * B[i - 1] - B[i + w - 1];
      const gy = B[i + w - 1] + 2 * B[i + w] + B[i + w + 1] - B[i - w - 1] - 2 * B[i - w] - B[i - w + 1];
      mag[i] = Math.hypot(gx, gy);
      const a = (Math.atan2(gy, gx) * 180 / Math.PI + 180) % 180;
      dir[i] = a < 22.5 || a >= 157.5 ? 0 : a < 67.5 ? 1 : a < 112.5 ? 2 : 3;
    }
    const nms = new Float32Array(w * h), kept = [];
    const off = [[1, 0], [1, 1], [0, 1], [-1, 1]];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, v = mag[i];
      if (v < 4) continue;
      const [dx, dy] = off[dir[i]];
      if (v >= mag[i + dy * w + dx] && v >= mag[i - dy * w - dx]) { nms[i] = v; kept.push(v); }
    }
    if (!kept.length) return new Uint8Array(w * h);
    kept.sort((a, b) => a - b);
    const hi = kept[Math.floor(kept.length * [0.8, 0.66, 0.5][detail])], lo = hi * 0.45;
    const m = new Uint8Array(w * h), stack = [];
    for (let i = 0; i < w * h; i++) if (nms[i] >= hi) { m[i] = 1; stack.push(i); }
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx;
        if (!m[j] && nms[j] >= lo) { m[j] = 1; stack.push(j); }
      }
    }
    return m;
  }
  function removeSpecks(m, w, h, minArea) {
    const seen = new Uint8Array(w * h), stack = [], comp = [];
    for (let s = 0; s < w * h; s++) {
      if (!m[s] || seen[s]) continue;
      comp.length = 0; stack.push(s); seen[s] = 1;
      while (stack.length) {
        const i = stack.pop(); comp.push(i);
        const x = i % w, y = (i / w) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = yy * w + xx;
          if (m[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
        }
      }
      if (comp.length < minArea) for (const i of comp) m[i] = 0;
    }
  }
  // דילול (Zhang-Suen): כל קו נהיה ברוחב פיקסל אחד
  function thin(m, w, h) {
    for (let x = 0; x < w; x++) { m[x] = 0; m[(h - 1) * w + x] = 0; }
    for (let y = 0; y < h; y++) { m[y * w] = 0; m[y * w + w - 1] = 0; }
    let changed = true;
    const del = [];
    while (changed) {
      changed = false;
      for (let pass = 0; pass < 2; pass++) {
        del.length = 0;
        for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (!m[i]) continue;
          const p2 = m[i - w], p3 = m[i - w + 1], p4 = m[i + 1], p5 = m[i + w + 1], p6 = m[i + w], p7 = m[i + w - 1], p8 = m[i - 1], p9 = m[i - w - 1];
          const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (B < 2 || B > 6) continue;
          const A = (!p2 && p3) + (!p3 && p4) + (!p4 && p5) + (!p5 && p6) + (!p6 && p7) + (!p7 && p8) + (!p8 && p9) + (!p9 && p2);
          if (A !== 1) continue;
          if (pass === 0 ? (p2 * p4 * p6 || p4 * p6 * p8) : (p2 * p4 * p8 || p2 * p6 * p8)) continue;
          del.push(i);
        }
        if (del.length) { changed = true; for (const i of del) m[i] = 0; }
      }
    }
    // מדרגות: פיקסל שהשכנים שלו מחוברים זה לזה גם בלעדיו מיותר (אחרת כל מדרגה נראית כמו צומת והקו נקטע)
    const ring = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
    for (let pass = 0; pass < 2; pass++) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!m[i]) continue;
      const on = ring.map(([dx, dy]) => m[i + dy * w + dx]);
      const cnt = on.reduce((a, v) => a + v, 0);
      if (cnt < 2 || cnt > 6) continue;
      // רכיבים בתוך הטבעת: שכנים סמוכים בטבעת, וגם שני צדדים ישרים שפינה מפרידה ביניהם (למעלה וימינה)
      const lab = [0, 1, 2, 3, 4, 5, 6, 7];
      const find = k => (lab[k] === k ? k : (lab[k] = find(lab[k])));
      const join = (a, b) => { if (on[a] && on[b]) lab[find(a)] = find(b); };
      for (let k = 0; k < 8; k++) join(k, (k + 1) % 8);
      join(0, 2); join(2, 4); join(4, 6); join(6, 0);
      const roots = new Set();
      for (let k = 0; k < 8; k++) if (on[k]) roots.add(find(k));
      if (roots.size === 1) m[i] = 0;
    }
  }
  const NB = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  function walk(m, w, h) {
    const nbrs = i => {
      const x = i % w, y = (i / w) | 0, out = [];
      for (const [dx, dy] of NB) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h && m[yy * w + xx]) out.push(yy * w + xx);
      }
      return out;
    };
    const deg = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) if (m[i]) deg[i] = nbrs(i).length;
    const used = new Set(), key = (a, b) => (a < b ? a * w * h + b : b * w * h + a);
    const paths = [], seen = new Uint8Array(w * h);
    const follow = (start, next) => {
      const path = [start];
      let prev = start, cur = next;
      used.add(key(prev, cur));
      for (;;) {
        path.push(cur);
        seen[cur] = 1;
        if (deg[cur] !== 2 || cur === start) break;
        const nx = nbrs(cur).find(j => j !== prev && !used.has(key(cur, j)));
        if (nx == null) break;
        used.add(key(cur, nx));
        prev = cur; cur = nx;
      }
      return path;
    };
    for (let i = 0; i < w * h; i++) {
      if (!m[i] || deg[i] === 2) continue;
      seen[i] = 1;
      for (const j of nbrs(i)) if (!used.has(key(i, j))) paths.push({ px: follow(i, j), closed: false });
    }
    for (let i = 0; i < w * h; i++) {
      if (!m[i] || seen[i] || deg[i] !== 2) continue;
      seen[i] = 1;
      const j = nbrs(i)[0];
      const px = follow(i, j);
      if (px[px.length - 1] === i) px.pop();
      paths.push({ px, closed: true });
    }
    return paths.map(p => ({ pts: p.px.map(i => [i % w, (i / w) | 0]), closed: p.closed }));
  }
  function rdp(pts, eps) {
    if (pts.length < 3) return pts;
    const keep = new Uint8Array(pts.length);
    keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      const [ax, ay] = pts[a], [bx, by] = pts[b];
      const L = Math.hypot(bx - ax, by - ay) || 1;
      let best = -1, bi = -1;
      for (let k = a + 1; k < b; k++) {
        const d = Math.abs((bx - ax) * (ay - pts[k][1]) - (ax - pts[k][0]) * (by - ay)) / L;
        if (d > best) { best = d; bi = k; }
      }
      if (best > eps) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
    }
    return pts.filter((_, k) => keep[k]);
  }
  function soften(pts, closed) {
    if (pts.length < 5) return pts;
    const m = pts.length;
    return pts.map((p, k) => {
      if (!closed && (k === 0 || k === m - 1)) return p;
      const a = pts[(k - 1 + m) % m], b = pts[(k + 1) % m];
      return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
    });
  }
  const length = pts => pts.reduce((s, p, k) => (k ? s + Math.hypot(p[0] - pts[k - 1][0], p[1] - pts[k - 1][1]) : 0), 0);
  function circleOf(pts) {
    if (pts.length < 10) return null;
    let cx = 0, cy = 0;
    for (const p of pts) { cx += p[0]; cy += p[1]; }
    cx /= pts.length; cy /= pts.length;
    const ds = pts.map(p => Math.hypot(p[0] - cx, p[1] - cy));
    const r = ds.reduce((a, b) => a + b, 0) / ds.length;
    const sd = Math.sqrt(ds.reduce((a, b) => a + (b - r) ** 2, 0) / ds.length);
    return r > 3 && sd / r < 0.075 ? { cx, cy, r } : null;
  }
  function nearestRole(r, g, b) {
    let best = 'brown', bd = Infinity;
    for (const role of ['orange', 'rust', 'peach', 'brown', 'dark', 'sand']) {
      const hx = P[role];
      const d = (parseInt(hx.slice(1, 3), 16) - r) ** 2 + (parseInt(hx.slice(3, 5), 16) - g) ** 2 + (parseInt(hx.slice(5, 7), 16) - b) ** 2;
      if (d < bd) { bd = d; best = role; }
    }
    return best;
  }
  // { mode: 'lines' | 'edges', detail: 0..2, circles }
  async function vectorize(src, opt) {
    const { w, h, data } = await load(src, opt.mode === 'edges' ? 520 : 640);
    const L = lum(data, w, h);
    const m = opt.mode === 'edges' ? edgeMask(L, w, h, opt.detail) : inkMask(L, w, h, opt.detail);
    const k = Math.max(w, h) / 600;
    removeSpecks(m, w, h, Math.round([40, 22, 10][opt.detail] * k * k));
    thin(m, w, h);
    const minLen = [18, 10, 5][opt.detail] * k, eps = [1.5, 1.1, 0.8][opt.detail] * k;
    let paths = walk(m, w, h).filter(p => p.pts.length > 1);
    // צבע לכל קו, מהתמונה המקורית
    for (const p of paths) {
      let r = 0, g = 0, b = 0;
      for (const [x, y] of p.pts) { const i = (y * w + x) * 4; r += data[i]; g += data[i + 1]; b += data[i + 2]; }
      p.role = nearestRole(r / p.pts.length, g / p.pts.length, b / p.pts.length);
      const a = p.pts[0], z = p.pts[p.pts.length - 1];
      if (!p.closed && p.pts.length > 12 && Math.hypot(a[0] - z[0], a[1] - z[1]) < 2.5) p.closed = true;
    }
    paths = paths.filter(p => length(p.pts) >= minLen);
    const out = { w, h, paths: [], circles: [] };
    for (const p of paths) {
      const c = opt.circles && p.closed ? circleOf(p.pts) : null;
      if (c) { out.circles.push({ ...c, role: p.role }); continue; }
      out.paths.push({ pts: rdp(soften(soften(p.pts, p.closed), p.closed), eps), closed: p.closed, role: p.role, len: length(p.pts) });
    }
    // מגבלה על כמות הנקודות, כדי שהתבנית תישאר קלה: מוותרים על הקווים הקצרים
    out.paths.sort((a, b) => b.len - a.len);
    let total = 0;
    out.paths = out.paths.filter(p => (total += p.pts.length) <= 7000);
    return out;
  }
  // הופך את התוצאה לפריט בתבנית: קואורדינטות 0 עד 1000
  function toItem(res, removed = new Set()) {
    res = { paths: res.paths.filter((_, k) => !removed.has(k)), circles: res.circles.filter((_, k) => !removed.has(res.paths.length + k)),
      keys: [...res.paths.map((_, k) => k).filter(k => !removed.has(k)), ...res.circles.map((_, k) => res.paths.length + k).filter(k => !removed.has(k))] };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of res.paths) for (const [x, y] of p.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    for (const c of res.circles) { x0 = Math.min(x0, c.cx - c.r); y0 = Math.min(y0, c.cy - c.r); x1 = Math.max(x1, c.cx + c.r); y1 = Math.max(y1, c.cy + c.r); }
    if (!isFinite(x0)) return null;
    const pad = 3;
    x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
    const bw = x1 - x0, bh = y1 - y0, s = 1000 / bw;
    const parts = [
      ...res.paths.map(p => ({ c: p.role, p: p.pts.map(([x, y]) => `${Math.round((x - x0) * s)} ${Math.round((y - y0) * s)}`).join(' '), ...(p.closed ? { z: 1 } : {}) })),
      ...res.circles.map(c => ({ c: c.role, o: `${Math.round((c.cx - x0) * s)} ${Math.round((c.cy - y0) * s)} ${Math.round(c.r * s)}` })),
    ];
    parts.forEach((p, i) => Object.defineProperty(p, 'k', { value: res.keys[i], enumerable: false })); // לא נשמר
    return { type: 'trace', parts, ar: Math.round(bw / bh * 1000) / 1000 };
  }
  // גזירת אובייקט: מסירים את הרקע שנוגע בשולי התמונה (וגם אזורים שנגעו בהם), לפי דמיון צבע
  async function cutout(src, { tol = 1, erase = [], whole = false }) {
    const { w, h, data, canvas } = await load(src, 900);
    const T = [26, 42, 64][tol];
    const bg = new Uint8Array(w * h);
    if (!whole) {
      const seedCol = new Int32Array(w * h).fill(-1), stack = [];
      const dist = (i, j) => Math.abs(data[i * 4] - data[j * 4]) + Math.abs(data[i * 4 + 1] - data[j * 4 + 1]) + Math.abs(data[i * 4 + 2] - data[j * 4 + 2]);
      const seed = i => { if (!bg[i]) { bg[i] = 1; seedCol[i] = i; stack.push(i); } };
      for (let i = 0; i < w * h; i++) if (data[i * 4 + 3] < 24) bg[i] = 1;
      for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
      for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
      for (const [fx, fy] of erase) { const i = Math.min(h - 1, Math.round(fy * h)) * w + Math.min(w - 1, Math.round(fx * w)); bg[i] = 0; seed(i); }
      while (stack.length) {
        const i = stack.pop(), x = i % w, y = (i / w) | 0, s0 = seedCol[i] < 0 ? i : seedCol[i];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = yy * w + xx;
          if (bg[j]) continue;
          if (data[j * 4 + 3] < 24 || (dist(i, j) < T * 0.6 && dist(s0, j) < T * 1.6)) { bg[j] = 1; seedCol[j] = s0; stack.push(j); }
        }
      }
      // משאירים רק חלקים משמעותיים
      const fg = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) fg[i] = bg[i] ? 0 : 1;
      removeSpecks(fg, w, h, Math.round(w * h * 0.002));
      for (let i = 0; i < w * h; i++) bg[i] = fg[i] ? 0 : 1;
    }
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!bg[y * w + x]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    if (x1 < 0) return null;
    const ctx = canvas.getContext('2d');
    const im = ctx.getImageData(0, 0, w, h);
    // קצה רך: השקיפות מטושטשת מעט סביב קו הגזירה
    const fgv = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) fgv[i] = bg[i] ? 0 : 255;
    const soft = blur(fgv, w, h, 1);
    for (let i = 0; i < w * h; i++) im.data[i * 4 + 3] = Math.min(im.data[i * 4 + 3], bg[i] ? 0 : Math.round(soft[i]));
    ctx.putImageData(im, 0, 0);
    const out = document.createElement('canvas');
    out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
    out.getContext('2d').drawImage(canvas, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    out.box = { x0: x0 / w, y0: y0 / h, w: out.width / w, h: out.height / h }; // איפה הגזירה בתוך התמונה המלאה
    return out;
  }
  return { vectorize, toItem, cutout };
})();

// ---------- העורך ----------
let studio = null;
const STUDIO_SIZES = [['', 'כמו הכרטיס'], ['a6', 'לאורך'], ['a6l', 'לרוחב'], ['sq', 'מרובע'], ['bc', 'כרטיס ביקור']];
const newItemId = () => 'it' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const sdDoc = () => (studio.size ? { ...state, size: studio.size } : state);
const sdDims = () => sizeOf(sdDoc());
const sdItems = () => studio.d.items;
const sdItem = () => studio.sel && studio.sel.type === 'item' ? sdItems().find(x => x.id === studio.sel.id) : null;
const sdSnap = () => JSON.stringify({ base: studio.d.base, rot: studio.d.rot, edits: studio.d.edits, items: studio.d.items });

function openStudio(d, opts = {}) {
  d.items = d.items || [];
  d.edits = d.edits || {};
  d.base = d.base || '';
  studio = { d, sel: null, tab: opts.tab || 'shapes', size: '', undo: [], redo: [], start: null, pic: null, guides: [] };
  studio.start = sdSnap();
  let el = document.getElementById('studio');
  if (!el) {
    el = document.createElement('div');
    el.id = 'studio';
    el.className = 'studio';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'עורך התבניות');
    document.body.appendChild(el);
  }
  el.innerHTML = `
    <div class="sd-top">
      <button class="sd-icon" data-a="close" aria-label="סגירה" title="סגירה">✕</button>
      <input id="tplName" class="name-input sd-name" type="text" placeholder="שם התבנית" value="${escapeXml(d.name || '')}">
      <div class="sd-hist"><button class="sd-icon" data-a="undo" aria-label="ביטול" title="ביטול (Ctrl+Z)">↶</button><button class="sd-icon" data-a="redo" aria-label="חזרה" title="חזרה (Ctrl+Y)">↷</button></div>
      <button class="btn btn-main" id="tplSave">שמירה</button>
    </div>
    <div class="sd-body">
      <div class="sd-canvas">
        <div class="sd-stage" id="tplCard"><div class="sd-svg"></div><div class="sd-over"></div></div>
        <div class="sd-sizes"></div>
      </div>
      <div class="sd-panel tpl-editor"></div>
    </div>
    <input type="file" accept="image/*" class="sd-file" hidden>`;
  el.hidden = false;
  document.body.classList.add('studio-open');
  el.querySelector('#tplName').oninput = e => (d.name = e.target.value);
  el.querySelector('#tplSave').onclick = studioSave;
  el.querySelector('[data-a=close]').onclick = () => studioClose();
  el.querySelector('[data-a=undo]').onclick = studioUndo;
  el.querySelector('[data-a=redo]').onclick = studioRedo;
  el.querySelector('.sd-file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) studioPickFile(f); };
  wireStage(el.querySelector('#tplCard'));
  history.pushState({ view: currentView, studio: true }, '', location.hash);
  studioRender();
  el.animate && el.animate([{ opacity: 0, transform: 'scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
}
function studioHide() {
  const el = document.getElementById('studio');
  if (el) { el.hidden = true; el.innerHTML = ''; }
  document.body.classList.remove('studio-open');
  studio = null;
  tplDraft = null;
  if (currentView === 'settings') buildSettingsPage();
}
// סגירה: אם יש שינויים שלא נשמרו, שואלים קודם
function studioClose(fromPop = false) {
  if (!studio) return;
  const done = () => {
    if (!fromPop && history.state && history.state.studio) { studio.leaving = true; history.back(); }
    studioHide();
  };
  if (sdSnap() === studio.start) return done();
  if (fromPop) history.pushState({ view: currentView, studio: true }, '', location.hash);
  confirmThen({ title: 'לצאת בלי לשמור?', text: 'השינויים בתבנית לא נשמרו, והם ילכו לאיבוד.', ok: 'לצאת בלי לשמור', danger: true }, done);
}
addEventListener('popstate', e => {
  if (!studio || (e.state && e.state.studio)) return;
  if (studio.leaving) return;
  studioClose(true);
});
function studioSave() {
  if (!tplHasContent(studio.d)) {
    toast('התבנית עדיין ריקה. מוסיפים צורה, ציור או תמונה, ואז שומרים', 4000);
    return;
  }
  const t = saveMyTemplate(studio.d);
  studio.start = sdSnap();
  toast(`התבנית "${t.name}" נשמרה. היא ראשונה בשורת התבניות בשלב "עיצוב"`, 4500);
  if (history.state && history.state.studio) { studio.leaving = true; history.back(); }
  studioHide();
}

// ---------- ביטול וחזרה בעורך ----------
function sdRecord(before) {
  if (before === sdSnap()) return;
  studio.undo.push(before);
  if (studio.undo.length > 80) studio.undo.shift();
  studio.redo = [];
}
function sdChange(fn, rerenderPanel = true) {
  const before = sdSnap();
  fn();
  sdRecord(before);
  studioRender(rerenderPanel);
}
function sdRestore(snapStr) {
  const v = JSON.parse(snapStr);
  Object.assign(studio.d, v);
  if (studio.sel && studio.sel.type === 'item' && !sdItem()) studio.sel = null;
  studioRender();
}
function studioUndo() { if (!studio.undo.length) return; studio.redo.push(sdSnap()); sdRestore(studio.undo.pop()); }
function studioRedo() { if (!studio.redo.length) return; studio.undo.push(sdSnap()); sdRestore(studio.redo.pop()); }

// ---------- ציור העורך ----------
function studioRender(withPanel = true) {
  if (!studio) return;
  const el = document.getElementById('studio');
  const d = studio.d, doc = sdDoc();
  const sel = studio.sel;
  const svg = cardSvg(doc, tplSide(d), { mark: false, withText: false, rounded: true, tagShapes: true, selShape: sel && sel.type === 'base' ? { lid: d.base, i: sel.i } : null });
  el.querySelector('.sd-svg').innerHTML = svg;
  fitStage();
  drawSelection();
  el.querySelector('[data-a=undo]').disabled = !studio.undo.length;
  el.querySelector('[data-a=redo]').disabled = !studio.redo.length;
  el.querySelector('.sd-sizes').innerHTML = STUDIO_SIZES.map(([id, l]) => `<button class="chip${studio.size === id ? ' active' : ''}" data-size="${id}">${l}</button>`).join('');
  el.querySelectorAll('[data-size]').forEach(b => (b.onclick = () => { studio.size = b.dataset.size; studioRender(false); }));
  if (withPanel) renderPanel();
}
function fitStage() {
  const el = document.getElementById('studio');
  const box = el.querySelector('.sd-canvas'), stage = el.querySelector('#tplCard');
  const { w: W, h: H } = sdDims();
  const aw = Math.max(120, box.clientWidth - 28), ah = Math.max(120, box.clientHeight - 64);
  const k = Math.min(aw / W, ah / H);
  stage.style.width = Math.round(W * k) + 'px';
  stage.style.height = Math.round(H * k) + 'px';
}
addEventListener('resize', () => { if (studio) { fitStage(); drawSelection(); } });
// ממדי הכרטיס על המסך: כמה יחידות כרטיס בפיקסל אחד
function stageScale() {
  const svg = document.querySelector('#tplCard svg');
  const r = svg.getBoundingClientRect(), { w: W } = sdDims();
  return { r, k: W / r.width };
}
function toCardPt(e) {
  const { r, k } = stageScale();
  return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k };
}
function drawSelection() {
  const over = document.querySelector('#studio .sd-over');
  if (!over) return;
  const it = sdItem();
  let html = studio.guides.map(g => g.x != null
    ? `<i class="sd-guide v" style="left:${g.x}px"></i>` : `<i class="sd-guide h" style="top:${g.y}px"></i>`).join('');
  if (it) {
    const { w: W, h: H } = sdDims(), { k } = stageScale(), g = itemGeom(W, H, it);
    const lockRatio = it.type !== 'shape' || ['circle', 'dot', 'ring', 'target', 'rays', 'heart'].includes(it.kind);
    html += `<div class="sd-box" style="left:${(g.cx - g.w / 2) / k}px;top:${(g.cy - g.h / 2) / k}px;width:${g.w / k}px;height:${g.h / k}px;transform:rotate(${it.rot || 0}deg)">
      ${['nw', 'ne', 'sw', 'se'].map(c => `<b class="sd-h c ${c}" data-h="${c}"></b>`).join('')}
      ${lockRatio ? '' : ['n', 's', 'e', 'w'].map(c => `<b class="sd-h e ${c}" data-h="${c}"></b>`).join('')}
      <b class="sd-h rot" data-h="rot" title="סיבוב"></b>
      ${studio.angle != null ? `<span class="sd-angle">${Math.round(studio.angle)}°</span>` : ''}
    </div>`;
  }
  over.innerHTML = html;
}

// ---------- גרירה, שינוי גודל, סיבוב והצמדה ----------
function itemAabb(W, H, it) {
  const g = itemGeom(W, H, it), a = (it.rot || 0) * Math.PI / 180;
  const hw = Math.abs(g.w / 2 * Math.cos(a)) + Math.abs(g.h / 2 * Math.sin(a));
  const hh = Math.abs(g.w / 2 * Math.sin(a)) + Math.abs(g.h / 2 * Math.cos(a));
  return { cx: g.cx, cy: g.cy, hw, hh };
}
// מצמיד את מרכז הפריט או את הקצוות שלו לאמצע הכרטיס, לקצוות שלו ולפריטים האחרים
function snapMove(it, cx, cy, k) {
  const { w: W, h: H } = sdDims();
  const me = itemAabb(W, H, { ...it, x: cx / W, y: cy / H });
  const tx = [0, W / 2, W], ty = [0, H / 2, H];
  for (const o of sdItems()) {
    if (o.id === it.id) continue;
    const b = itemAabb(W, H, o);
    tx.push(b.cx - b.hw, b.cx, b.cx + b.hw);
    ty.push(b.cy - b.hh, b.cy, b.cy + b.hh);
  }
  const thr = 8 * k, guides = [];
  const best = (vals, targets) => {
    let bd = thr, bt = null, off = 0;
    for (const [v, o] of vals) for (const t of targets) if (Math.abs(t - v) < bd) { bd = Math.abs(t - v); bt = t; off = t - v; }
    return { off, t: bt };
  };
  const sx = best([[me.cx - me.hw], [me.cx], [me.cx + me.hw]], tx), sy = best([[me.cy - me.hh], [me.cy], [me.cy + me.hh]], ty);
  if (sx.t != null) guides.push({ x: sx.t / k });
  if (sy.t != null) guides.push({ y: sy.t / k });
  return { cx: cx + sx.off, cy: cy + sy.off, guides };
}
function wireStage(stage) {
  let g = null;
  stage.onpointerdown = e => {
    if (e.button > 0) return;
    const d = studio.d, { w: W, h: H } = sdDims(), { k } = stageScale();
    const p = toCardPt(e);
    const handle = e.target.closest('[data-h]');
    const it0 = sdItem();
    if (handle && it0) {
      e.preventDefault();
      g = { mode: handle.dataset.h, it: it0, before: sdSnap(), orig: { ...it0 }, p0: p, k };
      stage.setPointerCapture(e.pointerId);
      return;
    }
    const hitItem = e.target.closest('[data-item]');
    if (hitItem) {
      e.preventDefault();
      const it = sdItems().find(x => x.id === hitItem.dataset.item);
      const changedSel = !studio.sel || studio.sel.id !== it.id;
      studio.sel = { type: 'item', id: it.id };
      g = { mode: 'move', it, before: sdSnap(), orig: { ...it }, p0: p, k, moved: false };
      stage.setPointerCapture(e.pointerId);
      if (changedSel) studioRender();
      return;
    }
    const hitShape = e.target.closest('[data-s]');
    if (hitShape) {
      e.preventDefault();
      const i = Number(hitShape.dataset.s.split(':')[1]);
      studio.sel = { type: 'base', i };
      g = { mode: 'base', i, before: sdSnap(), p0: p, k, moved: false, els: stage.querySelectorAll(`[data-s="${hitShape.dataset.s}"]`) };
      g.els.forEach(el => (el.dataset.t0 = el.getAttribute('transform') || ''));
      stage.setPointerCapture(e.pointerId);
      return;
    }
    if (studio.sel) { studio.sel = null; studioRender(); }
  };
  let raf = 0;
  stage.onpointermove = e => {
    if (!g) return;
    const { w: W, h: H } = sdDims();
    const p = toCardPt(e), dx = p.x - g.p0.x, dy = p.y - g.p0.y;
    if (!g.moved && Math.hypot(dx, dy) / g.k < 4 && (g.mode === 'move' || g.mode === 'base')) return;
    g.moved = true;
    const S = Math.min(W, H), it = g.it, o = g.orig;
    if (g.mode === 'base') {
      const [lx, ly] = toLayerDelta(studio.d.rot || 0, dx, dy);
      g.els.forEach(el => el.setAttribute('transform', `translate(${n(lx)} ${n(ly)}) ${el.dataset.t0}`));
      return;
    }
    if (g.mode === 'move') {
      let cx = o.x * W + dx, cy = o.y * H + dy, guides = [];
      if (!e.altKey) ({ cx, cy, guides } = snapMove(it, cx, cy, g.k));
      it.x = cx / W; it.y = cy / H;
      studio.guides = guides;
    } else if (g.mode === 'rot') {
      const c = { x: o.x * W, y: o.y * H };
      let a = Math.atan2(p.y - c.y, p.x - c.x) * 180 / Math.PI + 90;
      a = ((a % 360) + 360) % 360;
      if (!e.shiftKey) { const s = Math.round(a / 15) * 15; if (Math.abs(s - a) < 5) a = s % 360; }
      it.rot = Math.round(a * 10) / 10;
      studio.angle = it.rot;
    } else {
      // שינוי גודל: הפינה או הצלע שמול הידית נשארות במקום
      const a = (o.rot || 0) * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
      const c0 = { x: o.x * W, y: o.y * H };
      const lx = (p.x - c0.x) * cos + (p.y - c0.y) * sin, ly = -(p.x - c0.x) * sin + (p.y - c0.y) * cos;
      const w0 = o.w * S, h0 = o.h * S, m = g.mode;
      const sx = m.includes('e') ? 1 : m.includes('w') ? -1 : 0, sy = m.includes('s') ? 1 : m.includes('n') ? -1 : 0;
      let w = w0, h = h0;
      if (sx) w = Math.max(12, sx * lx + w0 / 2);
      if (sy) h = Math.max(12, sy * ly + h0 / 2);
      if (sx && sy) { const f = Math.max(w / w0, h / h0); w = w0 * f; h = h0 * f; }
      const fx = -sx * w0 / 2, fy = -sy * h0 / 2; // הנקודה הקבועה, ביחידות מקומיות של המצב ההתחלתי
      const ncx = fx + sx * w / 2, ncy = fy + sy * h / 2;
      it.w = w / S; it.h = h / S;
      it.x = (c0.x + ncx * cos - ncy * sin) / W;
      it.y = (c0.y + ncx * sin + ncy * cos) / H;
    }
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => studioRender(false));
  };
  stage.onpointerup = stage.onpointercancel = e => {
    if (!g) return;
    const cur = g; g = null;
    studio.guides = []; studio.angle = null;
    if (cur.mode === 'base') {
      if (cur.moved && e.type === 'pointerup') {
        const p = toCardPt(e);
        const [lx, ly] = toLayerDelta(studio.d.rot || 0, p.x - cur.p0.x, p.y - cur.p0.y);
        const ed = studio.d.edits[cur.i] = studio.d.edits[cur.i] || {};
        ed.dx = (ed.dx || 0) + lx;
        ed.dy = (ed.dy || 0) + ly;
      }
    } else if (e.type === 'pointercancel') Object.assign(cur.it, cur.orig);
    sdRecord(cur.before);
    studioRender();
  };
  stage.ondblclick = e => {
    const hit = e.target.closest('[data-item]');
    if (hit) { studio.sel = { type: 'item', id: hit.dataset.item }; studio.tab = 'props'; studioRender(); }
  };
}
document.addEventListener('keydown', e => {
  if (!studio || document.getElementById('dialog')?.hidden === false) return;
  if (e.target.closest && e.target.closest('input, textarea')) return;
  const it = sdItem(), mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); studioUndo(); return; }
  if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); studioRedo(); return; }
  if (e.key === 'Escape') { e.preventDefault(); if (studio.sel) { studio.sel = null; studioRender(); } else studioClose(); return; }
  if (!it) return;
  if (mod && k === 'd') { e.preventDefault(); itemAction('dup'); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); itemAction('del'); return; }
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (arrows[e.key]) {
    e.preventDefault();
    const { w: W, h: H } = sdDims(), step = e.shiftKey ? 20 : 4;
    sdChange(() => { it.x += arrows[e.key][0] * step / W; it.y += arrows[e.key][1] * step / H; }, false);
  }
});

// ---------- פעולות על פריט ----------
function addItem(it) {
  const { w: W, h: H } = sdDims(), S = Math.min(W, H);
  // כל פריט חדש זז קצת, כדי שלא יסתיר בדיוק את הקודם
  const off = (sdItems().length % 5) * 0.025;
  const full = { id: newItemId(), x: 0.5 + off, y: 0.5 + off, rot: 0, ...it };
  // לא גדול מהכרטיס
  const f = Math.min(1, (W * 0.86) / (full.w * S), (H * 0.86) / (full.h * S));
  full.w *= f; full.h *= f;
  sdChange(() => { sdItems().push(full); studio.sel = { type: 'item', id: full.id }; });
}
function addShape(kind) {
  const sk = SHAPE_KINDS[kind];
  addItem({ type: 'shape', kind, w: sk.w, h: sk.h, c: sk.solid ? 'orange' : 'brown', sw: 6 });
}
function itemAction(a) {
  const it = sdItem();
  if (!it) return;
  const list = sdItems(), i = list.indexOf(it);
  sdChange(() => {
    if (a === 'del') { list.splice(i, 1); studio.sel = null; }
    if (a === 'dup') { const c = { ...structuredClone(it), id: newItemId(), x: it.x + 0.04, y: it.y + 0.04 }; list.splice(i + 1, 0, c); studio.sel = { type: 'item', id: c.id }; }
    if (a === 'up' && i < list.length - 1) [list[i], list[i + 1]] = [list[i + 1], list[i]];
    if (a === 'down' && i > 0) [list[i], list[i - 1]] = [list[i - 1], list[i]];
    if (a === 'top') { list.splice(i, 1); list.push(it); }
    if (a === 'flip') it.fx = it.fx ? 0 : 1;
    if (a === 'rot90') it.rot = (Math.round((it.rot || 0) / 90) * 90 + 90) % 360;
    if (a === 'center') { it.x = 0.5; it.y = 0.5; }
    if (a === 'straight') it.rot = 0;
  });
}

// ---------- לוח הכלים ----------
const TABS = [['shapes', 'צורות'], ['image', 'מתמונה'], ['base', 'תבנית בסיס'], ['items', 'שכבות']];
function swatchRow(attr, cur, roles, withNone, multi) {
  const cols = paletteOf(state).colors;
  return `<div class="st-colors">${multi ? `<button class="st-swatch st-multi${!cur ? ' active' : ''}" ${attr}="" title="הצבעים מהתמונה" aria-label="הצבעים מהתמונה"></button>` : ''}` +
    roles.map(role => `<button class="st-swatch${cur === role ? ' active' : ''}" ${attr}="${role}" style="background:${cssFill(cols[role])}" title="${ROLE_NAMES[role]}" aria-label="${ROLE_NAMES[role]}"></button>`).join('') +
    (withNone ? `<button class="st-swatch st-none${!cur || cur === 'none' ? ' active' : ''}" ${attr}="none" title="בלי צבע" aria-label="בלי צבע"></button>` : '') + '</div>';
}
const chipRow = (attr, cur, opts) => `<div class="chips sd-chips">${opts.map(([v, l]) => `<button class="chip${String(cur) === String(v) ? ' active' : ''}" ${attr}="${v}">${l}</button>`).join('')}</div>`;
function shapeIcon(kind) {
  const it = { id: 'x', type: 'shape', kind, x: 0.5, y: 0.5, w: SHAPE_KINDS[kind].w * 1.6, h: SHAPE_KINDS[kind].h * 1.6, c: SHAPE_KINDS[kind].solid ? 'orange' : 'brown', sw: 9 };
  const f = Math.min(1, 0.86 / it.w, 0.86 / it.h); it.w *= f; it.h *= f;
  return applyPalette(state, `<svg viewBox="0 0 1000 1000" aria-hidden="true">${itemSvg(1000, 1000, it, false)}</svg>`);
}
function renderPanel() {
  const panel = document.querySelector('#studio .sd-panel');
  const d = studio.d, it = sdItem(), sel = studio.sel;
  let html = '';
  if (it) {
    const title = it.type === 'shape' ? SHAPE_KINDS[it.kind].name : it.type === 'trace' ? 'קווים מתמונה' : 'אובייקט מתמונה';
    const sk = it.type === 'shape' ? SHAPE_KINDS[it.kind] : {};
    const fillable = it.type === 'shape' && (sk.closed || ['ring', 'target', 'rays'].includes(it.kind));
    html += `<div class="sd-sec"><div class="sd-title"><span>${title}</span><button class="btn btn-small btn-light" data-a="deselect">סיום</button></div>`;
    if (it.type !== 'cut') {
      html += `<div class="label-line">${it.type === 'shape' && sk.solid ? 'צבע' : 'צבע הקו'}</div>` + swatchRow('data-c', it.c, ITEM_ROLES, false, it.type === 'trace');
      if (fillable) html += `<div class="label-line">מילוי</div>` + swatchRow('data-f', it.f, ITEM_ROLES, true);
      if (!sk.solid) html += `<div class="label-line">עובי הקו</div>` + chipRow('data-sw', SW_STEPS.reduce((b, s) => Math.abs(s[0] - (it.sw || 6)) < Math.abs(b - (it.sw || 6)) ? s[0] : b, 6), SW_STEPS);
    }
    html += `<div class="label-line">שקיפות</div>` + chipRow('data-o', it.o ?? 1, OPACITY_STEPS);
    html += `<div class="label-line">בהירות</div>` + chipRow('data-bri', BRI_STEPS.reduce((b, s) => Math.abs(s[0] - briOf(it.bri)) < Math.abs(b - briOf(it.bri)) ? s[0] : b, 0), BRI_STEPS);
    html += `<div class="label-line">סידור</div><div class="st-actions">
      <button class="btn btn-small btn-light" data-ia="dup">שכפול</button>
      <button class="btn btn-small btn-light" data-ia="up">קדימה</button>
      <button class="btn btn-small btn-light" data-ia="down">אחורה</button>
      <button class="btn btn-small btn-light" data-ia="flip">היפוך</button>
      <button class="btn btn-small btn-light" data-ia="rot90">↻ 90°</button>
      ${it.rot ? '<button class="btn btn-small btn-light" data-ia="straight">ישר</button>' : ''}
      <button class="btn btn-small btn-light" data-ia="center">למרכז</button>
      <button class="btn btn-small btn-danger" data-ia="del">מחיקה</button></div>
      <p class="hint-small">גוררים כדי להזיז (הפריט נצמד לאמצע ולקצוות), מושכים בפינות כדי לשנות גודל ובעיגול למעלה כדי לסובב. במחשב: חצים להזזה, Delete למחיקה.</p></div>`;
  } else if (sel && sel.type === 'base') {
    const e = d.edits[sel.i] || {};
    const cols = paletteOf(state).colors;
    html += `<div class="sd-sec"><div class="sd-title"><span>צורה מהתבנית</span><button class="btn btn-small btn-light" data-a="deselect">סיום</button></div>
      <div class="label-line">צבע לצורה</div><div class="st-colors">${Object.keys(PALETTE).map(role =>
        `<button class="st-swatch${e.c === role ? ' active' : ''}" data-c="${role}" data-bc="${role}" style="background:${cssFill(cols[role])}" title="${ROLE_NAMES[role]}" aria-label="${ROLE_NAMES[role]}"></button>`).join('')}
        <button class="st-swatch st-none${e.c === 'none' ? ' active' : ''}" data-c="none" data-bc="none" title="בלי צבע" aria-label="בלי צבע"></button></div>
      <div class="st-actions"><button class="btn btn-small btn-light" data-a="resetShape">איפוס הצורה</button></div>
      <p class="hint-small">גוררים את הצורה כדי להזיז אותה. התבנית המוכנה עצמה לא משתנה.</p></div>`;
  } else {
    if (studio.tab === 'props') studio.tab = 'shapes';
    html += `<div class="sd-tabs">${TABS.map(([id, l]) => `<button class="sd-tab${studio.tab === id ? ' active' : ''}" data-tab="${id}">${l}</button>`).join('')}</div><div class="sd-sec">`;
    if (studio.tab === 'shapes') {
      html += `<p class="hint-small">נוגעים בצורה כדי להוסיף אותה, ואז גוררים, מגדילים ומסובבים על הכרטיס.</p>
        <div class="sd-shapes">${Object.keys(SHAPE_KINDS).map(kd => `<button class="sd-shape" data-shape="${kd}" title="${SHAPE_KINDS[kd].name}">${shapeIcon(kd)}<span>${SHAPE_KINDS[kd].name}</span></button>`).join('')}</div>`;
    } else if (studio.tab === 'image') html += picPanel();
    else if (studio.tab === 'base') {
      const tile = (id, name) => `<button class="tpl tpl-pick${d.base === id ? ' active' : ''}" data-base="${id}"><div class="thumb">${tplPreviewSvg({ base: id, rot: 0, edits: {} })}</div><span>${escapeXml(name)}</span></button>`;
      html += `<p class="hint-small">התבנית שמתחת לצורות שלכם. התבנית המוכנה לא משתנה: נוגעים בצורה שלה בכרטיס כדי לצבוע או להזיז אותה.</p>
        <div class="st-actions">${d.base ? '<button class="btn btn-small btn-light" data-a="rotate">↻ סיבוב התבנית</button>' : ''}${Object.keys(d.edits).length ? '<button class="btn btn-small btn-light" data-a="resetAll">ביטול השינויים בתבנית</button>' : ''}</div>
        <div class="tpl-pick-grid sd-bases">${tile('', 'דף ריק')}${LAYERS.map(l => tile(l.id, l.name)).join('')}</div>`;
    } else if (studio.tab === 'items') {
      const list = sdItems().slice().reverse();
      html += list.length ? `<p class="hint-small">העליון ברשימה מצויר מעל כולם. נוגעים כדי לבחור.</p><div class="sd-list">${list.map(o =>
        `<button class="sd-row" data-pick="${o.id}"><span class="sd-mini">${miniSvg(o)}</span><span>${o.type === 'shape' ? SHAPE_KINDS[o.kind].name : o.type === 'trace' ? 'קווים מתמונה' : 'אובייקט מתמונה'}</span></button>`).join('')}</div>`
        : '<p class="empty small">עוד אין צורות. מוסיפים מ"צורות" או מ"מתמונה".</p>';
    }
    html += '</div>';
  }
  panel.innerHTML = html;
  wirePanel(panel);
}
function miniSvg(o) {
  const it = { ...o, x: 0.5, y: 0.5, rot: 0 };
  const f = 0.86 / Math.max(it.w, it.h); it.w *= f; it.h *= f;
  return applyPalette(state, `<svg viewBox="0 0 1000 1000" aria-hidden="true">${itemSvg(1000, 1000, it, false)}</svg>`);
}
function wirePanel(panel) {
  const d = studio.d, it = sdItem();
  const on = (sel, fn) => panel.querySelectorAll(sel).forEach(b => (b.onclick = () => fn(b)));
  on('[data-tab]', b => { studio.tab = b.dataset.tab; renderPanel(); });
  on('[data-shape]', b => addShape(b.dataset.shape));
  on('[data-a=deselect]', () => { studio.sel = null; studioRender(); });
  on('[data-ia]', b => itemAction(b.dataset.ia));
  on('[data-pick]', b => { studio.sel = { type: 'item', id: b.dataset.pick }; studioRender(); });
  if (it) {
    on('[data-c]', b => sdChange(() => { it.c = b.dataset.c || undefined; if (!it.c) delete it.c; }));
    on('[data-f]', b => sdChange(() => { it.f = b.dataset.f; if (it.f === 'none') delete it.f; }));
    on('[data-sw]', b => sdChange(() => (it.sw = Number(b.dataset.sw))));
    on('[data-o]', b => sdChange(() => { const o = Number(b.dataset.o); if (o >= 1) delete it.o; else it.o = o; }));
    on('[data-bri]', b => sdChange(() => { const v = briOf(b.dataset.bri); if (!v) delete it.bri; else it.bri = v; }));
  }
  on('[data-bc]', b => sdChange(() => { const e = d.edits[studio.sel.i] = d.edits[studio.sel.i] || {}; e.c = b.dataset.bc; }));
  on('[data-a=resetShape]', () => sdChange(() => delete d.edits[studio.sel.i]));
  on('[data-a=rotate]', () => sdChange(() => (d.rot = ((d.rot || 0) + 90) % 360)));
  on('[data-a=resetAll]', () => sdChange(() => (d.edits = {})));
  on('.sd-bases [data-base]', b => {
    if (b.dataset.base === d.base) return;
    sdChange(() => { d.base = b.dataset.base; d.edits = {}; d.rot = 0; });
  });
  if (studio.tab === 'image' && !it) wirePicPanel(panel);
}

// ---------- מתמונה: המרה לקווים או גזירה ----------
// [קבוצה, שם, המצבים שבה]
const PIC_GROUPS = [['lines', 'קווים ועיגולים', ['lines', 'edges']], ['cut', 'גזירת אובייקט', ['smart', 'cut']], ['whole', 'התמונה כמו שהיא', ['whole']]];
function picPanel() {
  const pic = studio.pic;
  if (!pic) {
    const lib = typeof images !== 'undefined' ? images : [];
    return `<p class="hint-small">מעלים ציור (גם צילום של ציור ביד) או תמונה. אפשר להפוך אותם לקווים ועיגולים בסגנון האתר, או לגזור מהם אובייקט.</p>
      <button class="btn btn-main set-wide" data-a="file">+ בחירת תמונה</button>
      ${lib.length ? `<div class="label-line">או מהתמונות שלי</div><div class="sd-lib">${lib.map(im => `<button class="sd-libimg" data-img="${im.id}"><img src="${im.url}" alt=""></button>`).join('')}</div>` : ''}`;
  }
  const isCut = pic.mode === 'cut' || pic.mode === 'whole' || pic.mode === 'smart';
  const group = PIC_GROUPS.find(g => g[2].includes(pic.mode)) || PIC_GROUPS[0];
  // שלוש בחירות פשוטות, ובחירת משנה רק כשיש
  let html = `<div class="label-line">מה לעשות עם התמונה?</div>${chipRow('data-group', group[0], PIC_GROUPS.map(g => [g[0], g[1]]))}`;
  if (group[0] === 'lines') html += chipRow('data-mode', pic.mode, [['lines', 'זה ציור ביד'], ['edges', 'זה צילום']]);
  if (group[0] === 'cut') html += chipRow('data-mode', pic.mode, [['smart', 'גזירה אוטומטית'], ['cut', 'לפי צבע הרקע']]);
  // התוצאה והכפתור מיד אחרי הבחירה, כדי שלא יצטרכו לגלול כדי למצוא אותם
  html += `<div class="sd-preview${isCut ? ' checker' : ''}${pic.busy ? ' busy' : ''}" data-a="previewTap">${pic.preview || ''}${pic.busy ? `<span class="sd-busy">${pic.busyText || 'ממיר...'}</span>` : ''}</div>
    ${pic.error ? `<p class="hint-small sd-err">${pic.error}</p>` : ''}
    <div class="st-actions"><button class="btn btn-main" data-a="addPic"${pic.ready ? '' : ' disabled'}>הוספה לתבנית</button>
    <button class="btn btn-small btn-light" data-a="otherPic">תמונה אחרת</button></div>`;
  if (pic.mode === 'lines' || pic.mode === 'edges') {
    html += `<p class="hint-small">נכנס קו מיותר (למשל קצה הדף)? נוגעים בו בתוצאה, והוא נמחק.</p>`;
    if (pic.removed && pic.removed.length) html += `<div class="st-actions"><button class="btn btn-small btn-light" data-a="unremove">החזרת הקו שנמחק</button></div>`;
    html += `<div class="label-line">כמה פרטים</div>` + chipRow('data-detail', pic.detail, [[0, 'מעט'], [1, 'בינוני'], [2, 'הרבה']]);
    html += `<button class="sd-more${studio.more ? ' open' : ''}" data-a="more" aria-expanded="${!!studio.more}">עוד אפשרויות</button>`;
    if (studio.more) {
      html += `<div class="label-line">צבעים</div>` + chipRow('data-colors', pic.colors ? 1 : 0, [[0, 'צבע אחד'], [1, 'צבעים מהתמונה']]);
      html += `<div class="label-line">עיגולים</div>` + chipRow('data-circles', pic.circles ? 1 : 0, [[1, 'ליישר לעיגולים מדויקים'], [0, 'כמו בציור']]);
      html += `<div class="label-line">רקע</div>` + chipRow('data-smartfirst', pic.smartFirst ? 1 : 0, [[0, 'כל התמונה'], [1, 'רק האובייקט, בלי הרקע']]);
    }
  } else if (pic.mode === 'smart') {
    html += `<p class="hint-small">נשאר רק האובייקט (אדם, פרח, חפץ), והרקע יורד. הכול קורה במכשיר שלכם, והתמונה לא נשלחת לשום מקום.</p>`;
  } else if (pic.mode === 'cut') {
    html += `<p class="hint-small">הרקע שנוגע בשולי התמונה יורד מעצמו. נשאר עוד רקע? נוגעים בו בתוצאה.</p>`;
    if (pic.erase.length) html += `<div class="st-actions"><button class="btn btn-small btn-light" data-a="unerase">ביטול הנגיעה האחרונה</button></div>`;
    html += `<div class="label-line">כמה רקע להוריד</div>` + chipRow('data-tol', pic.tol, [[0, 'מעט'], [1, 'בינוני'], [2, 'הרבה']]);
  }
  return html;
}
function wirePicPanel(panel) {
  const on = (sel, fn) => panel.querySelectorAll(sel).forEach(b => (b.onclick = e => fn(b, e)));
  on('[data-a=file]', () => document.querySelector('#studio .sd-file').click());
  on('[data-img]', b => { const im = images.find(x => x.id === b.dataset.img); if (im) startPic({ src: im.url, name: im.name, imgId: im.id }); });
  const pic = studio.pic;
  if (!pic) return;
  const set = (k, v) => { pic[k] = v; runPic(); };
  on('[data-mode]', async b => {
    if (b.dataset.mode === pic.mode) return;
    if (b.dataset.mode === 'smart' && !(await SmartBg.confirmDownload())) return;
    if (studio?.pic === pic) { pic.auto = false; set('mode', b.dataset.mode); }
  });
  on('[data-group]', async b => {
    const g = PIC_GROUPS.find(x => x[0] === b.dataset.group);
    if (!g || g[2].includes(pic.mode)) return;
    const mode = g[2][0];
    if (mode === 'smart' && !(await SmartBg.confirmDownload())) return;
    // קווים: מתחילים כציור ביד, ואם לא יוצא כלום עוברים לבד לצילום
    if (studio?.pic === pic) { pic.auto = mode === 'lines'; set('mode', mode); }
  });
  on('[data-a=more]', () => { studio.more = !studio.more; renderPanel(); });
  on('[data-smartfirst]', async b => {
    const v = b.dataset.smartfirst === '1';
    if (v && !(await SmartBg.confirmDownload())) return;
    if (studio?.pic === pic) set('smartFirst', v);
  });
  on('[data-detail]', b => set('detail', Number(b.dataset.detail)));
  on('[data-colors]', b => { pic.colors = b.dataset.colors === '1'; renderPanel(); });
  on('[data-circles]', b => set('circles', b.dataset.circles === '1'));
  on('[data-tol]', b => set('tol', Number(b.dataset.tol)));
  on('[data-a=unerase]', () => { pic.erase.pop(); runPic(); });
  const retrace = () => { pic.item = Trace.toItem(pic.res, new Set(pic.removed)); pic.ready = !!pic.item; pic.preview = picPreview(pic); renderPanel(); };
  on('[data-a=unremove]', () => { pic.removed.pop(); retrace(); });
  on('[data-a=otherPic]', () => { studio.pic = null; renderPanel(); });
  on('[data-a=addPic]', () => addPic());
  const pv = panel.querySelector('[data-a=previewTap]');
  pv.onclick = e => {
    if (pic.busy) return;
    const part = e.target.closest('[data-part]');
    if (part && pic.res) { pic.removed.push(Number(part.dataset.part)); retrace(); return; }
    if (pic.mode !== 'cut') return; // בהסרה החכמה אין נגיעות: המודל מחליט לבד
    const img = pv.querySelector('img');
    if (!img || !pic.box) return;
    const r = img.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    if (fx < 0 || fy < 0 || fx > 1 || fy > 1) return;
    // מהתמונה הגזורה בחזרה לתמונה המלאה
    const b = pic.box;
    pic.erase.push([b.x0 + fx * b.w, b.y0 + fy * b.h]);
    runPic();
  };
}
async function studioPickFile(f) {
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
  startPic({ src: url, name: f.name.replace(/\.[^.]+$/, ''), imgId: null });
}
function startPic(p) {
  studio.tab = 'image';
  studio.pic = { ...p, mode: 'lines', detail: 1, colors: false, circles: true, smartFirst: false, tol: 1, erase: [], preview: '', ready: false, auto: true };
  runPic();
}
let picToken = 0;
async function runPic() {
  const pic = studio.pic, token = ++picToken;
  pic.busy = true; pic.busyText = ''; pic.ready = false; pic.error = ''; pic.item = null; pic.canvas = null;
  renderPanel();
  await new Promise(r => setTimeout(r, 30));
  try {
    if (pic.mode === 'lines' || pic.mode === 'edges') {
      const src = pic.smartFirst ? await smartCanvas(pic).then(c => c && onWhite(c)) : pic.src;
      if (token !== picToken || studio?.pic !== pic) return;
      if (!src) throw Object.assign(new Error('no object'), { noObject: true });
      const res = await Trace.vectorize(src, { mode: pic.mode, detail: pic.detail, circles: pic.circles });
      if (token !== picToken || studio?.pic !== pic) return;
      pic.res = res;
      pic.removed = [];
      const item = Trace.toItem(res);
      // תמונה רגילה (לא ציור) ב"ציור לקווים" לא נותנת כלום: עוברים לבד ל"קווי מתאר"
      if (!item && pic.auto && pic.mode === 'lines') { pic.auto = false; pic.mode = 'edges'; return runPic(); }
      pic.item = item;
      pic.ready = !!item;
      if (!item) pic.error = pic.mode === 'lines' ? 'לא נמצאו קווים. נסו "תמונה לקווי מתאר" או יותר פרטים.' : 'לא נמצאו קווים. נסו יותר פרטים.';
    } else if (pic.mode === 'smart') {
      const canvas = await smartCanvas(pic);
      if (token !== picToken || studio?.pic !== pic) return;
      pic.canvas = canvas;
      pic.ready = !!canvas;
      if (!canvas) pic.error = 'לא נמצא אובייקט ברור בתמונה. נסו "גזירה לפי צבע".';
    } else {
      const canvas = await Trace.cutout(pic.src, { tol: pic.tol, erase: pic.erase.map(([x, y]) => [x, y]), whole: pic.mode === 'whole' });
      if (token !== picToken || studio?.pic !== pic) return;
      pic.canvas = canvas;
      pic.ready = !!canvas;
      if (!canvas) pic.error = 'כל התמונה נראתה כמו רקע. נסו "מעט" או "כל התמונה".';
      else pic.box = canvas.box;
    }
  } catch (e) {
    console.warn('המרת התמונה נכשלה', e);
    if (token !== picToken) return;
    pic.error = e.noObject ? 'לא נמצא אובייקט ברור בתמונה. נסו "כל התמונה".' : pic.mode === 'smart' || pic.smartFirst ? bgFailText(e) + '.' : 'לא הצלחתי לקרוא את התמונה הזו.';
  }
  if (token !== picToken || !studio || studio.pic !== pic) return;
  pic.busy = false;
  pic.preview = picPreview(pic);
  if (studio.tab === 'image' && !sdItem()) renderPanel();
}
// הסרת רקע חכמה (js/bgremove.js). התוצאה נשמרת לתמונה הזו, כדי שמעבר בין אפשרויות לא יריץ אותה שוב
function smartCanvas(pic) {
  if (pic.smartP) return pic.smartP;
  const label = t => {
    if (studio?.pic !== pic || !pic.busy) return;
    pic.busyText = t;
    const el = document.querySelector('#studio .sd-busy');
    if (el) el.textContent = t;
  };
  pic.smartP = SmartBg.remove(pic.src, { progress: (f, sec) => label(bgWaitText(f, sec)) });
  pic.smartP.catch(() => (pic.smartP = null)); // אחרי תקלה אפשר לנסות שוב
  return pic.smartP;
}
// לציור קווים: האובייקט על רקע לבן
function onWhite(c) {
  const o = document.createElement('canvas');
  const pad = Math.round(Math.max(c.width, c.height) * 0.04);
  o.width = c.width + pad * 2; o.height = c.height + pad * 2;
  const x = o.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, o.width, o.height);
  x.drawImage(c, pad, pad);
  return o.toDataURL('image/png');
}
function picPreview(pic) {
  if (pic.mode === 'lines' || pic.mode === 'edges') {
    if (!pic.item) return '';
    const it = { ...pic.item, c: pic.colors ? undefined : 'brown' };
    const W = 1000, H = Math.round(1000 / it.ar);
    const sw = 6 * scaleOf(W, H) * 1.4;
    return applyPalette(state, `<svg viewBox="${-W * 0.03} ${-H * 0.03} ${W * 1.06} ${H * 1.06}" aria-hidden="true"><g transform="translate(${W / 2} ${H / 2})">${traceMarkup(it, W, H, sw, true)}</g></svg>`);
  }
  return pic.canvas ? `<img src="${pic.canvas.toDataURL('image/png')}" alt="">` : '';
}
async function addPic() {
  const pic = studio.pic;
  if (!pic || !pic.ready) return;
  const { w: W, h: H } = sdDims(), S = Math.min(W, H);
  const fit = ar => { const w = Math.min(W * 0.7, H * 0.7 * ar); return { w: w / S, h: w / ar / S }; };
  if (pic.item && (pic.mode === 'lines' || pic.mode === 'edges')) {
    addItem({ ...structuredClone(pic.item), ...fit(pic.item.ar), sw: 6, ...(pic.colors ? {} : { c: 'brown' }) });
  } else if (pic.canvas) {
    let id = pic.mode === 'whole' && pic.imgId;
    const ar = pic.canvas.width / pic.canvas.height;
    if (!id) {
      const rec = await canvasImageRecord(pic.canvas, (pic.name || 'גזירה') + (pic.mode === 'smart' ? ' (בלי רקע)' : ' (גזור)'));
      images.unshift(rec);
      id = rec.id;
      if (account === 'user') Cloud.saveImage(rec).catch(e => { console.warn(e); toast('האובייקט נוסף, אבל השמירה שלו בחשבון לא הצליחה', 4000); });
      if (typeof buildImageRow === 'function') buildImageRow();
    }
    addItem({ type: 'cut', img: id, ar, ...fit(ar) });
  }
  studio.pic = null;
}
async function canvasImageRecord(canvas, name) {
  let blob = await new Promise(r => canvas.toBlob(r, 'image/webp', 0.92));
  if (!blob || blob.type !== 'image/webp') blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  const data = await blob.arrayBuffer();
  return { id: 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, type: blob.type, ar: canvas.width / canvas.height,
    data, url: bufToDataUrl(data, blob.type), parts: Math.max(1, Math.ceil(data.byteLength / (700 * 1024))), created: Date.now() };
}
