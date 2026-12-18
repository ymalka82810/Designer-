// ---------- מסך פתיחה לעיצוב חדש ----------
// לפני שנכנסים לעורך שואלים כמה שאלות קצרות (מה מעצבים, לאיזו הזדמנות, לכמה אנשים, איך זה יגיע, איזה צבעים),
// והעיצוב נפתח כבר מוכן: סוג, גודל, ברכה, סדרה, שוליים לחיתוך וערכת צבעים.
// נפתח מ"+ עיצוב חדש" ומ"להתחיל לעצב" בדף הנחיתה. "דילוג" נכנס לעורך עם ברכה רגילה, כמו קודם.

// ---------- יכולות לפי סוג הכרטיס ----------
// יכולת שלא קשורה למה שמעצבים לא מוצגת בכלל, כדי שהכלים לא יהיו עמוסים בדברים שלא צריך.
// names: סדרה מרשימת שמות (כרטיס לכל אורח). מופיעה גם בכל סוג אחר אם במסך הפתיחה בחרו "כרטיס לכל שם" (state.perName).
// qr: קוד QR. מופיע גם בכל סוג אם כבר יש קוד בצד הזה.
const KIND_FEATURES = {
  names: ['invite', 'place', 'thanks'],
  qr: ['greeting', 'invite', 'thanks', 'business', 'label', 'menu', 'free'],
};
function hasFeature(name, d = state) {
  if (name === 'names') return KIND_FEATURES.names.includes(d.kind) || !!d.perName;
  if (name === 'qr') return KIND_FEATURES.qr.includes(d.kind) || !!(side().qr && side().qr.text);
  return true;
}
// מציגים או מסתירים את מה שתלוי בסוג. נקרא בכל ציור (render)
function applyFeatures() {
  const nl = document.getElementById('nameListBox');
  if (nl) nl.hidden = !hasFeature('names') || !!sharedCtx;
}

// ---------- השאלות ----------
// לאיזה סוגים שואלים "לכמה אנשים": אלה שיש בהם כרטיס לכל שם, וגם ברכה (למשל ברכת חג לכמה משפחות)
const WIZ_PEOPLE = [...KIND_FEATURES.names, 'greeting'];
const WIZ_OUT = [
  ['home', 'הדפסה בבית', 'על דף A4 במדפסת רגילה, כמה כרטיסים בדף'],
  ['shop', 'בית דפוס', 'קובץ עם שוליים לחיתוך (3 מ"מ), מוכן להדפסה מקצועית'],
  ['digital', 'שליחה בוואטסאפ', 'רק תמונה, בלי הדפסה. צד אחד בלבד'],
];
let wiz = null;

function wizSteps(a) {
  const steps = ['kind'];
  if ((READY_TEXTS[a.kind] || []).length) steps.push('occasion');
  if (a.kind === 'table' || WIZ_PEOPLE.includes(a.kind)) steps.push('people');
  steps.push('out', 'colors');
  return steps;
}

function openWizard() {
  if (sharedCtx) return;
  closeDropdowns();
  let el = document.getElementById('wizard');
  if (!el) {
    el = document.createElement('div');
    el.id = 'wizard';
    el.className = 'wiz';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'wizTitle');
    document.body.appendChild(el);
  }
  wiz = { step: 'kind', a: { kind: null, occasion: null, people: 'one', tables: 10, out: 'home', palette: '' } };
  el.hidden = false;
  document.body.classList.add('wiz-open');
  wizRender();
  if (!reducedMotion() && el.animate) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
  addEventListener('keydown', wizKey);
}
function closeWizard() {
  const el = document.getElementById('wizard');
  if (el) { el.hidden = true; el.innerHTML = ''; }
  document.body.classList.remove('wiz-open');
  removeEventListener('keydown', wizKey);
  wiz = null;
}
function wizKey(e) { if (e.key === 'Escape' && wiz) closeWizard(); }

// דוגמה קטנה של הסוג, מצוירת באותו מנוע של העורך
const wizThumbs = {};
function wizThumb(kindId) {
  if (wizThumbs[kindId]) return wizThumbs[kindId];
  const d = newDesign(kindId);
  const s = d.cards[0].sides.front;
  applyRecipe(d, s, recipesFor(kindId)[0]);
  const { w, h } = sizeOf(d);
  return (wizThumbs[kindId] = `<span class="wiz-thumb" style="aspect-ratio:${w} / ${h}">${cardSvg(d, s)}</span>`);
}

function wizRender() {
  const el = document.getElementById('wizard');
  const { a } = wiz;
  const steps = wizSteps(a);
  const i = steps.indexOf(wiz.step);
  const kind = a.kind && KINDS.find(k => k.id === a.kind);
  const opt = (attr, v, title, small, on, extra = '') =>
    `<button type="button" class="wiz-opt${on ? ' active' : ''}" ${attr}="${escapeXml(v)}">${extra}<b>${escapeXml(title)}</b>${small ? `<small>${escapeXml(small)}</small>` : ''}</button>`;
  let title = '', body = '';
  if (wiz.step === 'kind') {
    title = 'מה מעצבים היום?';
    body = `<div class="wiz-grid wiz-kinds">${KINDS.map(k => {
      const sz = SIZES.find(s => s.id === k.size);
      return opt('data-kind', k.id, k.name, sz ? `${sz.mm[0] / 10}×${sz.mm[1] / 10} ס"מ` : '', a.kind === k.id, wizThumb(k.id));
    }).join('')}</div>`;
  } else if (wiz.step === 'occasion') {
    const list = READY_TEXTS[a.kind] || [];
    title = a.kind === 'invite' ? 'לאיזה אירוע?' : a.kind === 'menu' ? 'איזה תפריט?' : 'לאיזו הזדמנות?';
    body = `<div class="wiz-grid">${list.map(([name, t]) => opt('data-occ', String(list.findIndex(x => x[0] === name)), name, t, String(a.occasion) === String(list.findIndex(x => x[0] === name)))).join('')}
      ${opt('data-occ', 'none', 'משהו אחר', 'אכתוב את הטקסט בעצמי', a.occasion === 'none')}</div>`;
  } else if (wiz.step === 'people') {
    if (a.kind === 'table') {
      title = 'כמה שולחנות?';
      body = `<p class="wiz-lead">כל שולחן מקבל כרטיס משלו עם המספר שלו. אפשר לשנות אחר כך.</p>
        <div class="wiz-count"><button type="button" class="round-btn" data-tables="-1" aria-label="פחות">−</button>
        <input id="wizTables" class="count-input" type="number" inputmode="numeric" min="1" max="${MAX_CARDS}" value="${a.tables}" aria-label="מספר השולחנות">
        <button type="button" class="round-btn" data-tables="1" aria-label="עוד">+</button></div>`;
    } else {
      title = a.kind === 'place' ? 'לכמה אורחים?' : 'כרטיס אחד, או כרטיס לכל שם?';
      body = `<div class="wiz-grid wiz-two">
        ${opt('data-people', 'one', a.kind === 'place' ? 'כרטיס אחד' : 'כרטיס אחד לכולם', a.kind === 'place' ? 'אכתוב שם אחד, ואוסיף אחר כך' : 'אותו כרטיס לכל מי שמקבל', a.people === 'one')}
        ${opt('data-people', 'list', 'כרטיס לכל שם', 'מדביקים רשימת שמות, וכל שם מקבל כרטיס משלו', a.people === 'list')}</div>`;
    }
  } else if (wiz.step === 'out') {
    title = 'איך הכרטיס יגיע ליעד?';
    body = `<div class="wiz-grid wiz-three">${WIZ_OUT.map(([v, t, sm]) => opt('data-out', v, t, kind && kind.fold && v === 'digital' ? 'רק תמונה, בלי הדפסה' : sm, a.out === v)).join('')}</div>`;
  } else if (wiz.step === 'colors') {
    title = 'באיזה צבעים?';
    body = `<div class="wiz-grid wiz-pals">${opt('data-pal', '', 'תפתיעו אותי', 'הצבעים שמתאימים לעיצוב', a.palette === '', '<span class="pal-dots wiz-auto"><i></i><i></i><i></i><i></i></span>')}
      ${allPalettes().map(p => opt('data-pal', p.id, p.name, '', a.palette === p.id,
        `<span class="pal-dots">${['orange', 'rust', 'peach', 'dark'].map(k => `<i style="background:${p.colors[k]}"></i>`).join('')}</span>`)).join('')}</div>`;
  }
  const last = i === steps.length - 1;
  const canNext = wiz.step !== 'kind' || a.kind;
  el.innerHTML = `<div class="wiz-card">
    <div class="wiz-top">
      <div class="wiz-dots" aria-hidden="true">${steps.map((s, k) => `<i class="${k < i ? 'done' : k === i ? 'on' : ''}"></i>`).join('')}</div>
      <button type="button" class="wiz-skip" data-w="skip">דילוג</button>
    </div>
    ${kind && wiz.step !== 'kind' ? `<div class="wiz-crumb">${escapeXml(kind.name)}</div>` : ''}
    <h2 id="wizTitle" class="wiz-title">${title}</h2>
    <div class="wiz-body">${body}</div>
    <div class="wiz-foot">
      ${i > 0 ? '<button type="button" class="btn btn-light btn-big-light wiz-back" data-w="back">חזרה</button>' : '<span></span>'}
      <button type="button" class="btn btn-main wiz-next" data-w="${last ? 'done' : 'next'}"${canNext ? '' : ' disabled'}>${last ? 'ליצירת הכרטיס' : 'המשך'}</button>
    </div></div>`;
  wizWire(el, steps, i);
}

function wizWire(el, steps, i) {
  const { a } = wiz;
  const go = d => { wiz.step = wizSteps(a)[Math.max(0, Math.min(wizSteps(a).length - 1, wizSteps(a).indexOf(wiz.step) + d))]; wizRender(); };
  // בחירה אחת בשלב = עוברים מעצמם לשלב הבא, אחרי רגע קצר שבו רואים את הסימון
  const pick = (fn, b) => {
    fn();
    el.querySelectorAll('.wiz-opt').forEach(x => x.classList.toggle('active', x === b));
    clearTimeout(wizWire.t);
    wizWire.t = setTimeout(() => { if (wiz) { if (wiz.step === 'colors') wizFinish(); else go(1); } }, 220);
  };
  el.querySelectorAll('[data-kind]').forEach(b => (b.onclick = () => pick(() => {
    if (a.kind !== b.dataset.kind) { a.occasion = null; a.people = 'one'; }
    a.kind = b.dataset.kind;
    if (KINDS.find(k => k.id === a.kind).oneSided && a.out === 'digital') a.out = 'home';
  }, b)));
  el.querySelectorAll('[data-occ]').forEach(b => (b.onclick = () => pick(() => (a.occasion = b.dataset.occ === 'none' ? 'none' : +b.dataset.occ), b)));
  el.querySelectorAll('[data-people]').forEach(b => (b.onclick = () => pick(() => (a.people = b.dataset.people), b)));
  el.querySelectorAll('[data-out]').forEach(b => (b.onclick = () => pick(() => (a.out = b.dataset.out), b)));
  el.querySelectorAll('[data-pal]').forEach(b => (b.onclick = () => pick(() => (a.palette = b.dataset.pal), b)));
  const tIn = el.querySelector('#wizTables');
  const setT = v => { a.tables = Math.max(1, Math.min(MAX_CARDS, Math.round(Number(v)) || 1)); if (tIn) tIn.value = a.tables; };
  if (tIn) tIn.onchange = () => setT(tIn.value);
  el.querySelectorAll('[data-tables]').forEach(b => (b.onclick = () => setT(a.tables + Number(b.dataset.tables))));
  el.querySelector('[data-w=skip]').onclick = () => { closeWizard(); };
  const back = el.querySelector('[data-w=back]');
  if (back) back.onclick = () => go(-1);
  const next = el.querySelector('.wiz-next');
  next.onclick = () => {
    if (tIn) setT(tIn.value);
    if (next.dataset.w === 'done') wizFinish(); else go(1);
  };
  const first = el.querySelector('.wiz-opt.active') || el.querySelector('.wiz-opt, input, .wiz-next');
  if (first && matchMedia('(hover: hover)').matches) first.focus({ preventScroll: true });
}

// בונים את העיצוב לפי התשובות
function wizFinish() {
  if (!wiz || !wiz.a.kind) return;
  const a = wiz.a;
  closeWizard();
  const kind = KINDS.find(k => k.id === a.kind);
  state = newDesign(kind.id);
  setSharedCtx(null);
  sideKey = 'front';
  cardIdx = 0;
  dressNew();
  const front = state.cards[0].sides.front;
  // הברכה שנבחרה
  const list = READY_TEXTS[kind.id] || [];
  if (typeof a.occasion === 'number' && list[a.occasion]) {
    front.fields[FIELD_KEYS[0]].text = list[a.occasion][1];
    front.fields[FIELD_KEYS[1]].text = list[a.occasion][2];
  }
  // צבעים
  if (a.palette) {
    const custom = customPalettes.find(p => p.id === a.palette);
    state.palette = a.palette;
    if (custom) state.palColors = { ...custom.colors }; else delete state.palColors;
  }
  // איך זה יגיע: בית דפוס = שוליים לחיתוך. וואטסאפ = צד אחד בלבד (כרטיס מתקפל נשאר כמו שהוא)
  if (a.out === 'shop') state.bleed = 3;
  if (a.out === 'digital' && !state.fold) state.oneSided = true;
  state.output = a.out;
  // מספרי שולחן: כרטיס לכל שולחן, עם המספר שלו
  if (kind.id === 'table' && a.tables > 1) {
    const one = state.cards[0];
    state.cards = Array.from({ length: a.tables }, (_, k) => {
      const c = structuredClone(one);
      c.sides.front.fields.title.text = `שולחן ${k + 1}`;
      return c;
    });
  }
  if (a.people === 'list') state.perName = true;
  buildEditor();
  resetHistory();
  showView('edit');
  showStep(a.people === 'list' ? 'text' : 'design');
  if (a.people === 'list') setTimeout(openNameList, 250);
  else toast('הכרטיס מוכן. אפשר לשנות כל דבר', 3000);
}
