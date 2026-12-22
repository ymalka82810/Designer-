// חינם ותשלום: סימן האתר על הכרטיסים, מי משוחרר ממנו, וחלון ההסרה.
// כל הכלים באתר פתוחים לכולם. ההבדל היחיד בין חינם לתשלום הוא סימן האתר, וההחלטה עוברת כולה דרך Plan.clean(d).
// מה ששולם נשמר ב-entitlements/{uid}, ורק שרת התשלומים (server/pay-worker) יכול לכתוב לשם:
//   { pass: עד מתי המנוי בתוקף, designs: { מזהה עיצוב: מתי שולם } }

// ---------- חזרה מדף התשלום ----------
// הכתובת היא ?paid=הזמנה.עיצוב (או ?unpaid= אם ביטלו). קובעים את המקום באתר עוד לפני ש-workspace.js קורא אותו,
// כדי לחזור לאותו עיצוב בשלב ההדפסה. הכתובת מתנקה רק אחרי שהתשלום אושר, כך שגם ריענון באמצע ממשיך לחכות לו.
const PAY_BACK = /[?&](paid|unpaid)=([a-z0-9]+)\.([\w-]+)/i.exec(location.search);
if (PAY_BACK) history.replaceState(history.state, '', `${location.pathname}${location.search}#v=edit&s=out&d=${PAY_BACK[3]}`);

const NO_MARK_EMAILS = ['karnunet@gmail.com', 'yanivmalka@gmail.com'];

const Plan = (() => {
  let data = {}, failed = false, stop = null, reopen = false;
  const cfg = () => window.PAY_CONFIG || {};
  const live = () => !!cfg().endpoint;
  const email = () => (typeof Cloud !== 'undefined' && Cloud.user && Cloud.user.email || '').toLowerCase();
  const exempt = () => NO_MARK_EMAILS.includes(email());
  const passUntil = () => (data.pass > Date.now() ? data.pass : 0);
  // סט לאירוע: תשלום על ההזמנה כולל את הכרטיסים שנוצרו ממנה (setOf), ותשלום על אחד מהם כולל את כל הסט
  const payId = d => d.setOf || d.id;
  const bought = d => !!(data.designs && (data.designs[d.id] || data.designs[payId(d)]));
  const clean = d => exempt() || !!passUntil() || bought(d);

  // הזכויות של מי שנכנס. נפתר כשהן ידועות (או אחרי 4 שניות), וממשיך לעקוב: תשלום שאושר מוריד את הסימן מיד
  function start() {
    reset();
    return new Promise(resolve => {
      setTimeout(resolve, 4000);
      stop = Cloud.watchPlan(d => {
        const was = JSON.stringify(data);
        data = d; failed = false;
        resolve();
        if (JSON.stringify(data) !== was && account === 'user') refresh();
      }, e => { console.warn('לא הצלחתי לבדוק מה שולם', e); failed = true; resolve(); buildBox(); });
    });
  }
  function reset() { if (stop) stop(); stop = null; data = {}; failed = false; }
  function refresh() {
    render();
    refreshGallery('mine');
    if (currentView === 'settings') buildSettingsPage();
  }

  // ---------- שלב "הדפסה ושליחה" וההגדרות ----------
  function buildBox() {
    const box = document.getElementById('planBox');
    box.hidden = exempt();
    if (box.hidden) return;
    const ok = clean(state);
    box.classList.toggle('is-clean', ok);
    box.innerHTML = ok ? '<span>✓ הכרטיס יוצא נקי, בלי הסמל של האתר.</span>'
      : failed && live() ? '<span>לא הצלחנו לבדוק אם שילמתם על הסרת הסמל. נסו לרענן את הדף לפני שמדפיסים או שולחים.</span>'
      : `<span>הכרטיס יוצא עם הסמל של האתר.</span><button class="btn btn-main plan-open">הסרת הסמל</button>`;
    const b = box.querySelector('.plan-open');
    if (b) b.onclick = open;
  }
  const dateHe = ts => new Date(ts).toLocaleDateString('he-IL');
  function settingsHtml() {
    if (exempt()) return '';
    const until = passUntil(), n = Object.keys(data.designs || {}).length;
    const paid = until ? `מנוי שנתי, בתוקף עד ${dateHe(until)}. כל הכרטיסים יוצאים בלי הסמל של האתר.`
      : n ? `הסמל הוסר מ${n === 1 ? 'עיצוב אחד' : `-${n} עיצובים`}. בשאר העיצובים הוא מופיע.` : '';
    return setBlock('המסלול שלי', paid || 'חינם: כל הכלים פתוחים, ועל הכרטיסים מופיע הסמל של האתר.',
      until ? '' : '<button class="btn btn-main btn-inline plan-open">הסרת הסמל</button>');
  }

  // ---------- חלון ההסרה ----------
  function open() {
    if (clean(state)) return;
    const { prices } = cfg();
    const user = account === 'user' ? Cloud.user : null;
    const { w, h } = sizeOf(state), s = curCard().sides.front;
    const face = mark => `<div class="plan-face" style="aspect-ratio:${w}/${h}">${cardSvg(state, s, { mark })}</div>`;
    const product = (id, name, text) => `<label class="plan-opt"><input type="radio" name="planProduct" value="${id}"${id === 'design' ? ' checked' : ''}>
      <span class="plan-opt-text"><b>${name}</b><small>${text}</small></span><span class="plan-price">${prices[id]} ₪</span></label>`;
    const body = openSheet('כרטיס נקי, בלי הסמל', `
      <div class="plan-compare"><figure>${face(true)}<figcaption>עכשיו</figcaption></figure>
        <figure>${face(false)}<figcaption>אחרי ההסרה</figcaption></figure></div>
      ${!live() ? '<p class="plan-note">אפשרות ההסרה תיפתח בקרוב. בינתיים כל הכלים באתר פתוחים וחינם.</p>' : `
      <div class="plan-opts">
        ${product('design', 'העיצוב הזה', state.kind === 'invite' || state.setOf ? 'תשלום אחד, כולל כל הסט שיוצרים מההזמנה' : 'תשלום אחד, לתמיד, כולל כל הכרטיסים בסדרה')}
        ${product('year', 'כל העיצובים, לשנה', 'תשלום אחד לשנה שלמה, בלי חידוש אוטומטי')}
      </div>
      ${user ? `<div class="plan-fields">
        <label>שם מלא<input id="payName" type="text" autocomplete="name" value="${escapeXml(user.displayName || '')}"></label>
        <label>טלפון נייד<input id="payPhone" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" placeholder="0501234567"></label></div>
        <p id="payError" class="plan-error" role="alert" hidden></p>
        <button id="payGo" class="btn btn-main btn-wide">מעבר לתשלום מאובטח</button>`
        : '<p class="hint-small">ההסרה נשמרת בחשבון, לכן קודם נכנסים.</p><button id="payLogin" class="btn btn-main btn-wide">כניסה עם Google והמשך</button>'}`}`);
    const login = body.querySelector('#payLogin'), go = body.querySelector('#payGo');
    // העיצוב של האורח עובר לחשבון בכניסה, ואז החלון נפתח שוב (afterLogin)
    if (login) login.onclick = () => { touch(); reopen = true; signInGoogle(login); };
    if (go) go.onclick = () => pay(body, go);
  }
  function afterLogin() {
    if (reopen) { reopen = false; closeSheet(); open(); }
    if (PAY_BACK) finishReturn();
  }
  async function call(path, payload) {
    const res = await fetch(cfg().endpoint.replace(/\/$/, '') + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await Cloud.idToken() }, body: JSON.stringify(payload),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'http ' + res.status);
    return out;
  }
  async function pay(body, btn) {
    const err = body.querySelector('#payError');
    const fail = msg => { err.textContent = msg; err.hidden = false; };
    err.hidden = true;
    const fullName = body.querySelector('#payName').value.trim().replace(/\s+/g, ' ');
    const phone = body.querySelector('#payPhone').value.replace(/[^\d+]/g, '').replace(/^\+972/, '0');
    if (fullName.split(' ').length < 2) return fail('צריך שם פרטי ושם משפחה');
    if (!/^05\d{8}$/.test(phone)) return fail('צריך מספר נייד ישראלי, למשל 0501234567');
    const product = body.querySelector('[name=planProduct]:checked').value;
    await withBusy(btn, 'עוברים לתשלום...', async () => {
      try {
        // העיצוב חייב להיות שמור בענן לפני שיוצאים מהדף
        touch();
        await Promise.all([flushSaves(), flushSettings()]);
        const { url } = await call('/checkout', { product, designId: payId(state), openId: state.id, fullName, phone });
        location.assign(url);
      } catch (e) {
        console.warn('פתיחת התשלום נכשלה', e);
        fail('לא הצלחנו לפתוח את דף התשלום. לא חויבתם. נסו שוב בעוד רגע');
      }
    });
  }

  // חזרו מדף התשלום. בדרך כלל האישור כבר הגיע לענן. אם לא, מבקשים מהשרת לבדוק מול חברת הסליקה
  let returned = false;
  async function finishReturn() {
    if (returned) return;
    returned = true;
    const [, how, order] = PAY_BACK;
    const target = designs.find(d => d.id === PAY_BACK[3]) || state;
    const tidy = () => history.replaceState(history.state, '', location.pathname + location.hash);
    if (how.toLowerCase() === 'unpaid') { tidy(); toast('התשלום בוטל, ולא חויבתם. הסמל נשאר על הכרטיס', 5000); return; }
    for (const wait of [0, 3000, 5000, 10000, 20000]) {
      if (!clean(target)) {
        toast('התשלום נקלט, מסירים את הסמל...', wait + 4000);
        await new Promise(r => setTimeout(r, wait));
      }
      if (clean(target)) { tidy(); toast('תודה! הסמל הוסר ✓', 5000); return; }
      if (wait) await call('/confirm', { order }).catch(e => console.warn('בדיקת התשלום נכשלה', e));
    }
    if (clean(target)) { tidy(); toast('תודה! הסמל הוסר ✓', 5000); return; }
    ask({ title: 'האישור עוד לא הגיע', text: `אם השלמתם את התשלום, אין צורך לשלם שוב. רעננו את הדף בעוד כמה דקות. מספר ההזמנה: ${order}`, ok: 'הבנתי', cancel: 'סגירה' });
  }

  // קובץ לבית דפוס הוא הרגע שבו הסימן הכי חשוב: שואלים פעם אחת לכל עיצוב. מחזיר true אם ממשיכים להורדה
  const asked = new Set();
  async function beforeShop() {
    if (!live() || clean(state) || asked.has(state.id)) return true;
    asked.add(state.id);
    const r = await ask({ title: 'להדפיס עם הסמל של האתר?', text: 'הסמל של האתר יודפס על כל הכרטיסים. אפשר להסיר אותו לפני ששולחים לבית הדפוס.',
      ok: 'הסרת הסמל', alt: 'להמשיך עם הסמל' });
    if (r === true) open();
    return r === 'alt';
  }

  return { clean, live, start, reset, open, buildBox, settingsHtml, afterLogin, beforeShop };
})();

// ---------- ציור הסימן ----------
// הסמל של האתר, עדין וחצי שקוף, בתחתית הכרטיס ובתוך האזור הבטוח. מופיע במסך, בהורדה, בשליחה ובהדפסה, תמיד באותו מקום.
const MARK_W = 40, MARK_H = 36;
// היכן לשים את הסימן: למטה בימין, בשמאל או באמצע (ואם הכל תפוס, למעלה), במקום שהכי פחות נוגע בטקסט ובקוד ה-QR
function markPlace(d, s, W, H) {
  const g = safeEdgeOf(d);
  // כ-12% מהצד הקצר, בין 8 ל-16 מ"מ
  const w = Math.max(80, Math.min(160, Math.min(W, H) * 0.12)), k = w / MARK_W, h = MARK_H * k;
  const taken = fieldKeys(s).filter(key => s.fields[key].text.trim()).map(key => textExtent(d, s, key));
  if (s.qr && s.qr.text) { const q = qrBox(d, s); taken.push({ x1: q.x, y1: q.y, x2: q.x + q.size, y2: q.y + q.size }); }
  let best = null;
  for (const y of [H - g - h, g]) for (const x of [W - g - w, g, (W - w) / 2]) {
    const hit = taken.reduce((t, b) => t + Math.max(0, Math.min(b.x2, x + w) - Math.max(b.x1, x)) * Math.max(0, Math.min(b.y2, y + h) - Math.max(b.y1, y)), 0);
    if (!best || hit < best.hit - 1) best = { x, y, k, hit };
  }
  return best;
}
function watermarkSvg(d, s, W, H) {
  if (Plan.clean(d) || sideIsEmpty(s)) return '';
  // בכרטיס מתקפל הסימן על השער ועל הגב, ולא ליד הברכה שבפנים
  if (d.fold === 'book' && d.cards.some(c => c.sides.inside === s)) return '';
  const { x, y, k } = markPlace(d, s, W, H);
  return `<g class="site-mark" transform="translate(${n(x)} ${n(y)}) scale(${k.toFixed(4)})" opacity="0.45">` +
    `<line x1="1" y1="34" x2="39" y2="34" stroke="#e4caa4" stroke-width="2" stroke-linecap="round"/>` +
    `<circle cx="18" cy="18" r="13.5" fill="none" stroke="#f2b27a" stroke-width="2.2"/>` +
    `<circle cx="18" cy="18" r="9" fill="#d9822b"/>` +
    `<circle cx="34.5" cy="5" r="2.6" fill="none" stroke="#b8592a" stroke-width="2.2"/></g>`;
}
// האם לחצו על הסימן שעל הכרטיס (פותח את חלון ההסרה)
function hitMark(el, e) {
  const m = el.querySelector('.site-mark');
  if (!m) return false;
  const r = m.getBoundingClientRect();
  return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
}
