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
// סוגי אירועים להזמנה: נוסח הפתיחה (עם הורים מזמינים או בלי), כותרת קבועה כשאין בה שמות, ושמות לשתי השעות
const EVENTS = [
  { id: 'wedding', name: 'חתונה', open: p => p ? 'בשמחה רבה ובהודיה לה׳\nאנו מתכבדים להזמינכם\nלשמחת נישואי ילדינו' : 'בשמחה רבה\nאנו שמחים להזמינכם\nלחגוג איתנו את חתונתנו', t1: 'קבלת פנים', t2: 'חופה וקידושין' },
  { id: 'engage', name: 'אירוסין', open: p => p ? 'בשמחה רבה\nאנו מתכבדים להזמינכם\nלשמחת אירוסי ילדינו' : 'בשמחה רבה\nאנו שמחים להזמינכם\nלשמחת האירוסין שלנו', t1: 'קבלת פנים', t2: 'תחילת הטקס' },
  { id: 'bar', name: 'בר מצווה', open: () => 'בשמחה ובהודיה לה׳\nאנו מזמינים אתכם\nלשמחת בר המצווה של בננו', t1: 'קבלת פנים', t2: 'תחילת הטקס' },
  { id: 'bat', name: 'בת מצווה', open: () => 'בשמחה ובהודיה לה׳\nאנו מזמינים אתכם\nלשמחת בת המצווה של בתנו', t1: 'קבלת פנים', t2: 'תחילת הטקס' },
  { id: 'brit', name: 'ברית', title: 'ברית מילה', open: () => 'בשמחה ובהודיה לה׳\nאנו מזמינים אתכם\nלהשתתף בברית המילה של בננו', t1: 'קבלת פנים', t2: 'הברית' },
  { id: 'simchat-bat', name: 'שמחת בת', title: 'שמחת בת', open: () => 'בשמחה ובהודיה לה׳\nאנו מזמינים אתכם\nלשמחת הולדת בתנו', t1: 'קבלת פנים', t2: 'תחילת הטקס' },
  { id: 'henna', name: 'חינה', open: () => 'בשמחה רבה\nאנו מזמינים אתכם\nלערב החינה', t1: 'קבלת פנים', t2: 'תחילת הטקס' },
  { id: 'sheva', name: 'שבע ברכות', title: 'שבע ברכות', open: () => 'נשמח לראותכם\nבסעודת שבע ברכות\nלכבוד החתן והכלה', t1: 'בשעה', t2: 'ברכות' },
  { id: 'birthday', name: 'יום הולדת', open: () => 'מזמינים אתכם\nלחגוג איתנו יום הולדת', t1: 'בשעה', t2: 'הפתעה' },
  { id: 'other', name: 'אחר', open: null, t1: 'בשעה', t2: 'שעה נוספת' },
];
const eventOf = id => EVENTS.find(e => e.id === id) || EVENTS[EVENTS.length - 1];

// התאריך העברי מתחלף בשקיעה: אירוע בערב, אחרי השקיעה, כבר שייך לתאריך העברי של מחר ("אור ל...")
function eventDateLines(v) {
  const lines = [];
  if (!v.date) return lines;
  const d = new Date(v.date + 'T12:00');
  let heb = '';
  if (v.heb) {
    if (v.night) { const next = new Date(d); next.setDate(d.getDate() + 1); heb = `אור ל${hebrewDate(next)}`; }
    else heb = hebrewDate(d);
  }
  lines.push(`ביום ${WEEKDAYS[d.getDay()]}${heb ? `, ${heb}` : ''}`);
  lines.push(`${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`);
  return lines;
}
function eventTimeLines(v, ev) {
  if (v.time && v.time2) return [`${ev.t1}: ${v.time}`, `${ev.t2}: ${v.time2}`];
  const t = v.time || v.time2;
  return t ? [`בשעה ${t}`] : [];
}

// שדות נוספים שהמילוי המהיר מנהל בעצמו: שמות ההורים בשני טורים, ובס"ד בפינה
const PARENT_KEYS = ['par1', 'par2'];
function setExtraField(s, key, text, props) {
  if (!text) { delete s.fields[key]; return; }
  const f = s.fields[key] || (s.fields[key] = { text: '', font: null, scale: 1, type: 'body', ...props });
  f.text = text;
}
// טורי ההורים יושבים מעל הכותרת. השורה הראשונה שלהם נמצאת בגובה אחיד, גם כשבאחד הטורים יש יותר שורות
function placeParents(d, s) {
  const keys = PARENT_KEYS.filter(k => s.fields[k]);
  if (!keys.length) return;
  for (const k of keys) s.fields[k].dy = 0;
  const t = fieldStyle(d, s, 'title');
  const tl = layoutText(s.fields.title.text, t).filter(l => l.text);
  const titleTop = (tl.length ? tl[0].y : t.y) - t.size * 0.95;
  const st = fieldStyle(d, s, keys[0]);
  const count = k => layoutText(s.fields[k].text, fieldStyle(d, s, k)).filter(l => l.text).length;
  const rows = Math.max(...keys.map(count));
  const lh = st.size * LINE_HEIGHT;
  // קו הבסיס של השורה הראשונה, משותף לשני הטורים, כך שהשורה האחרונה נגמרת קצת מעל הכותרת
  const first = Math.max(st.size * 1.6, titleTop - st.size * 0.7 - (rows - 1) * lh);
  for (const k of keys) {
    const fs = fieldStyle(d, s, k);
    const want = first + (count(k) - 1) * lh / 2 - fs.size * 0.35; // layoutText ממרכז את השורות סביב y
    s.fields[k].dy = s.fields[k].dy0 = Math.round(want - fs.y);
  }
}

// טופס קטן שממלא את הטקסטים של הכרטיס. הטקסט נשאר רגיל, ואפשר לשנות אותו אחר כך בשדות.
const QUICK_FORMS = {
  invite: {
    title: 'פרטי האירוע',
    fields: [
      { id: 'event', label: 'סוג האירוע', type: 'choice', options: EVENTS.map(e => [e.id, e.name]), def: 'wedding' },
      { id: 'names', label: 'בעלי השמחה', type: 'text', ph: 'נועה ויונתן' },
      { id: 'par1', label: 'הורים (בצד ימין)', type: 'text', ph: 'שרה ויוסף כהן' },
      { id: 'par2', label: 'הורים (בצד שמאל)', type: 'text', ph: 'רחל ודוד לוי' },
      { id: 'date', label: 'תאריך', type: 'date' },
      { id: 'time', label: 'שעה (קבלת פנים)', type: 'time' },
      { id: 'time2', label: 'שעה שנייה (חופה, טקס)', type: 'time' },
      { id: 'place', label: 'מקום', type: 'text', ph: 'אולם הגפן, רחוב הדקל 5, ירושלים' },
      { id: 'heb', label: 'להוסיף תאריך עברי', type: 'check', on: true },
      { id: 'night', label: 'האירוע אחרי השקיעה (התאריך העברי של הלילה)', type: 'check', on: false },
      { id: 'bsd', label: 'בס״ד בפינה', type: 'check', on: false },
    ],
    apply(v, f, card) {
      const s = card.sides.front;
      const ev = eventOf(v.event);
      const both = !!(v.par1 && v.par2);
      const lines = [...eventDateLines(v), ...eventTimeLines(v, ev)];
      const any = lines.length || v.place || v.names || v.par1 || v.par2 || ev.open;
      if (!any) return false;
      let body;
      if (ev.open) {
        body = [ev.open(!!(v.par1 || v.par2)), ...(ev.title && v.names ? [v.names] : []), '', ...lines];
        if (v.par1 && !both) body.push('', v.par1);
        if (v.par2 && !both) body.push('', v.par2);
        while (body[body.length - 1] === '') body.pop();
        f.body.text = body.join('\n');
      } else if (lines.length) {
        // "אחר": שורת הפתיחה שכתבו נשארת, ופרטי האירוע באים אחריה
        const first = (f.body.text.split('\n')[0] || '').trim();
        const keepFirst = first && !/^ביום |^\d|^בשעה /.test(first) ? [first] : [];
        f.body.text = [...keepFirst, ...lines].join('\n');
      }
      if (ev.title) f.title.text = ev.title;
      else if (v.names) f.title.text = v.names;
      if (v.place) f.sign.text = v.place;
      setExtraField(s, 'par1', both ? v.par1 : '', { col: 'r', label: 'הורים מימין' });
      setExtraField(s, 'par2', both ? v.par2 : '', { col: 'l', label: 'הורים משמאל' });
      if (both) placeParents(state, s);
      setExtraField(s, 'bsd', v.bsd ? 'בס״ד' : '', { col: 'corner', scale: 0.55, label: 'בס״ד' });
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
  const v = quickValues[state.id] || (quickValues[state.id] = Object.fromEntries(form.fields.map(x => [x.id, x.type === 'check' ? !!x.on : x.def || ''])));
  box.innerHTML = `<details class="quick"${box.dataset.open === '1' ? ' open' : ''}><summary>${form.title}: מילוי מהיר</summary>
    <div class="quick-grid">${form.fields.map(x => x.type === 'choice'
      ? `<div class="quick-choice"><span>${x.label}</span><div class="chips">${x.options.map(([id, l]) => `<button type="button" class="chip${v[x.id] === id ? ' active' : ''}" data-qc="${x.id}" data-v="${id}">${l}</button>`).join('')}</div></div>`
      : x.type === 'check'
      ? `<label class="quick-check"><input type="checkbox" data-q="${x.id}"${v[x.id] ? ' checked' : ''}> ${x.label}</label>`
      : `<label>${x.label}<input type="${x.type}" data-q="${x.id}" value="${escapeXml(v[x.id] || '')}" placeholder="${escapeXml(x.ph || '')}"></label>`).join('')}</div>
    <button class="btn btn-main btn-inline" id="quickApply">מילוי הכרטיס</button>
    <p class="hint-small">${state.cards.length > 1 ? 'ממלא את הכרטיס הנוכחי. ' : ''}אפשר לשנות את הטקסט אחר כך בשדות שלמטה.</p></details>`;
  box.querySelector('details').ontoggle = e => (box.dataset.open = e.target.open ? '1' : '');
  for (const b of box.querySelectorAll('[data-qc]')) b.onclick = () => {
    v[b.dataset.qc] = b.dataset.v;
    box.querySelectorAll(`[data-qc="${b.dataset.qc}"]`).forEach(x => x.classList.toggle('active', x === b));
  };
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
  // קוד QR רק בסוגים שבהם הוא שימושי (wizard.js, KIND_FEATURES), או כשכבר יש קוד בצד הזה
  box.hidden = !hasFeature('qr');
  if (box.hidden) { box.innerHTML = ''; return; }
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

// ---------- סט לאירוע ----------
// מההזמנה יוצאים כרטיסים נלווים באותו עיצוב: אותן תבניות, גופנים, פלטה ופינות. כל אחד הוא עיצוב נפרד ב"העיצובים שלי".
const SET_PARTS = [
  { id: 'place', label: 'כרטיסי ישיבה', note: 'אחר כך: "סדרה מרשימת שמות" בכרטיס הזה' },
  { id: 'table', label: 'מספרי שולחן', count: true },
  { id: 'menu', label: 'תפריט' },
  { id: 'thanks', label: 'כרטיס תודה' },
];
function matchingDesign(kindId, src, name) {
  const d = newDesign(kindId);
  const from = src.cards[0].sides.front;
  const copyLook = s => {
    s.layers = from.layers.slice();
    s.rot = structuredClone(from.rot || {});
    s.seed = from.seed || 0;
    s.color = from.color || null;
    for (const k of ['mix', 'bri', 'fade']) if (from[k]) s[k] = structuredClone(from[k]);
    if (from.items) s.items = structuredClone(from.items);
    if (from.edits) s.edits = structuredClone(from.edits);
    FIELD_KEYS.forEach(k => (s.fields[k].font = from.fields[k].font || null));
  };
  copyLook(d.cards[0].sides.front);
  for (const k of ['palette', 'palColors', 'corners', 'foil']) if (src[k] != null) d[k] = structuredClone(src[k]);
  d.name = name;
  d.setOf = src.setOf || src.id; // הסרת הסימן מההזמנה כוללת את כל הסט (plan.js)
  return { d, copyLook };
}
function openEventSet() {
  const src = state;
  const base = designName(src);
  const body = openSheet('סט תואם לאירוע', `
    <p class="hint-small">כל כרטיס נוצר כעיצוב נפרד ב"העיצובים שלי", באותו עיצוב כמו ההזמנה. אחר כך אפשר לשנות כל אחד מהם בנפרד.</p>
    <div class="set-parts">${SET_PARTS.map(p => `<label class="quick-check"><input type="checkbox" data-part="${p.id}" checked> ${p.label}
      ${p.count ? `<input id="setTables" class="set-count" type="number" inputmode="numeric" min="1" max="${MAX_CARDS}" value="10"> שולחנות` : ''}
      ${p.note ? `<small class="hint-small">${p.note}</small>` : ''}</label>`).join('')}</div>
    <div class="sheet-actions"><button id="setOk" class="btn btn-main">יצירת הסט</button></div>`);
  body.querySelector('#setOk').onclick = () => {
    const want = new Set([...body.querySelectorAll('[data-part]:checked')].map(x => x.dataset.part));
    if (!want.size) return toast('לא נבחר אף כרטיס');
    const tables = Math.min(MAX_CARDS, Math.max(1, Math.round(Number(body.querySelector('#setTables').value) || 1)));
    const made = [];
    if (want.has('place')) {
      made.push(matchingDesign('place', src, `${base} · כרטיסי ישיבה`).d);
    }
    if (want.has('table')) {
      const { d, copyLook } = matchingDesign('table', src, `${base} · מספרי שולחן`);
      copyLook(d.cards[0].sides.back);
      const one = d.cards[0];
      d.cards = Array.from({ length: tables }, (_, i) => {
        const c = structuredClone(one);
        for (const side of ['front', 'back']) c.sides[side].fields.title.text = `שולחן ${i + 1}`;
        return c;
      });
      made.push(d);
    }
    if (want.has('menu')) made.push(matchingDesign('menu', src, `${base} · תפריט`).d);
    if (want.has('thanks')) made.push(matchingDesign('thanks', src, `${base} · תודה`).d);
    for (const d of made) { d.saved = true; designs.unshift(d); }
    closeSheet();
    refreshGallery('mine', ...made);
    toast(`נוצרו ${made.length} עיצובים תואמים ב"העיצובים שלי"`, 4000);
  };
}

// ---------- הטבעה מתכתית ----------
function buildFoil() {
  const box = document.getElementById('foilBox');
  if (!box) return;
  const cur = state.foil || null;
  // תפריט נפתח, כמו בחירת הגודל
  dropdown(box, FOILS.map(([id, l]) => ddOpt(id || '', id ? l : 'בלי הטבעה', '', '', { attrs: ` data-foil="${id || ''}"` })), cur || '', v => {
    if (v) state.foil = v; else delete state.foil;
    changed();
  });
  // באיזו מתכת: רק כשיש הטבעה של טקסט
  const mbox = document.getElementById('foilMetalBox');
  if (mbox) {
    if (!cur) mbox.innerHTML = '';
    else dropdown(mbox, Object.entries(FOIL_METALS).map(([id, [name, col]]) =>
      ddOpt(id, name, '', `<i class="foil-dot" style="background:${cssFill('fx:' + id)}"></i>`, { attrs: ` data-metal="${id}"` })), foilMetal(state), v => {
      if (v === 'gold') delete state.foilMetal; else state.foilMetal = v;
      changed();
    });
  }
  // הסבר על שכבות ההטבעה: כשיש הטבעה של טקסט, או צבע מתכת (זהב, כסף...) מהצבעים המיוחדים
  const metals = metalsIn(state), kinds = [...new Set([...(cur ? [foilMetal(state)] : []), ...metals])];
  const hint = document.getElementById('foilHint');
  hint.hidden = !kinds.length;
  if (kinds.length) {
    const names = kinds.map(k => FOIL_KINDS[k]).join(', ');
    hint.innerHTML = `<b>הטבעה (${escapeXml(names)}): עמוד נפרד לכל צבע מתכת</b>
      <span>בקובץ לבית דפוס נוסף אחרי כל צד עמוד "שכבת הטבעה" לכל צבע מתכת: בשחור מסומן בדיוק איפה להטביע, באותו גודל ובאותו מקום כמו בכרטיס.</span>
      <span><b>למה בנפרד?</b> צבע מתכתי מבריק לא מודפס בדיו כמו שאר הצבעים. בית הדפוס מכין מהעמוד הזה תבנית (גלופה), ומטביע עליה ניילון מתכתי (פויל) בחום ובלחץ, רק במקום שמסומן בשחור. שאר הכרטיס מודפס רגיל, וההטבעה באה מעליו. לכל צבע מתכת יש גליל פויל ותבנית משלו, ולכן כל אחד בעמוד נפרד.</span>
      <span><b>חשוב לבקש:</b> כששולחים את הקובץ, אומרים לבית הדפוס במפורש "הטבעת ${escapeXml(names)}, לפי עמודי שכבת ההטבעה". זה שירות נוסף שלא כל בית דפוס עושה ושעולה תוספת. בלי הבקשה, הם עלולים להדפיס את עמודי השכבה כעמודים רגילים בשחור.</span>`;
  }
}
