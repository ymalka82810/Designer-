// תצוגה בתלת ממד: הכרטיס כמו שהוא יוצא מהדפוס. אפשר לפתוח ולקפל, לסובב בגרירה ולהפוך.
// בנוי מ-CSS בלבד (transform 3D). כל חלק של הדף הוא לוח עם שני פנים: מבחוץ ומבפנים,
// והתוכן שלו הוא חתיכה מהדף הפתוח שמודפס (out()), כך שמה שרואים כאן הוא בדיוק מה שיודפס.
// החלקים מחוברים בשרשרת: כל חלק תלוי על הקצה של החלק הקודם, ומסתובב סביב קו הקיפול.

// לכל סוג קיפול: כמה חלקים, באיזה כיוון (x = זה לצד זה, y = זה מעל זה), וכמה כל ציר מסתובב כשסוגרים (t = 1)
function foldPlan(d) {
  const t2 = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  if (d.fold === 'book') return { n: 2, axis: 'x', hinges: t => [176 * t] };
  // שני הצדדים פנימה: קודם הדש נכנס פנימה, ואז הכל מתקפל מאחורי השער
  if (d.fold === 'tri') return { n: 3, axis: 'x', hinges: t => [168 * t2(t, 0.45, 1), 180 * t2(t, 0, 0.55)] };
  // אקורדיון: שני הקיפולים לכיוונים הפוכים
  if (d.fold === 'zig') return { n: 3, axis: 'x', hinges: t => [174 * t, -174 * t] };
  // כרטיס שולחני: נפתח עד שהוא עומד (60° בין שני החלקים)
  if (d.fold === 'tent') return { n: 2, axis: 'y', hinges: t => [120 * t] };
  return { n: 1, axis: 'x', hinges: () => [] };
}

const view3d = { rx: -12, ry: -18, t: 0, el: null };

function open3d() {
  const d = out();
  const card = d.cards[Math.min(cardIdx, d.cards.length - 1)];
  const plan = foldPlan(state);
  const { w: W, h: H } = sizeOf(d);
  // גודל במסך: הדף הפתוח נכנס בחלון
  const maxW = Math.min(window.innerWidth - 60, 620), maxH = Math.min(window.innerHeight * 0.5, 420);
  const k = Math.min(maxW / W, maxH / H);
  const sw = W * k, sh = H * k;
  const pw = plan.axis === 'x' ? sw / plan.n : sw, ph = plan.axis === 'y' ? sh / plan.n : sh;
  // עובי הנייר: מוגזם קצת (בערך 1 מ"מ), כדי שהכרטיס ייראה כמו חפץ ולא כמו דף שקוף
  const T = Math.max(3, Math.min(7, Math.round(Math.min(pw, ph) * 0.022)));
  const edges = `<i class="p3d-edge" style="width:${pw}px;height:${T}px;left:0;top:${-T / 2}px;transform:rotateX(90deg)"></i>` +
    `<i class="p3d-edge" style="width:${pw}px;height:${T}px;left:0;top:${ph - T / 2}px;transform:rotateX(90deg)"></i>` +
    `<i class="p3d-edge p3d-edge-v" style="width:${T}px;height:${ph}px;left:${-T / 2}px;top:0;transform:rotateY(90deg)"></i>` +
    `<i class="p3d-edge p3d-edge-v" style="width:${T}px;height:${ph}px;left:${pw - T / 2}px;top:0;transform:rotateY(90deg)"></i>`;
  // פינות מעוגלות: רק בפינות של הדף כולו (לא בקווי הקיפול). העובי נבנה משכבות דקות באותה צורה, כדי שגם הוא יהיה מעוגל
  const R = cornerRadius(d) * k;
  const radii = i => {
    if (!R) return null;
    const first = i === 0, last = i === plan.n - 1;
    const tl = plan.axis === 'x' ? first : first, tr = plan.axis === 'x' ? last : first;
    const bl = plan.axis === 'x' ? first : last, br = last;
    return [tl, tr, br, bl].map(on => (on ? R : 0));
  };
  const css = r => (r ? `border-radius:${r.map(v => v.toFixed(1) + 'px').join(' ')};` : '');
  const mirror = r => r && [r[1], r[0], r[3], r[2]]; // הצד הפנימי מסובב, אז ימין ושמאל מתחלפים
  const layers = r => {
    let h = '';
    for (let z = -T / 2 + 0.75; z < T / 2; z += 0.75) h += `<i class="p3d-layer" style="${css(r)}transform:translateZ(${z.toFixed(2)}px)"></i>`;
    return h;
  };
  const outer = cardSvg(d, card.sides.front, {});
  const inner = d.oneSided || sideIsEmpty(card.sides.back) && !state.fold ? '' : cardSvg(d, card.sides.back, {});
  // חתיכה מהדף: הצד החיצוני כמו שהוא; הצד הפנימי הפוך (כשהופכים דף, מה שהיה מימין עובר לשמאל)
  const slice = (svg, i) => {
    if (!svg) return '<div class="p3d-blank"></div>';
    const x = plan.axis === 'x' ? -i * pw : 0, y = plan.axis === 'y' ? -i * ph : 0;
    return `<div class="p3d-slice" style="width:${sw}px;height:${sh}px;transform:translate(${x}px,${y}px)">${svg}</div>`;
  };
  // השרשרת מתחילה בחלק שנשאר במקומו: בכרטיס שולחני זה החלק התחתון (הפנים), אחרת החלק השמאלי (השער)
  const order = plan.axis === 'y' ? [...Array(plan.n).keys()].reverse() : [...Array(plan.n).keys()];
  let html = '';
  for (let j = order.length - 1; j >= 0; j--) {
    const i = order[j];
    const ii = plan.axis === 'x' ? plan.n - 1 - i : i;
    const r = radii(i);
    const panel = `<div class="p3d-panel" data-j="${j}" style="width:${pw}px;height:${ph}px">` +
      `<div class="p3d-face p3d-out" style="${css(r)}">${slice(outer, i)}<i class="p3d-light"></i></div>` +
      `<div class="p3d-face p3d-in" style="${css(mirror(r))}">${slice(inner, ii)}<i class="p3d-light"></i></div>${r ? layers(r) : edges}${html}</div>`;
    html = j === 0 ? panel : `<div class="p3d-hinge p3d-${plan.axis}" data-h="${j - 1}" style="width:${pw}px;height:${ph}px">${panel}</div>`;
  }
  const folds = !!state.fold;
  Object.assign(view3d, { rx: -16, ry: folds ? -28 : -32, t: folds ? 0.35 : 0 });
  const body = openSheet('תצוגה בתלת ממד', `
    <div class="p3d-stage" dir="ltr" style="--t:${T}px"><i class="p3d-shadow"></i><div class="p3d-scene" style="width:${pw}px;height:${ph}px">${html}</div></div>
    <p class="hint-small p3d-hint">גוררים כדי לסובב${folds ? '. הפס למטה פותח וסוגר את הכרטיס' : ''}</p>
    <div class="p3d-controls">
      ${folds ? `<label class="p3d-range"><span>פתוח</span><input type="range" min="0" max="100" value="${Math.round(view3d.t * 100)}" aria-label="פתיחה וקיפול"><span>סגור</span></label>` : ''}
      <div class="chips">
        ${folds ? '<button class="chip" data-a="open">פתיחה</button><button class="chip" data-a="close">קיפול</button>' : ''}
        <button class="chip" data-a="flip">⟲ להפוך</button>
        <button class="chip" data-a="reset">איפוס</button>
      </div>
    </div>`, () => { view3d.el = null; cancelAnimationFrame(view3d.raf); });
  body.closest('.sheet-card').classList.add('p3d-card');
  view3d.el = body;
  Object.assign(view3d, { plan, pw, ph, T });
  apply3d();
  const range = body.querySelector('input[type=range]');
  if (range) range.oninput = () => { cancelAnimationFrame(view3d.raf); view3d.t = range.value / 100; apply3d(); };
  body.querySelectorAll('.p3d-controls .chip').forEach(b => (b.onclick = () => {
    const a = b.dataset.a;
    if (a === 'open') animate3d({ t: 0 });
    if (a === 'close') animate3d({ t: 1 });
    if (a === 'flip') animate3d({ ry: view3d.ry + 180 });
    if (a === 'reset') animate3d({ rx: -16, ry: folds ? -28 : -32, t: folds ? 0.35 : 0 });
  }));
  // סיבוב בגרירה (עכבר ומגע)
  const stage = body.querySelector('.p3d-stage');
  stage.onpointerdown = e => {
    cancelAnimationFrame(view3d.raf);
    stage.setPointerCapture(e.pointerId);
    let lx = e.clientX, ly = e.clientY;
    stage.onpointermove = ev => {
      view3d.ry += (ev.clientX - lx) * 0.5;
      view3d.rx = Math.max(-80, Math.min(80, view3d.rx - (ev.clientY - ly) * 0.4));
      lx = ev.clientX; ly = ev.clientY;
      apply3d();
    };
    stage.onpointerup = stage.onpointercancel = () => (stage.onpointermove = null);
  };
}

function apply3d() {
  const b = view3d.el;
  if (!b) return;
  const { plan, pw, ph, t, T } = view3d;
  const angles = plan.hinges(t);
  // הציר של הקיפול נמצא על פני הנייר בצד שאליו מקפלים, כך שהחלקים נחים זה על זה ולא חודרים זה לזה
  b.querySelectorAll('.p3d-hinge').forEach(h => {
    const a = angles[Number(h.dataset.h)] || 0, z = a > 0 ? -T / 2 : T / 2;
    h.style.transform = `translateZ(${z}px) ${plan.axis === 'x' ? 'rotateY' : 'rotateX'}(${a}deg) translateZ(${-z}px)`;
  });
  // תאורה: כל צד של כל חלק מקבל צל לפי הכיוון שלו ביחס לאור (מלמעלה, משמאל ומלפנים)
  const rad = Math.PI / 180, L = [-0.31, -0.26, 0.914];
  b.querySelectorAll('.p3d-panel').forEach(p => {
    const j = Number(p.dataset.j);
    const local = angles.slice(0, j).reduce((s, a) => s + a, 0) * rad;
    // הכיוון של הצד החיצוני: סיבוב החלק, ואז הסיבוב של כל הסצנה
    let n = plan.axis === 'x' ? [Math.sin(local), 0, Math.cos(local)] : [0, -Math.sin(local), Math.cos(local)];
    const ry = view3d.ry * rad, rx = view3d.rx * rad;
    n = [n[0] * Math.cos(ry) + n[2] * Math.sin(ry), n[1], -n[0] * Math.sin(ry) + n[2] * Math.cos(ry)];
    n = [n[0], n[1] * Math.cos(rx) - n[2] * Math.sin(rx), n[1] * Math.sin(rx) + n[2] * Math.cos(rx)];
    const lit = v => (0.36 * Math.pow(1 - Math.max(0, v), 1.2)).toFixed(3);
    const dot = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
    p.querySelector(':scope > .p3d-out > .p3d-light').style.opacity = lit(dot);
    p.querySelector(':scope > .p3d-in > .p3d-light').style.opacity = lit(-dot);
  });
  // הצל על הרצפה: רחב כשהכרטיס פתוח, צר כשהוא סגור או מסובב בצד
  const span = (plan.axis === 'x' ? pw : ph) * (1 + (plan.n - 1) * (1 - Math.min(1, t * 1.3)));
  const sh = b.querySelector('.p3d-shadow');
  if (sh) sh.style.width = `${Math.max(pw * 0.6, span * (0.35 + 0.65 * Math.abs(Math.cos(view3d.ry * rad))))}px`;
  // הכרטיס נשאר באמצע החלון: פתוח, המרכז הוא אמצע הדף; סגור, המרכז הוא החלק הראשון
  const open = 1 - Math.min(1, t * 1.6);
  const shift = plan.axis === 'x' ? `translateX(${(-(plan.n - 1) * pw * open) / 2}px)` : `translateY(${((plan.n - 1) * ph * open) / 2}px)`;
  b.querySelector('.p3d-scene').style.transform = `rotateX(${view3d.rx}deg) rotateY(${view3d.ry}deg) ${shift}`;
  const range = b.querySelector('input[type=range]');
  if (range && document.activeElement !== range) range.value = Math.round(t * 100);
}

// מעבר חלק אל מצב חדש (פתיחה, קיפול, היפוך)
function animate3d(to) {
  cancelAnimationFrame(view3d.raf);
  const from = { rx: view3d.rx, ry: view3d.ry, t: view3d.t };
  const start = performance.now(), dur = reducedMotion() ? 1 : 900;
  const step = now => {
    const p = Math.min(1, (now - start) / dur), e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
    for (const k of Object.keys(to)) view3d[k] = from[k] + (to[k] - from[k]) * e;
    apply3d();
    if (p < 1) view3d.raf = requestAnimationFrame(step);
  };
  view3d.raf = requestAnimationFrame(step);
}


document.getElementById('view3dBtn').onclick = open3d;
