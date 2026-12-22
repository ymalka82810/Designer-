// הגדרות התצוגה, ערכות צבעים שיוצרים לבד ודף ההגדרות.
// חלק מקוד האתר (לפני כן app.js אחד). כל הקבצים חולקים את אותם משתנים גלובליים, ונטענים לפי הסדר ב-index.html.

// ---------- הגדרות ----------
// נשמרות בחשבון של המשתמש המחובר (Firestore, users/{uid}: settings, palettes). לאורח הן נשמרות רק עד שסוגרים את הדף.
const DEFAULT_SETTINGS = { theme: 'warm', mode: 'day', view: 'stack', cardSize: 'm', shadow: 'soft', peek: true, drag: true, motion: true, advanced: false };
// עותק גם בדפדפן: ההגדרות חלות מיד בפתיחת האתר, ולא חוזרות לברירת המחדל עד שהחשבון נטען (או אם שמירה בענן נכשלה)
const SETTINGS_KEY = 'card-studio-settings';
let settings = { ...DEFAULT_SETTINGS };
try { const v = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null'); if (v && typeof v === 'object') settings = { ...DEFAULT_SETTINGS, ...v }; } catch (e) {}
const keepSettingsLocal = () => { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {} };
const SHADOWS = {
  none: 'none',
  soft: '0 12px 34px color-mix(in srgb, var(--shade) 25%, transparent)',
  deep: '0 22px 50px color-mix(in srgb, var(--shade) 42%, transparent), 0 4px 10px color-mix(in srgb, var(--shade) 25%, transparent)',
};
const CARD_K = { s: 0.78, m: 1, l: 1.22 }; // גודל הכרטיס בהגדרות
const darkQuery = matchMedia('(prefers-color-scheme: dark)');

function applySettings(redraw = true) {
  const root = document.documentElement;
  const pal = (allPalettes().find(p => p.id === settings.theme) || PALETTES[0]).colors;
  for (const k of Object.keys(PALETTE)) root.style.setProperty('--p-' + k, fxBase(pal[k]));
  const night = settings.mode === 'night' || (settings.mode === 'auto' && darkQuery.matches);
  root.classList.toggle('night', night);
  root.style.setProperty('--card-k', CARD_K[settings.cardSize] || 1);
  root.style.setProperty('--card-shadow', SHADOWS[settings.shadow] || SHADOWS.soft);
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = fxBase(night ? pal.dark : pal.orange);
  document.body.classList.toggle('view-row', settings.view === 'row');
  document.body.classList.toggle('view-grid', settings.view === 'grid');
  document.body.classList.toggle('no-motion', settings.motion === false);
  applyPanelW();
  if (redraw) { buildColors(); render(); }
}

// ההגדרות, ערכות הצבעים והתבניות שלי נשמרות יחד במסמך של המשתמש.
// אם השמירה נכשלת אומרים את זה ומנסים שוב (קודם זה נכשל בשקט, ותבניות חדשות נעלמו אחרי רענון)
let settingsDirty = false, settingsError = 0;
// האם אפשר לשמור את התבניות באוסף משלהן. false אם כללי האבטחה החדשים עוד לא פורסמו ב-Firebase:
// אז הן נשמרות כמו קודם במסמך המשתמש, ושום דבר לא הולך לאיבוד
let templatesInCloud = false;
let settingsSaving = 0; // שמירות שיצאו לענן ועוד לא הסתיימו
const settingsPending = () => settingsDirty || settingsSaving > 0;
function saveSettings() {
  clearTimeout(saveSettings.t);
  keepSettingsLocal();
  if (account !== 'user') return;
  settingsDirty = true;
  saveSettings.t = setTimeout(flushSettings, 600);
}
async function flushSettings() {
  clearTimeout(saveSettings.t);
  if (account !== 'user' || !settingsDirty) return;
  settingsDirty = false;
  settingsSaving++;
  try {
    const meta = { settings, palettes: customPalettes };
    if (templatesInCloud) {
      // התבניות באוסף משלהן. אחרי שהן שם, מרוקנים את הרשימה הישנה שבמסמך המשתמש
      await Cloud.syncTemplates(myTemplates);
      meta.templates = [];
    } else meta.templates = myTemplates;
    await Cloud.setMeta(meta);
  } catch (e) {
    console.warn('שמירת ההגדרות נכשלה', e);
    if (account !== 'user') return;
    settingsDirty = true;
    const big = e && e.code === 'too-large';
    if (Date.now() - settingsError > (big ? 60000 : 15000)) {
      settingsError = Date.now();
      toast(big ? 'התבניות שלי גדולות מדי לשמירה בענן. כדאי למחוק תבנית קווים שלא צריך, או לצייר אותה עם פחות פרטים'
        : 'ההגדרות והתבניות שלי לא נשמרו בענן. ננסה שוב עוד רגע', big ? 9000 : 4000);
    }
    if (!big) saveSettings.t = setTimeout(flushSettings, 8000);
  } finally {
    settingsSaving--;
  }
}
function setSetting(key, value) {
  settings[key] = value;
  applySettings();
  buildSettingsPage();
  saveSettings();
}

// ---------- ערכות צבעים שיוצרים לבד ----------
// בוחרים ארבעה צבעים (רקע, ראשי, משני, כהה), ושאר הגוונים מחושבים מהם
let customPalettes = []; // [{ id, name, base: { cream, orange, rust, dark }, colors }]
const allPalettes = () => [...PALETTES, ...customPalettes];
const hexRgb = h => (h = fxBase(h), [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
const mixHex = (a, b, t) => '#' + hexRgb(a).map((v, i) => Math.round(v * (1 - t) + hexRgb(b)[i] * t).toString(16).padStart(2, '0')).join('').toUpperCase();
function derivePalette({ cream, orange, rust, dark }) {
  return { cream, sand: mixHex(cream, orange, 0.28), peach: mixHex(cream, orange, 0.6), orange, rust, brown: mixHex(dark, rust, 0.45), dark };
}
const PAL_ROLES = [
  { key: 'cream', label: 'רקע', colors: ['#FBF3E6', '#FFFFFF', '#F6F3E8', '#F1F6F4', '#F2F4F5', '#FBF7EE', '#FDF0F0', '#F3F0FA', '#EEF4FB', '#FFF8E1', '#F5F0E6', '#EDEDED'] },
  { key: 'orange', label: 'צבע ראשי', colors: ['#D9822B', '#E07A5F', '#C9A050', '#E9C46A', '#D4A373', '#3E8E7E', '#2A9D8F', '#5C7E92', '#577590', '#7E8C4B', '#C0504D', '#BC4749', '#B5838D', '#9C6644', '#6D6875', '#8C8C8C'] },
  { key: 'rust', label: 'צבע משני', colors: ['#B8592A', '#A67C2E', '#7F5539', '#9A031E', '#8E3B46', '#2B6B5F', '#264653', '#3E5C70', '#355070', '#5D6A33', '#6D597A', '#5E5E5E'] },
  { key: 'dark', label: 'צבע כהה (לטקסט)', colors: ['#4E3223', '#3D3426', '#463F3A', '#3C1518', '#1F3B35', '#263440', '#1D3557', '#2B2D42', '#33361F', '#222222'] },
];
let palDraft = null; // ערכה שיוצרים עכשיו: { id?, name, base }
// תבנית שיוצרים או עורכים עכשיו בהגדרות: { id?, name, base, rot, edits, sel }. בלי base = עוד בוחרים תבנית מוכנה להתחיל ממנה
let tplDraft = null;
// תבנית חדשה: נפתח מיד העורך, על "תבנית בסיס", כדי לבחור דף ריק או תבנית מוכנה להתחיל ממנה
function newTemplate() {
  tplDraft = { name: '', base: '', rot: 0, edits: {}, items: [] };
  openStudio(tplDraft, { tab: 'base' });
}

// ---------- דף ההגדרות ----------
const SET_SECTIONS = [
  { id: 'basic', label: 'בסיסי' },
  { id: 'display', label: 'תצוגה' },
  { id: 'colors', label: 'צבעים' },
  { id: 'templates', label: 'התבניות שלי' },
  { id: 'images', label: 'התמונות שלי' },
  { id: 'text', label: 'גופנים' },
];
let setSection = 'basic';
let viewBeforeSettings = 'edit';

function openSettings(section) {
  if (section) setSection = section;
  showView('settings');
}

// שורת אפשרויות: [[ערך, תווית], ...]
function optRow(key, opts) {
  return `<div class="set-row chips" data-key="${key}">${opts.map(([v, l]) =>
    `<button class="chip${settings[key] === v ? ' active' : ''}" data-v="${v}">${l}</button>`).join('')}</div>`;
}
const setBlock = (title, hint, inner) =>
  `<div class="set-block"><div class="label-line">${title}</div>${hint ? `<p class="hint-small">${hint}</p>` : ''}${inner}</div>`;
const palButton = (p, active, attr = 'data-v') => `<button class="palette${active ? ' active' : ''}" ${attr}="${p.id}">
  <span class="pal-dots">${['orange', 'rust', 'peach', 'dark'].map(k => `<i style="background:${cssFill(p.colors[k])}"></i>`).join('')}</span>
  <span>${escapeXml(p.name)}</span></button>`;

function buildSettingsPage() {
  syncLoc();
  const nav = document.getElementById('setNav');
  nav.innerHTML = SET_SECTIONS.map(s => `<button class="set-tab${s.id === setSection ? ' active' : ''}" data-s="${s.id}">${s.label}</button>`).join('');
  nav.querySelectorAll('.set-tab').forEach(b => (b.onclick = () => {
    if (b.dataset.s === setSection) return;
    const ids = SET_SECTIONS.map(x => x.id), dir = ids.indexOf(b.dataset.s) > ids.indexOf(setSection) ? 'from-left' : 'from-right';
    setSection = b.dataset.s; palDraft = null; tplDraft = null; buildSettingsPage();
    slideIn(document.getElementById('setBody'), dir);
  }));
  const body = document.getElementById('setBody');
  const keep = {};
  body.querySelectorAll('.set-row').forEach(r => (keep[r.dataset.key] = r.scrollLeft));
  body.innerHTML = SECTION_HTML[setSection]();
  body.querySelectorAll('.set-row').forEach(row => {
    hscroll(row);
    if (keep[row.dataset.key]) row.scrollLeft = keep[row.dataset.key];
    if (!row.dataset.key || row.dataset.key.startsWith('_')) return;
    row.querySelectorAll('button[data-v]').forEach(b => (b.onclick = () => {
      const raw = b.dataset.v;
      setSetting(row.dataset.key, raw === 'true' ? true : raw === 'false' ? false : raw);
    }));
  });
  (SECTION_WIRE[setSection] || (() => {}))(body);
}

const SECTION_HTML = {
  basic() {
    const user = account === 'user' ? Cloud.user : null;
    const name = user ? (user.displayName || user.email || '') : 'אורח';
    const avatar = user && user.photoURL
      ? `<img class="avatar big" src="${escapeXml(user.photoURL)}" alt="" referrerpolicy="no-referrer">`
      : `<span class="avatar big">${escapeXml((name || '?')[0])}</span>`;
    const acc = `<div class="acc-card">${avatar}<div class="acc-who"><b>${escapeXml(name)}</b>
      <span class="hint-small">${user ? escapeXml(user.email || '') : 'מצב אורח'}</span></div>
      ${user ? '<button class="btn btn-light btn-inline" id="setSignOut">יציאה</button>'
        : Cloud.configured() ? '<button class="btn btn-main btn-inline btn-google" id="setSignIn">כניסה עם Google</button>' : ''}</div>
      <p class="hint-small">${user ? 'העיצובים, התמונות וההגדרות נשמרים בחשבון, ופתוחים בכל מחשב וטלפון.' : 'כאורח, הכל נשמר רק עד שסוגרים או מרעננים את הדף. כדי לשמור, היכנסו עם Google.'}</p>`;
    // התקנה כאפליקציה: תמיד אפשר למצוא כאן, גם כשהדפדפן לא הציע בעצמו
    const inst = isStandalone() ? '' : setBlock('אפליקציה בטלפון',
      appInstalled ? 'האפליקציה כבר מותקנת בטלפון הזה. מחפשים את הסמל "כרטיסים" במסך הבית.' : 'מתקינים פעם אחת, ואז האתר נפתח מסמל במסך הבית, במסך מלא.',
      appInstalled ? '' : '<button class="btn btn-main btn-inline" id="setInstall">התקנה כאפליקציה</button>');
    return setBlock('החשבון שלי', '', acc) + Plan.settingsHtml() + inst +
      setBlock('יום או לילה', 'לילה הוא רקע כהה שנוח לעיניים בערב.', optRow('mode', [['day', '☀ יום'], ['night', '☾ לילה'], ['auto', 'לפי המכשיר']])) +
      setBlock('הצבעים של האתר', 'הצבעים של הכפתורים והרקע באתר. לא משנה את הכרטיסים.',
        `<div class="set-row palettes" data-key="theme">${allPalettes().map(p => palButton(p, p.id === settings.theme)).join('')}</div>`) +
      setBlock('יכולות מתקדמות', 'למי שרוצה לשלוט ביותר פרטים. בשלב "עיצוב", באזור הבהירות, נוספים: מעבר בהירות (לבחור מאיזה כיוון, איפה בהיר ואיפה כהה, וכמה מהר זה מתחלף), ובהירות לכל העיצוב יחד.',
        optRow('advanced', [[false, 'כבוי'], [true, 'פועל']]));
  },
  display() {
    return setBlock('איך רואים את הכרטיסים', 'בערימה רואים כרטיס אחד בכל פעם. בשורה רואים את כל הכרטיסים בסדרה זה לצד זה, וגוללים לצדדים. בהשוואה רואים כמה כרטיסים יחד. אפשר להחליף גם בכפתור "פריסה" שמעל הכרטיס.',
        optRow('view', [['stack', 'ערימה'], ['row', 'שורה נגללת'], ['grid', 'השוואה']])) +
      setBlock('גודל הכרטיס במסך', '', optRow('cardSize', [['s', 'קטן'], ['m', 'רגיל'], ['l', 'גדול']])) +
      setBlock('צל לכרטיס', '', optRow('shadow', [['none', 'בלי צל'], ['soft', 'צל רך'], ['deep', 'צל בולט']])) +
      setBlock('בערימה: הכרטיסים הבאים מציצים מאחור', '', optRow('peek', [[true, 'להציג'], [false, 'להסתיר']])) +
      setBlock('תנועה ברקע', 'עיגולים וקווים שזזים לאט מאחור, ומגיבים לנגיעה.', optRow('motion', [[true, 'עם תנועה'], [false, 'רקע שקט']]));
  },
  colors() {
    if (palDraft) {
      const colors = derivePalette(palDraft.base);
      const preview = cardSvg({ ...state, palette: 'draft', palColors: colors }, curCard().sides.front, { rounded: true, mark: false });
      const use = templateUse();
      return `<div class="pal-editor">
        <div class="pal-preview">${preview}<div class="pal-strip">${Object.values(colors).map(c => `<i style="background:${cssFill(c)}"></i>`).join('')}</div>
          ${fitMeterHtml(palFit(colors, use))}</div>
        <div class="pal-pick">
          <div class="label-line">שם הערכה</div>
          <input id="palName" class="name-input" type="text" value="${escapeXml(palDraft.name)}" placeholder="למשל: אביב">
          ${PAL_ROLES.map(r => {
            const cur = palDraft.base[r.key], own = !r.colors.includes(cur);
            return `<div class="label-line role-line"><i class="role-dot" style="background:${cssFill(cur)}"></i>${r.label}<span class="role-short">${ROLE_INFO[r.key].short}</span></div>
            <p class="hint-small role-info">${ROLE_INFO[r.key].long} <b class="role-use">${roleUseText(r.key, use)}</b></p>
            <div class="set-row swatch-row" data-key="_${r.key}">${r.colors.map(c =>
              `<button class="swatch${cur === c ? ' active' : ''}" data-role="${r.key}" data-c="${c}" style="background:${c}" title="${c}"></button>`).join('')}${own
              ? `<button class="swatch active" data-role="${r.key}" data-c="${cur}" style="background:${cssFill(cur)}" title="הצבע שבחרתם: ${escapeXml(fxName(cur))}"></button>` : ''}
              <button class="swatch swatch-more" data-more="${r.key}" title="עוד צבעים: כל הצבעים, גוונים וקוד צבע" aria-label="עוד צבעים ל${r.label}"><span>+</span></button></div>`;
          }).join('')}
          <div class="actions set-actions"><button class="btn btn-main" id="palSave">שמירת הערכה</button><button class="btn btn-light btn-big-light" id="palCancel">ביטול</button></div>
        </div></div>`;
    }
    const mine = customPalettes.map(p => `<div class="pal-item">${palButton(p, p.id === settings.theme, 'data-p')}
      <div class="pal-item-btns">${p.id === settings.theme
        ? '<span class="site-theme-on">✓ צבעי האתר</span>'
        : `<button class="btn btn-small btn-light" data-site="${p.id}">לצבוע בה את האתר</button>`}<button class="btn btn-small btn-light" data-edit="${p.id}">עריכה</button><button class="btn btn-small btn-danger" data-del="${p.id}">מחיקה</button></div></div>`).join('');
    return setBlock('הערכות שלי', 'כל ערכה שיוצרים כאן מופיעה בשלב "עיצוב" ליד כל הערכות, וגם בין צבעי האתר (בהגדרות, "בסיסי").',
        `${mine ? `<div class="pal-list">${mine}</div>` : '<p class="empty small">עוד אין ערכות משלכם.</p>'}
        <button class="btn btn-main set-wide" id="palNew">+ יצירת ערכת צבעים</button>`) +
      setBlock('ערכות מוכנות', '', `<div class="set-row palettes" data-key="_ready">${PALETTES.map(p => palButton(p, false, 'data-p')).join('')}</div>`);
  },
  templates() {
    const mine = myTemplates.map(t => `<div class="my-tpl-item"><div class="thumb">${tplPreviewSvg(t)}${tplBlankNote(t)}</div><b>${escapeXml(t.name)}</b>
      <div class="pal-item-btns"><button class="btn btn-small btn-light" data-edit="${t.id}">עריכה</button><button class="btn btn-small btn-light" data-copy="${t.id}">שכפול</button><button class="btn btn-small btn-danger" data-del="${t.id}">מחיקה</button></div></div>`).join('');
    return setBlock('התבניות שלי', 'תבנית משלכם: צורות, ציור או תמונה שהופכים לקווים, או תבנית מוכנה שצובעים מחדש. היא מופיעה בשלב "עיצוב" ליד כל התבניות.',
      `<button class="btn btn-main set-wide" id="tplNew">+ יצירת תבנית</button>
      ${mine ? `<div class="my-tpl-grid">${mine}</div>` : '<p class="empty small">עוד אין תבניות משלכם.</p>'}`);
  },
  images() {
    const list = images.map(im => `<div class="img-item"><div class="img-thumb"><img src="${im.url}" alt="">
      <button class="img-del" data-del="${im.id}" aria-label="מחיקת התמונה" title="מחיקת התמונה">✕</button></div>
      <div class="img-btns"><button class="btn btn-small btn-main" data-place="${im.id}" title="שמים את התמונה על הכרטיס שעורכים עכשיו">על הכרטיס</button>
      <button class="btn btn-small btn-light" data-bg="${im.id}" title="נשאר רק האובייקט, על רקע שקוף. התמונה המקורית נשארת">הסרת רקע</button>
      <button class="btn btn-small btn-light" data-tpl="${im.id}" title="הופכים את התמונה לקווים ועיגולים, או גוזרים ממנה אובייקט">הפיכה לתבנית</button></div></div>`).join('');
    return setBlock('התמונות שלי', 'תמונות וציורים (גם צילום של ציור ביד) לשים על הכרטיסים. "הסרת רקע" משאירה רק את האובייקט, ו"הפיכה לתבנית" הופכת את הציור לקווים בצבעי הכרטיס.',
      `<button class="btn btn-main set-wide" id="imgUpload">+ העלאת תמונה או ציור</button>
      ${list ? `<div class="img-grid">${list}</div>` : '<p class="empty small">עוד לא הועלו תמונות.</p>'}
      <p class="hint-small">ציור על רקע שקוף (קובץ PNG) משתלב הכי יפה עם העיצוב.</p>`);
  },
  text() {
    const mine = uploadedFonts.map(f => `<li style="font-family:'${escapeXml(f)}'">${escapeXml(f)}</li>`).join('');
    return setBlock('גופנים משלכם', 'מוסיפים קובץ גופן (ttf, otf, woff), והוא מופיע ברשימת הגופנים של כל טקסט בשלב "טקסט".',
        `<button class="btn btn-main set-wide" id="addFontBtn">+ הוספת גופן</button>
        ${mine ? `<ul class="font-list">${mine}</ul>` : '<p class="empty small">עוד לא נוספו גופנים.</p>'}`);
  },
};

const SECTION_WIRE = {
  templates(body) {
    body.querySelector('#tplNew').onclick = newTemplate;
    body.querySelectorAll('[data-edit]').forEach(b => (b.onclick = () => {
      const t = myTemplates.find(x => x.id === b.dataset.edit);
      tplDraft = { id: t.id, name: t.name, base: t.base || '', rot: t.rot || 0, edits: structuredClone(t.edits || {}), items: structuredClone(t.items || []) };
      openStudio(tplDraft);
    }));
    body.querySelectorAll('[data-copy]').forEach(b => (b.onclick = () => {
      const t = myTemplates.find(x => x.id === b.dataset.copy);
      tplDraft = { name: t.name + ' (עותק)', base: t.base || '', rot: t.rot || 0, edits: structuredClone(t.edits || {}), items: structuredClone(t.items || []) };
      openStudio(tplDraft);
    }));
    body.querySelectorAll('[data-del]').forEach(b => (b.onclick = () => {
      const t = myTemplates.find(x => x.id === b.dataset.del);
      confirmThen({ title: 'למחוק את התבנית שלך?', text: `"${t.name}" תימחק מ"התבניות שלי". כרטיסים שכבר משתמשים בה נשארים כמו שהם.`, ok: 'למחוק', danger: true }, () => {
        myTemplates = myTemplates.filter(x => x !== t);
        saveSettings();
        layerRowKey = '';
        buildSettingsPage();
      });
    }));
  },
  basic(body) {
    const si = body.querySelector('#setSignIn'), so = body.querySelector('#setSignOut');
    if (si) si.onclick = () => showWelcome('choose');
    const plan = body.querySelector('.plan-open');
    if (plan) plan.onclick = Plan.open;
    const ins = body.querySelector('#setInstall');
    if (ins) ins.onclick = installApp;
    if (so) so.onclick = e => confirmThen({ title: 'לצאת מהחשבון?', text: 'העיצובים נשארים שמורים בחשבון, ויחכו לכם בכניסה הבאה.', ok: 'יציאה' },
      () => withBusy(e.target, 'יוצאים...', signOutNow));
  },
  colors(body) {
    if (palDraft) {
      body.querySelector('#palName').oninput = e => (palDraft.name = e.target.value);
      body.querySelectorAll('.swatch[data-role]').forEach(b => (b.onclick = () => { palDraft.base[b.dataset.role] = b.dataset.c; buildSettingsPage(); }));
      body.querySelectorAll('.swatch-more').forEach(b => (b.onclick = () => {
        const key = b.dataset.more, role = PAL_ROLES.find(r => r.key === key), use = templateUse();
        openColorPicker({
          title: `${role.label}: ${ROLE_INFO[key].short}`, hint: ROLE_INFO[key].long, current: palDraft.base[key],
          theme: [...Object.values(palDraft.base), ...role.colors.slice(0, 6)],
          fitFor: c => palFit(derivePalette({ ...palDraft.base, [key]: c }), use),
          onPick: c => { if (palDraft) { palDraft.base[key] = c; buildSettingsPage(); } },
        });
      }));
      body.querySelector('#palCancel').onclick = () => { palDraft = null; buildSettingsPage(); };
      body.querySelector('#palSave').onclick = () => {
        const name = (palDraft.name || '').trim() || `הערכה שלי ${customPalettes.length + 1}`;
        const pal = { id: palDraft.id || 'my' + Date.now().toString(36), name, base: { ...palDraft.base }, colors: derivePalette(palDraft.base) };
        const i = customPalettes.findIndex(p => p.id === pal.id);
        const isNew = i < 0;
        if (i >= 0) customPalettes[i] = pal; else customPalettes.push(pal);
        // עיצובים שמשתמשים בערכה הזו מתעדכנים
        for (const d of designs) if (d.palette === pal.id) { d.palColors = { ...pal.colors }; persist(d); }
        if (state.palette === pal.id) state.palColors = { ...pal.colors };
        palDraft = null;
        buildPalettes();
        applySettings();
        saveSettings();
        buildSettingsPage();
        if (!isNew || settings.theme === pal.id) { toast(`הערכה "${name}" נשמרה`); return; }
        // ערכה חדשה נכנסת גם לצבעי האתר: שואלים אם לצבוע בה את האתר כבר עכשיו
        ask({ title: 'לצבוע גם את האתר בערכה הזו?', text: `"${name}" נשמרה, ואפשר לבחור אותה בשלב "עיצוב". היא נוספה גם לצבעי האתר, ואפשר להחליף אותם בכל רגע.`,
          ok: 'כן, לצבוע את האתר', cancel: 'לא עכשיו' })
          .then(yes => { if (yes) { setSetting('theme', pal.id); toast('האתר נצבע בערכה החדשה'); } });
      };
      return;
    }
    body.querySelector('#palNew').onclick = () => { palDraft = { name: '', base: { cream: '#FBF3E6', orange: '#D9822B', rust: '#B8592A', dark: '#4E3223' } }; buildSettingsPage(); };
    body.querySelectorAll('[data-edit]').forEach(b => (b.onclick = () => {
      const p = customPalettes.find(x => x.id === b.dataset.edit);
      palDraft = { id: p.id, name: p.name, base: { ...p.base } };
      buildSettingsPage();
    }));
    body.querySelectorAll('[data-site]').forEach(b => (b.onclick = () => setSetting('theme', b.dataset.site)));
    body.querySelectorAll('[data-del]').forEach(b => (b.onclick = () => {
      const p = customPalettes.find(x => x.id === b.dataset.del);
      confirmThen({ title: 'למחוק את הערכה?', text: `"${p.name}" תימחק מהרשימה. כרטיסים שכבר צבועים בה נשארים כמו שהם.`, ok: 'למחוק', danger: true }, () => {
        customPalettes = customPalettes.filter(x => x !== p);
        if (settings.theme === p.id) settings.theme = 'warm';
        buildPalettes();
        applySettings();
        saveSettings();
        buildSettingsPage();
      });
    }));
    // לחיצה על ערכה: צובעת בה את האתר
    body.querySelectorAll('.palette[data-p]').forEach(b => (b.onclick = () => setSetting('theme', b.dataset.p)));
  },
  images(body) {
    body.querySelector('#imgUpload').onclick = () => document.getElementById('imageFile').click();
    body.querySelectorAll('[data-del]').forEach(b => (b.onclick = () => removeImage(b.dataset.del)));
    body.querySelectorAll('[data-bg]').forEach(b => (b.onclick = () => removeImageBg(b.dataset.bg)));
    body.querySelectorAll('[data-tpl]').forEach(b => (b.onclick = () => imageToTemplate(b.dataset.tpl)));
    // ישר לכרטיס: חוזרים לעורך, לשלב "עיצוב", והתמונה כבר עליו
    body.querySelectorAll('[data-place]').forEach(b => (b.onclick = () => {
      const id = b.dataset.place;
      showStep('design');
      placeImage(id);
      if (viewBeforeSettings === 'edit') leaveSettings(); else showView('edit');
    }));
  },
  text(body) {
    body.querySelector('#addFontBtn').onclick = () => document.getElementById('fontFile').click();
  },
};

function leaveSettings() {
  if (history.state && history.state.view === 'settings') history.back();
  else showView(viewBeforeSettings === 'settings' ? 'edit' : viewBeforeSettings);
}

function setupSettings() {
  // הכפתור עובד כמתג: לחיצה פותחת את ההגדרות, ולחיצה נוספת חוזרת למקום שהיינו בו
  document.getElementById('accountBtn').onclick = () => currentView === 'settings' ? leaveSettings() : openSettings('basic');
  const back = document.getElementById('setBack');
  if (back) back.onclick = leaveSettings;
  history.replaceState({ view: 'edit' }, '', location.hash);
  addEventListener('popstate', e => {
    const v = (e.state && e.state.view) || 'edit';
    if (v !== currentView) showView(v, null, true);
  });
  darkQuery.addEventListener('change', () => { if (settings.mode === 'auto') applySettings(); });
}
