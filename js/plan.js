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
    box.innerHTML = ok ? '<span>✓ הכרטיס יוצא נקי, בלי הסימן של האתר.</span>'
      : failed && live() ? '<span>לא הצלחנו לבדוק אם שילמתם על הסרת הסימן. נסו לרענן את הדף לפני שמדפיסים או שולחים.</span>'
      : `<span>הכרטיס יוצא עם הסימן "עוצב בסטודיו לכרטיסים".</span><button class="btn btn-main plan-open">הסרת הסימן</button>`;
    const b = box.querySelector('.plan-open');
    if (b) b.onclick = open;
  }
  const dateHe = ts => new Date(ts).toLocaleDateString('he-IL');
  function settingsHtml() {
    if (exempt()) return '';
    const until = passUntil(), n = Object.keys(data.designs || {}).length;
    const paid = until ? `מנוי שנתי, בתוקף עד ${dateHe(until)}. כל הכרטיסים יוצאים בלי הסימן של האתר.`
      : n ? `הסימן הוסר מ${n === 1 ? 'עיצוב אחד' : `-${n} עיצובים`}. בשאר העיצובים הוא מופיע.` : '';
    return setBlock('המסלול שלי', paid || 'חינם: כל הכלים פתוחים, ועל הכרטיסים מופיע הסימן של האתר.',
      until ? '' : '<button class="btn btn-main btn-inline plan-open">הסרת הסימן</button>');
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
    const body = openSheet('כרטיס נקי, בלי הסימן', `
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
    if (how.toLowerCase() === 'unpaid') { tidy(); toast('התשלום בוטל, ולא חויבתם. הסימן נשאר על הכרטיס', 5000); return; }
    for (const wait of [0, 3000, 5000, 10000, 20000]) {
      if (!clean(target)) {
        toast('התשלום נקלט, מסירים את הסימן...', wait + 4000);
        await new Promise(r => setTimeout(r, wait));
      }
      if (clean(target)) { tidy(); toast('תודה! הסימן הוסר ✓', 5000); return; }
      if (wait) await call('/confirm', { order }).catch(e => console.warn('בדיקת התשלום נכשלה', e));
    }
    if (clean(target)) { tidy(); toast('תודה! הסימן הוסר ✓', 5000); return; }
    ask({ title: 'האישור עוד לא הגיע', text: `אם השלמתם את התשלום, אין צורך לשלם שוב. רעננו את הדף בעוד כמה דקות. מספר ההזמנה: ${order}`, ok: 'הבנתי', cancel: 'סגירה' });
  }

  // קובץ לבית דפוס הוא הרגע שבו הסימן הכי חשוב: שואלים פעם אחת לכל עיצוב. מחזיר true אם ממשיכים להורדה
  const asked = new Set();
  async function beforeShop() {
    if (!live() || clean(state) || asked.has(state.id)) return true;
    asked.add(state.id);
    const r = await ask({ title: 'להדפיס עם הסימן של האתר?', text: 'הסימן "עוצב בסטודיו לכרטיסים" יודפס על כל הכרטיסים. אפשר להסיר אותו לפני ששולחים לבית הדפוס.',
      ok: 'הסרת הסימן', alt: 'להמשיך עם הסימן' });
    if (r === true) open();
    return r === 'alt';
  }

  return { clean, live, start, reset, open, buildBox, settingsHtml, afterLogin, beforeShop };
})();

// ---------- ציור הסימן ----------
// תווית קריאה בתחתית הכרטיס, בתוך האזור הבטוח. מופיעה במסך, בהורדה, בשליחה ובהדפסה, תמיד באותו מקום.
// הכיתוב הוא קווי מתאר (tools/markpath.py), כי בתוך תמונה מיוצאת גופנים של האתר לא נטענים.
const MARK_TEXT = { w: 280.9, d: 'M2.5 -9.5V-10.4Q2.5 -11.2 2.4 -11.4Q2.3 -11.6 1.9 -12L1.3 -12.6Q1.4 -13.4 1.7 -14.4Q1.9 -15.3 2.5 -17L3.5 -17.3L4.7 -16.8Q5 -16.7 5.5 -16.7Q6 -16.6 7.3 -16.6H12.5Q14.6 -16.6 15.7 -16.1Q16.8 -15.5 17.2 -14.1Q17.7 -12.7 17.7 -10.2Q17.7 -7.9 17.6 -4.7Q17.5 -1.5 17.4 0H2.4ZM14 -5V-6Q14 -7.9 13.9 -9.1Q13.8 -10.2 13.6 -10.7Q13.4 -11.2 13 -11.4Q12.6 -11.6 11.7 -11.6H6.3L6.6 -5ZM21.1 -5.4 22.2 -9.5Q22.4 -10.2 22.4 -10.7Q22.4 -10.9 22.2 -11.1Q22 -11.4 21.4 -11.8L19.5 -13Q20.2 -15.1 21.5 -17.3L22.1 -17.5Q22.5 -17.3 22.7 -17.2Q23.7 -16.7 24.4 -16.3Q25.9 -15.4 26.5 -14.5Q27.1 -13.7 27.1 -12.5Q27.1 -11.4 26.6 -10Q26 -8 25.1 -5.8L22 -5.1ZM30.2 -9.4Q30.1 -10.5 30.1 -11Q30 -11.4 29.9 -11.7Q29.7 -11.9 29.4 -12.3L28.7 -12.9Q28.8 -13.5 29.1 -14.6Q29.5 -15.8 29.9 -17.1L30.9 -17.3L32.1 -16.8Q32.4 -16.7 32.8 -16.6Q33.1 -16.6 34.6 -16.6L38.2 -16.6Q39.7 -16.6 40.3 -16.6Q42.8 -16.6 43.8 -15.5Q44.8 -14.4 44.8 -11.8Q44.8 -9.8 44.3 -7.2Q43.7 -4.6 42.8 -2.7Q39.6 -0.4 32.9 0.4L31.1 0.4Q30.5 -4.2 30.2 -9.4ZM38 -5.6Q39.8 -6.1 40.5 -7Q41.2 -8 41.2 -9.7Q41.2 -10.8 40.9 -11.2Q40.6 -11.5 39.7 -11.6Q39.2 -11.7 36.8 -11.7Q34.4 -11.7 33.9 -11.6L34.2 -5Q36.7 -5.2 38 -5.6ZM47.8 -5.4 48.9 -9.5Q49.1 -10.2 49.1 -10.7Q49.1 -10.9 48.9 -11.1Q48.7 -11.4 48.1 -11.8L46.2 -13Q46.9 -15.1 48.1 -17.3L48.8 -17.5Q49.2 -17.3 49.4 -17.2Q50.4 -16.7 51.1 -16.3Q52.6 -15.4 53.2 -14.5Q53.8 -13.7 53.8 -12.5Q53.8 -11.4 53.3 -10Q52.7 -8 51.8 -5.8L48.7 -5.1ZM56.7 -10.9Q56.7 -11.6 56.6 -11.8Q56.5 -12.1 56 -12.6L55.4 -13.4Q56 -15.5 57.1 -17.2L57.9 -17.4Q58.5 -17.1 59.4 -16.4Q60.4 -15.8 60.7 -14.9Q61 -14.1 61 -12.3L60.8 -5Q61.6 -5 62.6 -5.2Q63.6 -5.4 64.2 -5.5Q65.5 -5.9 66.1 -6.4Q66.8 -6.9 67 -7.7Q67.3 -8.5 67.3 -9.9Q67.3 -11 67.1 -11.4Q66.9 -11.8 66.2 -11.9L62.9 -12.5Q63.3 -15.2 63.9 -17.3H64.8Q66.1 -17.2 68 -16.7Q69.5 -16.4 70.3 -15.4Q71 -14.4 71 -12.6Q71 -10.8 70.3 -7.3Q69.6 -3.8 69 -2.4Q67.4 -1.5 64.8 -0.7Q62.1 0.1 59.2 0.4H57.8ZM81.4 -2.1Q81.4 -7.1 81.3 -9Q81.2 -10.5 80.8 -11Q80.3 -11.5 79.2 -11.5H75Q74.5 -11.5 72.8 -12.1Q73 -14.8 73.7 -17.3L75.7 -17.6L76.2 -17Q76.5 -16.7 76.7 -16.6Q77 -16.6 77.5 -16.6H80.1Q82.2 -16.6 83.3 -16Q84.5 -15.4 84.9 -14.1Q85.4 -12.8 85.4 -10.3Q85.4 -8.1 85.3 -5.2Q85.2 -2.2 85 -0.2L82.7 0.4H81.4Q81.4 -1.1 81.4 -2.1ZM88.2 -5H96.8Q96.8 -6.1 96.7 -9Q96.6 -10 96.3 -10.6Q96.1 -11.1 95.5 -11.3Q95 -11.5 93.9 -11.5H90.5Q90 -11.5 88.3 -12.1Q88.5 -14.8 89.1 -17.3L91.2 -17.6L91.7 -17Q92 -16.7 92.2 -16.6Q92.4 -16.6 93 -16.6H95.7Q97.8 -16.6 98.8 -15.7Q99.9 -14.9 100.2 -13.3Q100.6 -11.8 100.6 -9.1Q100.6 -5.6 100.3 -3.1Q100.2 -1.4 100 0H87.7ZM103.9 -2.5Q103.9 -4.1 104.1 -5.2Q107 -6.8 108.9 -8Q110.8 -9.2 111.4 -10Q111.4 -10.7 111.3 -11Q111.2 -11.3 111 -11.5Q110.8 -11.6 110.3 -11.6Q105.8 -11.6 105.1 -11.7Q103.9 -11.8 103.3 -12.5Q102.8 -13.3 102.7 -15Q102.6 -16.1 102.6 -17.1Q102.6 -19.9 102.8 -21.8Q103.7 -22.1 104.8 -22.3Q106 -22.6 106.5 -22.6Q106.7 -21.9 106.9 -19.3L107 -18.1Q107 -17.4 107.1 -17.1Q107.2 -16.9 107.5 -16.8Q107.7 -16.7 108.4 -16.6L109.5 -16.6Q110.4 -16.6 111.8 -16.6Q113.5 -16.5 114.3 -15.4Q115.2 -14.4 115.2 -12.4Q115.2 -6.2 105 0.3H104.1Q103.9 -1.3 103.9 -2.5ZM126.3 -8.6Q126.3 -9.8 126.3 -10.2Q126.2 -10.6 126 -10.8Q125.8 -11 125.1 -11.4L122.8 -12.5Q123.3 -15.4 123.9 -17.1L124.8 -17.4Q127.3 -16.5 128.3 -15.9Q129.6 -15.2 130.1 -14.2Q130.6 -13.1 130.6 -11.2Q130.6 -8.9 130.2 -0.2L127.5 0.4H126.3ZM133.9 -5.4 135 -9.5Q135.2 -10.2 135.2 -10.7Q135.2 -10.9 135 -11.1Q134.8 -11.4 134.2 -11.8L132.3 -13Q133 -15.1 134.2 -17.3L134.9 -17.5Q135.3 -17.3 135.4 -17.2Q136.5 -16.7 137.2 -16.3Q138.7 -15.4 139.3 -14.5Q139.9 -13.7 139.9 -12.5Q139.9 -11.4 139.4 -10Q138.8 -8 137.9 -5.8L134.8 -5.1ZM148.9 -1.7Q148.9 -6.1 149.1 -11.5H143.5Q143.1 -11.5 141.4 -12.1Q141.6 -14.5 142.2 -17.3L144.3 -17.6L144.8 -17Q145.1 -16.7 145.3 -16.6Q145.5 -16.6 146.1 -16.6H156.2L155.4 -11.5H153L153.3 -0.2L150.1 0.4H148.9ZM160.7 -8.6Q160.7 -9.8 160.7 -10.2Q160.6 -10.6 160.4 -10.8Q160.2 -11 159.5 -11.4L157.2 -12.5Q157.7 -15.4 158.3 -17.1L159.2 -17.4Q161.7 -16.5 162.8 -15.9Q164 -15.2 164.5 -14.2Q165 -13.1 165 -11.2Q165 -8.9 164.6 -0.2L161.9 0.4H160.7ZM168.4 -10.9Q168.3 -11.6 168.2 -11.8Q168.1 -12.1 167.7 -12.6L167 -13.4Q167.6 -15.5 168.7 -17.2L169.5 -17.4Q170.2 -17.1 171.1 -16.4Q172 -15.8 172.3 -14.9Q172.7 -14.1 172.6 -12.3L172.4 -5Q173.2 -5 174.2 -5.2Q175.2 -5.4 175.8 -5.5Q177.1 -5.9 177.7 -6.4Q178.4 -6.9 178.6 -7.7Q178.9 -8.5 178.9 -9.9Q178.9 -11 178.7 -11.4Q178.5 -11.8 177.9 -11.9L174.5 -12.5Q174.9 -15.2 175.6 -17.3H176.5Q177.7 -17.2 179.6 -16.7Q181.2 -16.4 181.9 -15.4Q182.6 -14.4 182.6 -12.6Q182.6 -10.8 181.9 -7.3Q181.2 -3.8 180.6 -2.4Q179.1 -1.5 176.4 -0.7Q173.7 0.1 170.8 0.4H169.4ZM185.8 -9.4Q185.8 -10.5 185.7 -11Q185.6 -11.4 185.5 -11.7Q185.3 -11.9 185 -12.3L184.3 -12.9Q184.4 -13.5 184.7 -14.6Q185.1 -15.8 185.6 -17.1L186.5 -17.3L187.7 -16.8Q188 -16.7 188.4 -16.6Q188.7 -16.6 190.2 -16.6L193.8 -16.6Q195.3 -16.6 195.9 -16.6Q198.4 -16.6 199.4 -15.5Q200.5 -14.4 200.5 -11.8Q200.5 -9.8 199.9 -7.2Q199.3 -4.6 198.4 -2.7Q195.2 -0.4 188.6 0.4L186.8 0.4Q186.2 -4.2 185.8 -9.4ZM193.6 -5.6Q195.4 -6.1 196.1 -7Q196.8 -8 196.8 -9.7Q196.8 -10.8 196.5 -11.2Q196.2 -11.5 195.3 -11.6Q194.8 -11.7 192.4 -11.7Q190 -11.7 189.5 -11.6L189.8 -5Q192.3 -5.2 193.6 -5.6ZM202.6 -5H210.8V-7.1Q210.8 -7.9 210.7 -8.6Q210.7 -9.7 210.5 -10.3Q210.4 -10.9 210 -11.2Q209.5 -11.5 208.6 -11.5H205Q204.5 -11.5 202.8 -12.1Q203 -14.8 203.6 -17.3L205.7 -17.6L206.2 -17Q206.5 -16.7 206.7 -16.6Q206.9 -16.6 207.5 -16.6H209.6Q211.6 -16.6 212.6 -16Q213.7 -15.4 214.1 -14.1Q214.6 -12.8 214.6 -10.3Q214.6 -8.4 214.3 -5H216.4L216.2 0H202.3ZM224.3 -5H232.4V-7.1Q232.4 -7.9 232.4 -8.6Q232.3 -9.7 232.2 -10.3Q232 -10.9 231.6 -11.2Q231.2 -11.5 230.2 -11.5H226.6Q226.1 -11.5 224.5 -12.1Q224.7 -14.8 225.3 -17.3L227.3 -17.6L227.9 -17Q228.1 -16.7 228.4 -16.6Q228.6 -16.6 229.2 -16.6H231.2Q233.2 -16.6 234.3 -16Q235.3 -15.4 235.8 -14.1Q236.2 -12.8 236.2 -10.3Q236.2 -8.4 236 -5H238.1L237.8 0H224ZM253.4 -10.9Q252.7 -9 251.2 -5.8L252.7 -3.9Q252.4 -1.8 252.1 0H239.7L240.1 -5L247.4 -5Q243.6 -8.4 241.3 -10.8Q240.4 -11.8 239.3 -14.2Q240.2 -16.1 241.2 -17.2L242.4 -17.4L247.2 -11.2L248.9 -8.8Q249.7 -11.4 249.7 -11.6Q249.7 -11.8 249.6 -12Q249.4 -12.2 249.1 -12.4L247.2 -13.7Q248.3 -16.2 249.3 -17.4H250L251.5 -16.4Q252.7 -15.7 253.3 -14.9Q253.9 -14.1 253.9 -13Q253.9 -12.1 253.4 -10.9ZM259 -8.6Q259 -9.8 258.9 -10.2Q258.8 -10.6 258.6 -10.8Q258.4 -11 257.7 -11.4L255.4 -12.5Q255.9 -15.4 256.6 -17.1L257.4 -17.4Q259.9 -16.5 261 -15.9Q262.2 -15.2 262.7 -14.2Q263.2 -13.1 263.2 -11.2Q263.2 -8.9 262.8 -0.2L260.1 0.4H259ZM280 -12.7Q280 -11.2 279.3 -8.1Q278.6 -4.9 277.9 -3.2Q276.4 -1.9 273.1 -0.4Q269.9 1.1 266.2 2.1H265.1V-2.6Q267.9 -3.4 269.6 -4.1L267.7 -10.6Q267.5 -11.3 267.2 -11.6Q267 -11.9 266 -12.4L265.1 -13Q265.9 -15.3 266.8 -17.1L267.6 -17.3Q268.5 -17 269 -16.7Q270.3 -16.1 270.9 -15.2Q271.5 -14.2 271.9 -12.4Q272.2 -10.4 273.1 -5.4Q274.8 -6.1 275.3 -7.2Q275.9 -8.3 276 -10.5Q276 -11.3 275.8 -11.5Q275.7 -11.8 275.2 -12.1L273.4 -12.9Q274.3 -15.6 275 -17.2H275.7Q276.6 -16.9 277.2 -16.7Q278.8 -16.1 279.4 -15.2Q280 -14.3 280 -12.7Z' };
const MARK_H = 56, MARK_W = MARK_TEXT.w + 90;
// היכן לשים את הסימן: למטה בימין, בשמאל או באמצע (ואם הכל תפוס, למעלה), במקום שהכי פחות נוגע בטקסט ובקוד ה-QR
function markPlace(d, s, W, H) {
  const g = safeEdgeOf(d);
  // כשליש מהצד הקצר, בין 22 ל-48 מ"מ
  const w = Math.max(220, Math.min(480, Math.min(W, H) * 0.36)), k = w / MARK_W, h = MARK_H * k;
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
  const { x, y, k } = markPlace(d, s, W, H), R = MARK_W - 48;
  return `<g class="site-mark" transform="translate(${n(x)} ${n(y)}) scale(${k.toFixed(4)})">` +
    `<rect x="1" y="1" width="${n(MARK_W - 2)}" height="${MARK_H - 2}" rx="${MARK_H / 2 - 1}" fill="#FFFDF9" fill-opacity="0.94" stroke="#D9822B" stroke-width="1.6"/>` +
    `<g transform="translate(${n(R)} 10)"><circle cx="18" cy="18" r="13.5" fill="none" stroke="#f2b27a" stroke-width="2.4"/>` +
    `<circle cx="18" cy="18" r="9" fill="#d9822b"/><circle cx="34" cy="5" r="2.8" fill="none" stroke="#b8592a" stroke-width="2.2"/></g>` +
    `<path transform="translate(24 38)" d="${MARK_TEXT.d}" fill="#6B3F22"/></g>`;
}
// האם לחצו על הסימן שעל הכרטיס (פותח את חלון ההסרה)
function hitMark(el, e) {
  const m = el.querySelector('.site-mark');
  if (!m) return false;
  const r = m.getBoundingClientRect();
  return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
}
