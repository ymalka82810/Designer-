// כלים שמיוחדים לכרטיסים: גודל אחר במילימטרים, תאריך עברי, מילוי מהיר לפי סוג הכרטיס (הזמנה, כרטיס ביקור)
// וקוד QR על הכרטיס. נטען לפני שאר קבצי js ומשתמש בפונקציות שלו רק בזמן ריצה.

// ---------- גודל אחר ----------
function openCustomSize() {
  const [w0, h0] = customSize(state).mm;
  const body = openSheet('גודל אחר', `
    <p class="hint-small">מידות הכרטיס במילימטרים (בין ${CUSTOM_MM.min} ל-${CUSTOM_MM.max}).</p>
    <div class="custom-size">
      <label>רוחב <input id="csW" type="number" inputmode="numeric" min="${CUSTOM_MM.min}" max="${CUSTOM_MM.max}" value="${w0}"> מ"מ</label>
      <label>גובה <input id="csH" type="number" inputmode="numeric" min="${CUSTOM_MM.min}" max="${CUSTOM_MM.max}" value="${h0}"> מ"מ</label>
    </div>
    <div class="sheet-actions"><button id="csOk" class="btn btn-main">החלה</button></div>`);
  const get = id => Math.round(Math.min(CUSTOM_MM.max, Math.max(CUSTOM_MM.min, Number(body.querySelector(id).value) || 0)));
  body.querySelector('#csOk').onclick = () => {
    state.mm = [get('#csW'), get('#csH')];
    state.size = 'custom';
    closeSheet();
    changed();
  };
  body.querySelector('#csW').focus();
}

// ---------- תאריך עברי ----------
const GEM_ONES = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
const GEM_TENS = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
const GEM_HUNDREDS = ['', 'ק', 'ר', 'ש', 'ת', 'תק', 'תר', 'תש', 'תת', 'תתק'];
// מספר באותיות: 15 = ט״ו, 787 = תשפ״ז
function gematria(num) {
  let s = GEM_HUNDREDS[Math.floor(num / 100) % 10];
  const rest = num % 100;
  if (rest === 15) s += 'טו';
  else if (rest === 16) s += 'טז';
  else s += GEM_TENS[Math.floor(rest / 10)] + GEM_ONES[rest % 10];
  return s.length > 1 ? s.slice(0, -1) + '״' + s.slice(-1) : s + '׳';
}
// "כ״ה בכסלו תשפ״ז"
function hebrewDate(date) {
  try {
    const parts = new Intl.DateTimeFormat('he-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(date);
    const get = t => (parts.find(p => p.type === t) || {}).value || '';
    const day = Number(get('day')), year = Number(get('year'));
    const month = get('month');
    return `${gematria(day)} ${month.startsWith('ב') ? month : 'ב' + month} ${gematria(year % 1000)}`;
  } catch (e) {
    return '';
  }
}
const WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

// ---------- מילוי מהיר לפי סוג הכרטיס ----------
// טופס קטן שממלא את הטקסטים של הכרטיס. הטקסט נשאר רגיל, ואפשר לשנות אותו אחר כך בשדות.
const QUICK_FORMS = {
  invite: {
    title: 'פרטי האירוע',
    fields: [
      { id: 'date', label: 'תאריך', type: 'date' },
      { id: 'time', label: 'שעה', type: 'time' },
      { id: 'place', label: 'מקום', type: 'text', ph: 'אולם הגפן, רחוב הדקל 5, ירושלים' },
      { id: 'heb', label: 'להוסיף תאריך עברי', type: 'check', on: true },
    ],
    apply(v, f) {
      const lines = [];
      if (v.date) {
        const d = new Date(v.date + 'T12:00');
        const heb = v.heb ? hebrewDate(d) : '';
        lines.push(`ביום ${WEEKDAYS[d.getDay()]}${heb ? `, ${heb}` : ''}`);
        lines.push(`${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}${v.time ? `, בשעה ${v.time}` : ''}`);
      } else if (v.time) lines.push(`בשעה ${v.time}`);
      if (!lines.length && !v.place) return false;
      // שורת הפתיחה של ההזמנה נשארת, ופרטי האירוע באים אחריה
      const first = (f.body.text.split('\n')[0] || '').trim();
      const keepFirst = first && !/^ביום |^\d|^בשעה /.test(first) ? [first] : [];
      if (lines.length) f.body.text = [...keepFirst, ...lines].join('\n');
      if (v.place) f.sign.text = v.place;
      return true;
    },
  },
  business: {
    title: 'פרטים לכרטיס ביקור',
    fields: [
      { id: 'name', label: 'שם', type: 'text', ph: 'ישראל ישראלי' },
      { id: 'role', label: 'עיסוק', type: 'text', ph: 'עיצוב והדפסה' },
      { id: 'phone', label: 'טלפון', type: 'tel', ph: '050-0000000' },
      { id: 'email', label: 'מייל', type: 'email', ph: '' },
      { id: 'site', label: 'אתר או כתובת', type: 'text', ph: '' },
      { id: 'qr', label: 'קוד QR לשמירת איש הקשר (בגב)', type: 'check', on: false },
    ],
    apply(v, f, card) {
      if (!v.name && !v.role && !v.phone && !v.email && !v.site) return false;
      if (v.name) f.title.text = v.name;
      f.body.text = [v.role, v.phone].filter(Boolean).join(' · ');
      f.sign.text = [v.email, v.site].filter(Boolean).join('\n');
      if (v.qr) {
        const vcard = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${v.name || ''}`, v.role && `TITLE:${v.role}`, v.phone && `TEL:${v.phone}`,
          v.email && `EMAIL:${v.email}`, v.site && (/^https?:|www\./.test(v.site) ? `URL:${v.site}` : `ADR:;;${v.site}`), 'END:VCARD']
          .filter(Boolean).join('\n');
        card.sides.back.qr = { text: vcard, pos: 'c', size: 'l' };
      }
      return true;
    },
  },
};
const quickValues = {}; // מה שמילאו בטופס, לפי עיצוב (רק בזיכרון)

function buildQuickFill() {
  const box = document.getElementById('quickFill');
  if (!box) return;
  const form = QUICK_FORMS[state.kind];
  box.hidden = !form || sideKey !== 'front';
  if (box.hidden) { box.innerHTML = ''; return; }
  const v = quickValues[state.id] || (quickValues[state.id] = Object.fromEntries(form.fields.map(x => [x.id, x.type === 'check' ? !!x.on : ''])));
  box.innerHTML = `<details class="quick"${box.dataset.open === '1' ? ' open' : ''}><summary>${form.title}: מילוי מהיר</summary>
    <div class="quick-grid">${form.fields.map(x => x.type === 'check'
      ? `<label class="quick-check"><input type="checkbox" data-q="${x.id}"${v[x.id] ? ' checked' : ''}> ${x.label}</label>`
      : `<label>${x.label}<input type="${x.type}" data-q="${x.id}" value="${escapeXml(v[x.id] || '')}" placeholder="${escapeXml(x.ph || '')}"></label>`).join('')}</div>
    <button class="btn btn-main btn-inline" id="quickApply">מילוי הכרטיס</button>
    <p class="hint-small">${state.cards.length > 1 ? 'ממלא את הכרטיס הנוכחי. ' : ''}אפשר לשנות את הטקסט אחר כך בשדות שלמטה.</p></details>`;
  box.querySelector('details').ontoggle = e => (box.dataset.open = e.target.open ? '1' : '');
  for (const inp of box.querySelectorAll('[data-q]')) inp.oninput = inp.onchange = () => (v[inp.dataset.q] = inp.type === 'checkbox' ? inp.checked : inp.value.trim());
  box.querySelector('#quickApply').onclick = () => {
    const card = curCard();
    if (!form.apply(v, card.sides.front.fields, card)) return toast('עוד לא מילאתם פרטים');
    buildFields();
    changed();
    toast(v.qr && state.kind === 'business' ? 'הפרטים נכנסו לכרטיס, וקוד ה-QR נוסף בגב' : 'הפרטים נכנסו לכרטיס');
  };
}

// ---------- קוד QR ----------
// side.qr = { text, pos: 'br'|'bl'|'tr'|'tl'|'c', size: 's'|'m'|'l' }
// הספרייה (qrcode-generator, MIT) נטענת רק כשיש קוד QR
const QR_SIZES = { s: 160, m: 220, l: 300 }; // 1.6, 2.2, 3 ס"מ
const QR_POS = [['tr', 'למעלה מימין'], ['tl', 'למעלה משמאל'], ['c', 'באמצע'], ['br', 'למטה מימין'], ['bl', 'למטה משמאל']];
let qrLib = null;
function loadQr() {
  if (window.qrcode) return Promise.resolve();
  if (!qrLib) qrLib = new Promise((resolve, reject) => {
    const sc = document.createElement('script');
    sc.src = 'vendor/qrcode-generator-2.0.4.js';
    sc.onload = () => { qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8']; resolve(); };
    sc.onerror = e => { qrLib = null; reject(e); };
    document.head.appendChild(sc);
  });
  return qrLib;
}
const hasQr = list => list.some(d => d.cards.some(c => Object.values(c.sides).some(s => s.qr && s.qr.text)));
async function qrReady(list) {
  if (hasQr(list)) await loadQr().catch(() => {});
}

const qrCache = new Map();
function qrModules(text) {
  if (qrCache.has(text)) return qrCache.get(text);
  const q = qrcode(0, 'M');
  q.addData(text, 'Byte');
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  const out = { n, d };
  qrCache.set(text, out);
  return out;
}
function qrBox(d, s) {
  const { w: W, h: H } = sizeOf(d);
  const q = s.qr;
  const size = Math.min(QR_SIZES[q.size] || QR_SIZES.m, Math.min(W, H) * 0.6);
  const m = Math.max(60, safeEdgeOf(d));
  const pos = q.pos || 'br';
  const x = pos === 'c' ? (W - size) / 2 : pos.endsWith('r') ? W - m - size : m;
  const y = pos === 'c' ? (H - size) / 2 : pos.startsWith('t') ? m : H - m - size;
  return { x, y, size };
}
// מצויר אחרי החלפת הצבעים, תמיד כהה על לבן, כדי שייסרק טוב
function qrSvg(d, s) {
  if (!s.qr || !s.qr.text || !window.qrcode) {
    if (s.qr && s.qr.text) loadQr().then(() => render()).catch(() => {});
    return '';
  }
  let mod;
  try { mod = qrModules(s.qr.text); } catch (e) { return ''; } // טקסט ארוך מדי
  const b = qrBox(d, s);
  const quiet = 2; // שוליים לבנים סביב הקוד, במודולים
  const k = b.size / (mod.n + quiet * 2);
  return `<g class="qr"><rect x="${n(b.x)}" y="${n(b.y)}" width="${n(b.size)}" height="${n(b.size)}" rx="${n(k * 1.2)}" fill="#FFFFFF"/>` +
    `<path transform="translate(${n(b.x + quiet * k)} ${n(b.y + quiet * k)}) scale(${n(k)})" d="${mod.d}" fill="#1A1410" shape-rendering="crispEdges"/></g>`;
}

function buildQrPanel() {
  const box = document.getElementById('qrBox');
  if (!box) return;
  const s = side();
  const q = s.qr || null;
  const kindHint = state.kind === 'business' ? 'למשל קישור לאתר, או פרטי איש קשר' : state.kind === 'invite' ? 'למשל קישור למפה או לאישור הגעה' : 'קישור, טלפון או כל טקסט';
  box.innerHTML = `<div class="label-line">קוד QR</div>
    <div class="qr-row"><input id="qrText" type="text" dir="auto" placeholder="${kindHint}" value="${escapeXml(q && !q.text.startsWith('BEGIN:VCARD') ? q.text : '')}">
      ${q ? '<button id="qrDel" class="btn btn-light btn-inline" title="להסיר את הקוד">✕</button>' : ''}</div>
    ${q && q.text.startsWith('BEGIN:VCARD') ? '<p class="hint-small">בצד הזה יש קוד QR עם פרטי איש הקשר. כתיבה בשדה תחליף אותו.</p>' : ''}
    ${q ? `<div class="chips qr-pos">${QR_POS.map(([id, l]) => `<button class="chip${(q.pos || 'br') === id ? ' active' : ''}" data-pos="${id}">${l}</button>`).join('')}</div>
      <div class="chips qr-size">${[['s', 'קטן'], ['m', 'בינוני'], ['l', 'גדול']].map(([id, l]) => `<button class="chip${(q.size || 'm') === id ? ' active' : ''}" data-size="${id}">${l}</button>`).join('')}</div>` : ''}`;
  const inp = box.querySelector('#qrText');
  inp.onchange = () => {
    const t = inp.value.trim();
    if (!t) { delete s.qr; }
    else s.qr = { pos: 'br', size: 'm', ...(s.qr || {}), text: t };
    loadQr().catch(() => toast('לא הצלחתי לטעון את יצירת קוד ה-QR'));
    changed();
    buildQrPanel();
  };
  const del = box.querySelector('#qrDel');
  if (del) del.onclick = () => { delete s.qr; changed(); buildQrPanel(); };
  box.querySelectorAll('[data-pos]').forEach(b => (b.onclick = () => { s.qr.pos = b.dataset.pos; changed(); buildQrPanel(); }));
  box.querySelectorAll('[data-size]').forEach(b => (b.onclick = () => { s.qr.size = b.dataset.size; changed(); buildQrPanel(); }));
}

// ---------- סדרה מרשימת שמות ----------
// מדביקים רשימה (שם בכל שורה) ומקבלים כרטיס לכל שם, בעיצוב של הכרטיס הנוכחי.
// אם בשדה שנבחר כתוב {שם}, רק המילה הזו מתחלפת (למשל "לכבוד {שם}"). אחרת השם מחליף את כל הטקסט בשדה.
const NAME_TOKEN = '{שם}';
function openNameList() {
  const front = curCard().sides.front;
  const keys = fieldKeys(front);
  const withToken = keys.find(k => front.fields[k].text.includes(NAME_TOKEN));
  let key = withToken || 'title';
  const body = openSheet('סדרה מרשימת שמות', `
    <p class="hint-small">שם בכל שורה. כל שם יקבל כרטיס משלו, בעיצוב של הכרטיס הנוכחי (עד ${MAX_CARDS} כרטיסים).
      כדי לשים את השם בתוך משפט, כתבו בשדה <b>${NAME_TOKEN}</b>, למשל "לכבוד ${NAME_TOKEN}".</p>
    <textarea id="nlText" class="nl-text" rows="7" placeholder="משפחת כהן&#10;משפחת לוי&#10;דני ורותי"></textarea>
    <div class="label-line">איפה לשים את השם</div>
    <div class="chips" id="nlField">${keys.map(k => `<button class="chip${k === key ? ' active' : ''}" data-k="${k}">${escapeXml(fieldLabel(front, k))}</button>`).join('')}</div>
    <p class="nl-count hint-small" id="nlCount"></p>
    <div class="sheet-actions"><button id="nlOk" class="btn btn-main" disabled>יצירת הסדרה</button></div>`);
  const ta = body.querySelector('#nlText'), ok = body.querySelector('#nlOk'), cnt = body.querySelector('#nlCount');
  const names = () => ta.value.split('\n').map(x => x.trim()).filter(Boolean);
  const update = () => {
    const n = names().length;
    ok.disabled = !n;
    cnt.textContent = !n ? '' : n > MAX_CARDS ? `${n} שמות. ייווצרו רק ${MAX_CARDS} הראשונים.` : `${n} כרטיסים ייווצרו${state.cards.length > 1 ? ` (במקום ${state.cards.length} הכרטיסים שיש עכשיו)` : ''}.`;
  };
  ta.oninput = update;
  body.querySelectorAll('#nlField .chip').forEach(b => (b.onclick = () => {
    key = b.dataset.k;
    body.querySelectorAll('#nlField .chip').forEach(x => x.classList.toggle('active', x === b));
  }));
  ok.onclick = () => {
    const list = names().slice(0, MAX_CARDS);
    if (!list.length) return;
    keepVersion('לפני יצירת סדרה מרשימה');
    const base = structuredClone(curCard());
    const tpl = base.sides.front.fields[key].text;
    state.cards = list.map(name => {
      const c = structuredClone(base);
      c.sides.front.fields[key].text = tpl.includes(NAME_TOKEN) ? tpl.split(NAME_TOKEN).join(name) : name;
      return c;
    });
    cardIdx = 0;
    closeSheet();
    buildFields();
    buildColors();
    changed();
    toast(`נוצרו ${list.length} כרטיסים, אחד לכל שם. אפשר לחזור אחורה עם ↶`, 4000);
  };
  ta.focus();
}
