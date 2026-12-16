// תצוגה בתלת ממד: הכרטיס כמו שהוא יוצא מהדפוס. אפשר לפתוח ולקפל, לסובב בגרירה ולהפוך.
// בנוי מ-CSS בלבד (transform 3D). כל חלק של הדף הוא לוח עם שני פנים: מבחוץ ומבפנים,
// והתוכן שלו הוא חתיכה מהדף הפתוח שמודפס (out()), כך שמה שרואים כאן הוא בדיוק מה שיודפס.
// החלקים מחוברים בשרשרת: כל חלק תלוי על הקצה של החלק הקודם, ומסתובב סביב קו הקיפול.

// לכל סוג קיפול: כמה חלקים, באיזה כיוון (x = זה לצד זה, y = זה מעל זה), וכמה כל ציר מסתובב כשסוגרים (t = 1)
function foldPlan(d) {
  const t2 = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  if (d.fold === 'book') return { n: 2, axis: 'x', hinges: t => [176 * t] };
  // שני הצדדים פנימה: קודם הדש נכנס פנימה, ואז הכל מתקפל מאחורי השער
  if (d.fold === 'tri') return { n: 3, axis: 'x', hinges: t => [166 * t2(t, 0.45, 1), 176 * t2(t, 0, 0.55)] };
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
    const panel = `<div class="p3d-panel" style="width:${pw}px;height:${ph}px">` +
      `<div class="p3d-face p3d-out">${slice(outer, i)}</div>` +
      `<div class="p3d-face p3d-in">${slice(inner, ii)}</div>${html}</div>`;
    html = j === 0 ? panel : `<div class="p3d-hinge p3d-${plan.axis}" data-h="${j - 1}" style="width:${pw}px;height:${ph}px">${panel}</div>`;
  }
  const folds = !!state.fold;
  Object.assign(view3d, { rx: -14, ry: folds ? -22 : -28, t: folds ? 0.35 : 0 });
  const body = openSheet('תצוגה בתלת ממד', `
    <div class="p3d-stage" dir="ltr"><div class="p3d-scene" style="width:${pw}px;height:${ph}px">${html}</div></div>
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
  view3d.plan = plan; view3d.pw = pw; view3d.ph = ph;
  apply3d();
  const range = body.querySelector('input[type=range]');
  if (range) range.oninput = () => { cancelAnimationFrame(view3d.raf); view3d.t = range.value / 100; apply3d(); };
  body.querySelectorAll('.p3d-controls .chip').forEach(b => (b.onclick = () => {
    const a = b.dataset.a;
    if (a === 'open') animate3d({ t: 0 });
    if (a === 'close') animate3d({ t: 1 });
    if (a === 'flip') animate3d({ ry: view3d.ry + 180 });
    if (a === 'reset') animate3d({ rx: -12, ry: -18, t: folds ? 0.5 : 0 });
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
  const { plan, pw, ph, t } = view3d;
  const angles = plan.hinges(t);
  b.querySelectorAll('.p3d-hinge').forEach(h => {
    const a = angles[Number(h.dataset.h)] || 0;
    h.style.transform = plan.axis === 'x' ? `rotateY(${a}deg)` : `rotateX(${a}deg)`;
  });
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
