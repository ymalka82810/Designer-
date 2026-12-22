// חשבון: העברה מגרסאות קודמות, שיתוף, עריכה משותפת, תגובות, כניסה ודף הנחיתה.
// חלק מקוד האתר (לפני כן app.js אחד). כל הקבצים חולקים את אותם משתנים גלובליים, ונטענים לפי הסדר ב-index.html.

// ---------- העברה חד-פעמית מגרסאות קודמות ----------
// גרסאות קודמות של האתר שמרו עיצובים ב-localStorage וגופנים ב-IndexedDB.
// בכניסה הראשונה עם גוגל מעבירים אותם לחשבון, ורק אחרי שהשמירה בענן הצליחה מוחקים אותם מהדפדפן.
function legacyDesigns() {
  const out = [];
  try {
    const list = JSON.parse(localStorage.getItem('card-studio-designs'));
    if (Array.isArray(list)) out.push(...list);
  } catch (e) {}
  try {
    const old = JSON.parse(localStorage.getItem('card-studio-v1'));
    if (old && old.fields) out.push(old);
  } catch (e) {}
  return out.map(d => { const u = upgrade(d); u.saved = true; return u; });
}
function legacyFonts() {
  return new Promise(resolve => {
    if (!window.indexedDB) return resolve([]);
    let req;
    try { req = indexedDB.open('card-studio-fonts'); } catch (e) { return resolve([]); }
    req.onupgradeneeded = () => req.transaction.abort(); // אין מסד ישן: לא יוצרים חדש
    req.onerror = () => resolve([]);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('fonts')) { db.close(); return resolve([]); }
      const all = db.transaction('fonts').objectStore('fonts').getAll();
      all.onsuccess = () => { db.close(); resolve(all.result || []); };
      all.onerror = () => { db.close(); resolve([]); };
    };
  });
}
function clearLegacy() {
  for (const k of ['card-studio-designs', 'card-studio-current', 'card-studio-v1', 'card-studio-last-backup']) {
    try { localStorage.removeItem(k); } catch (e) {}
  }
  try { indexedDB.deleteDatabase('card-studio-fonts'); } catch (e) {}
}
async function importLegacy() {
  const list = legacyDesigns();
  const fonts = await legacyFonts();
  if (!list.length && !fonts.length) return 0;
  let added = 0;
  for (const d of list) {
    if (designs.some(x => x.id === d.id)) continue;
    await Cloud.saveDesign(d);
    designs.push(d);
    added++;
  }
  for (const f of fonts) {
    if (uploadedFonts.includes(f.name)) continue;
    await Cloud.saveFont(f.name, f.data);
    await addFontFace(f.name, f.data).catch(() => {});
  }
  clearLegacy();
  return added;
}

// ---------- שיתוף עיצובים ----------
// בעל העיצוב מזמין אנשים לפי כתובת המייל שלהם בגוגל, עם הרשאה: צפייה, צפייה ותגובות, או עריכה.
// ההזמנה מופיעה אצל המוזמן ב"העיצובים שלי", והגישה נפתחת רק אחרי שהוא מאשר (נבדק גם בכללי Firestore).
const ROLES = [
  { id: 'view', name: 'צפייה', hint: 'רואים את העיצוב, מדפיסים ומורידים' },
  { id: 'comment', name: 'תגובות', hint: 'רואים את העיצוב וכותבים תגובות' },
  { id: 'edit', name: 'עריכה', hint: 'משנים את העיצוב יחד איתכם' },
];
const roleName = id => (ROLES.find(r => r.id === id) || ROLES[0]).name;
const ICON_PEOPLE = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 19c.6-3.3 3-5 6-5s5.4 1.7 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 13.6c2.3.2 4 1.7 4.5 4.4"/></svg>';
const ICON_CHAT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4h0A2.5 2.5 0 0 1 4 13.5z"/><path d="M8 8.5h8M8 11.5h5"/></svg>';

let ownShares = [];   // הזמנות ששלחתי
let invites = [];     // הזמנות שקיבלתי (כולל כאלה שכבר אישרתי)
let sharedItems = []; // עיצובים ששותפו איתי ואישרתי: { share, design }
let sharedCtx = null; // כשהעיצוב הפתוח שייך למישהו אחר: { owner, ownerName, role, shareId }
let shareError = '';  // אם הענן סירב (למשל כללי האבטחה עוד לא עודכנו)

const sharesOf = id => ownShares.filter(x => x.designId === id);
function canSave(id) {
  const sh = sharedItems.find(x => x.design.id === id);
  return !sh || sh.share.role === 'edit';
}
const canComment = () => !sharedCtx || sharedCtx.role !== 'view';
// האם לעיצוב הפתוח יש עוד אנשים (כדי להציג תגובות ולעקוב אחרי שינויים)
const openIsShared = () => !!sharedCtx || sharesOf(state.id).some(x => x.status === 'accepted');

// ההזמנות ששלחתי ושקיבלתי מגיעות בזמן אמת מהענן. כשהן משתנות טוענים מחדש את העיצובים ששותפו איתי
let unwatchShares = [];
function startShareWatch() {
  stopShareWatch();
  if (account !== 'user' || !Cloud.user.email) return;
  const fail = e => { console.warn('לא הצלחתי לטעון שיתופים', e); shareError = (e && e.code) || 'error'; };
  unwatchShares = [
    Cloud.watchMyShares(list => {
      ownShares = list;
      shareError = '';
      syncWatch();
      updateCommentsBtn();
      if (sharePeopleRedraw) sharePeopleRedraw();
      if (currentView === 'mine') renderGallery('mine');
    }, fail),
    Cloud.watchInvites(list => { invites = list; shareError = ''; refreshShares(); }, fail),
  ];
}
function stopShareWatch() { unwatchShares.forEach(f => f()); unwatchShares = []; }

async function refreshShares() {
  if (account !== 'user') return;
  const token = refreshShares.token = (refreshShares.token || 0) + 1;
  const accepted = invites.filter(x => x.status === 'accepted');
  const next = [];
  await Promise.all(accepted.map(async sh => {
    const old = sharedItems.find(x => x.share.id === sh.id);
    try {
      const d = await Cloud.loadShared(sh.owner, sh.designId);
      if (!d) return;
      const up = upgrade(d);
      // העיצוב הפתוח נשאר אותו אובייקט, כדי שהעורך לא יאבד אותו
      if (old && old.design === state) { if (!dirty.has(up.id) && (up.updated || 0) > (state.updated || 0)) Object.assign(state, up, { saved: true }); next.push({ share: sh, design: state }); }
      else next.push({ share: sh, design: Object.assign(up, { saved: true }) });
    } catch (e) { console.warn('לא הצלחתי לפתוח עיצוב משותף', sh.id, e); }
  }));
  if (token !== refreshShares.token) return;
  sharedItems = next.sort((a, b) => (b.design.updated || 0) - (a.design.updated || 0));
  if (sharedCtx) {
    const cur = sharedItems.find(x => x.share.id === sharedCtx.shareId);
    if (!cur) { toast('השיתוף של העיצוב הזה הסתיים'); startFresh(); }
    else if (cur.share.role !== sharedCtx.role) {
      setSharedCtx(cur.share);
      toast(`ההרשאה שלכם בעיצוב הזה עכשיו: ${roleName(cur.share.role)}`);
    }
  }
  updateInviteDot();
  syncWatch();
  if (currentView === 'mine') { renderInvites(); renderSharedList(); }
}

function updateInviteDot() {
  const n = invites.filter(x => x.status === 'pending').length;
  const tab = document.querySelector('.tab[data-view=mine]');
  let dot = tab.querySelector('.invite-dot');
  if (!n) { if (dot) dot.remove(); return; }
  if (!dot) { dot = document.createElement('span'); dot.className = 'invite-dot'; tab.appendChild(dot); }
  dot.title = n === 1 ? 'הזמנה חדשה לשיתוף' : `${n} הזמנות חדשות לשיתוף`;
}

// הזמנות שמחכות לאישור, בראש "העיצובים שלי"
function renderInvites() {
  const box = document.getElementById('inviteBox');
  const list = account === 'user' ? invites.filter(x => x.status === 'pending') : [];
  box.hidden = !list.length;
  box.innerHTML = list.length ? `<div class="label-line">הזמנות לשיתוף</div>` : '';
  for (const sh of list) {
    const row = document.createElement('div');
    row.className = 'invite';
    row.innerHTML = `<span class="invite-ic">${ICON_PEOPLE}</span>
      <div class="invite-text">הזמנה מ<b>${escapeXml(sh.ownerName || sh.ownerEmail)}</b> לעיצוב <b>"${escapeXml(sh.designName || 'ללא שם')}"</b>
        <span class="role-pill">${roleName(sh.role)}</span></div>
      <div class="invite-btns"><button class="btn btn-small inv-yes">אישור</button><button class="btn btn-small btn-light inv-no">דחייה</button></div>`;
    row.querySelector('.inv-yes').onclick = e => withBusy(e.currentTarget, 'מאשר...', () => answerInvite(sh, true));
    row.querySelector('.inv-no').onclick = () => confirmThen({ title: 'לדחות את ההזמנה?', text: `העיצוב "${sh.designName || 'ללא שם'}" לא יופיע אצלכם.`, ok: 'לדחות' },
      () => answerInvite(sh, false));
    box.appendChild(row);
  }
}
async function answerInvite(sh, yes) {
  try {
    await Cloud.answerInvite(sh.id, yes);
    sh.status = yes ? 'accepted' : 'declined';
    toast(yes ? 'אישרתם. העיצוב מופיע עכשיו ב"משותפים איתי"' : 'ההזמנה נדחתה');
    await refreshShares();
  } catch (e) { console.warn(e); toast('לא הצלחתי לענות על ההזמנה. נסו שוב', 4000); }
}

// עיצובים ששותפו איתי, מתחת לעיצובים שלי
function renderSharedList() {
  const wrap = document.getElementById('sharedBox');
  const box = document.getElementById('sharedList');
  wrap.hidden = !(account === 'user' && sharedItems.length);
  box.innerHTML = '';
  for (const { share: sh, design: d } of sharedItems) {
    const item = document.createElement('div');
    item.className = 'gitem shared' + (sharedCtx && sharedCtx.shareId === sh.id ? ' current' : '');
    const c0 = d.cards[0];
    item.innerHTML = `
      <div class="gthumb"><div class="gface">${cardSvg(d, c0.sides.front)}</div>
        ${!noBack(d, c0) ? `<div class="gface gback">${cardSvg(d, c0.sides.back)}</div>` : ''}
        <span class="share-badge">${ICON_PEOPLE} ${roleName(sh.role)}</span></div>
      <div class="gname">${escapeXml(designName(d))}</div>
      <div class="gmeta">מאת ${escapeXml(sh.ownerName || sh.ownerEmail)}</div>
      <div class="gmeta">עודכן ${formatDate(d.updated)}</div>
      <div class="gbtns"><button class="btn btn-small sh-open">פתיחה</button><button class="btn btn-small btn-light sh-copy">עותק אצלי</button><button class="btn btn-small btn-danger sh-leave">יציאה</button></div>`;
    item.querySelector('.gthumb').onclick = item.querySelector('.sh-open').onclick = () => openShared(sh.id);
    item.querySelector('.sh-copy').onclick = () => copyShared(d);
    item.querySelector('.sh-leave').onclick = () => confirmThen({ title: 'לצאת מהשיתוף?', text: `"${designName(d)}" לא יופיע אצלכם יותר. אפשר לבקש מ${sh.ownerName || 'הבעלים'} להזמין שוב.`, ok: 'לצאת', danger: true },
      () => leaveShare(sh));
    box.appendChild(item);
  }
}
async function leaveShare(sh) {
  try {
    await Cloud.removeShare(sh.id);
    if (sharedCtx && sharedCtx.shareId === sh.id) startFresh();
    sharedItems = sharedItems.filter(x => x.share.id !== sh.id);
    invites = invites.filter(x => x.id !== sh.id);
    renderGallery('mine');
    toast('יצאתם מהשיתוף');
  } catch (e) { console.warn(e); toast('לא הצלחתי לצאת מהשיתוף. נסו שוב', 4000); }
}
function copyShared(d) {
  const copy = structuredClone(d);
  Object.assign(copy, { id: newId(), name: designName(d), created: Date.now(), updated: Date.now(), deleted: null, saved: true });
  designs.unshift(copy);
  refreshGallery('mine', copy);
  toast('נשמר עותק ב"העיצובים שלי"');
}

function openShared(shareId) {
  const it = sharedItems.find(x => x.share.id === shareId);
  if (!it) return;
  state = it.design;
  setSharedCtx(it.share);
  sideKey = 'front';
  cardIdx = 0;
  setEditMode(false);
  buildEditor();
  resetHistory();
  showStep(sharedCtx.role === 'edit' ? 'design' : 'out');
  showView('edit');
}

// העורך במצב עיצוב משותף: פס עם שם הבעלים וההרשאה. בצפייה ובתגובות רק הדפסה, הורדה ותגובות
function setSharedCtx(sh) {
  sharedCtx = sh ? { owner: sh.owner, ownerName: sh.ownerName || sh.ownerEmail, role: sh.role, shareId: sh.id } : null;
  const ro = !!sharedCtx && sharedCtx.role !== 'edit';
  document.body.classList.toggle('shared-ro', ro);
  document.body.classList.toggle('shared-open', !!sharedCtx);
  const bar = document.getElementById('sharedBar');
  bar.hidden = !sharedCtx;
  if (sharedCtx) {
    bar.innerHTML = `<span class="sb-ic">${ICON_PEOPLE}</span><span class="sb-text">עיצוב של <b>${escapeXml(sharedCtx.ownerName)}</b> · ${
      { view: 'אפשר לצפות, להדפיס ולהוריד', comment: 'אפשר לצפות ולהגיב', edit: 'אפשר לערוך, והשינויים נשמרים אצלו' }[sharedCtx.role]}</span>
      <button class="btn btn-small btn-light sb-copy">עותק אצלי</button>`;
    bar.querySelector('.sb-copy').onclick = () => copyShared(state);
    if (ro && currentStep !== 'out') showStep('out');
    if (ro) setEditMode(false);
  }
  updateCommentsBtn();
  syncWatch();
}

// ---------- חלון השיתוף (אצל בעל העיצוב) ----------
let sharePeopleRedraw = null;
async function openShareSheet(d = state) {
  if (account !== 'user') {
    if (!Cloud.configured()) return toast('שיתוף זמין רק כשהאתר מחובר לענן');
    // חלון הפתיחה מציע כניסה עם גוגל (הכניסה חייבת לצאת ישר מלחיצה, לכן לא מתוך החלון הזה)
    if (await ask({ title: 'שיתוף דורש חשבון', text: 'כדי לשתף עיצוב עם אנשים אחרים צריך להיכנס עם Google.', ok: 'לכניסה' })) showWelcome('choose');
    return;
  }
  if (sharedCtx && d === state) return toast('רק מי שיצר את העיצוב יכול לשתף אותו');
  if (!d.saved) touch();
  flushSaves();
  let role = 'edit';
  const body = openSheet(`שיתוף "${designName(d)}"`, `
    <p class="hint-small">מזמינים לפי כתובת ה-Gmail שאיתה הם נכנסים לאתר. ההזמנה מופיעה אצלם ב"העיצובים שלי", והגישה נפתחת רק אחרי שהם מאשרים.</p>
    ${shareError ? `<p class="share-warn">השיתוף עוד לא פעיל בחשבון הענן של האתר (${escapeXml(shareError)}). צריך לפרסם את כללי האבטחה החדשים ב-Firebase.</p>` : ''}
    <form class="share-form">
      <input class="name-input share-email" type="email" inputmode="email" autocomplete="email" placeholder="example@gmail.com" dir="ltr" required>
      <div class="chips share-roles">${ROLES.map(r => `<button type="button" class="chip" data-role="${r.id}" title="${r.hint}">${r.name}</button>`).join('')}</div>
      <p class="hint-small share-role-hint"></p>
      <button class="btn btn-main share-send" type="submit">שליחת הזמנה</button>
    </form>
    <div class="label-line">משותף עם</div>
    <div class="share-people"></div>`);
  const roleBtns = body.querySelectorAll('.share-roles .chip');
  const syncRole = () => {
    roleBtns.forEach(b => b.classList.toggle('active', b.dataset.role === role));
    body.querySelector('.share-role-hint').textContent = ROLES.find(r => r.id === role).hint;
  };
  roleBtns.forEach(b => (b.onclick = () => { role = b.dataset.role; syncRole(); }));
  syncRole();
  const people = body.querySelector('.share-people');
  const drawPeople = () => {
    const list = sharesOf(d.id).sort((a, b) => a.created - b.created);
    people.innerHTML = list.length ? '' : '<p class="empty small">עוד לא שיתפתם את העיצוב הזה.</p>';
    for (const sh of list) {
      const row = document.createElement('div');
      row.className = 'person';
      const status = { pending: 'ממתין לאישור', accepted: 'אישר', declined: 'דחה' }[sh.status] || '';
      row.innerHTML = `<span class="avatar">${escapeXml((sh.name || sh.email)[0].toUpperCase())}</span>
        <div class="person-who"><b>${escapeXml(sh.name || sh.email)}</b>${sh.name ? `<span dir="ltr">${escapeXml(sh.email)}</span>` : ''}
          <span class="status-pill s-${sh.status}">${status}</span></div>
        <div class="person-tools">
          <div class="chips role-mini">${ROLES.map(r => `<button class="chip${r.id === sh.role ? ' active' : ''}" data-role="${r.id}">${r.name}</button>`).join('')}</div>
          ${sh.status === 'pending' ? '<button class="btn btn-small btn-light p-tell">לספר להם</button>' : ''}
          <button class="lp-close p-del" title="הסרה מהשיתוף" aria-label="הסרה מהשיתוף">✕</button>
        </div>`;
      row.querySelectorAll('.role-mini .chip').forEach(b => (b.onclick = async () => {
        if (b.dataset.role === sh.role) return;
        try { await Cloud.setShareRole(sh.id, b.dataset.role); sh.role = b.dataset.role; drawPeople(); toast(`ההרשאה שונתה ל${roleName(sh.role)}`); }
        catch (e) { console.warn(e); toast('לא הצלחתי לשנות את ההרשאה', 4000); }
      }));
      const tell = row.querySelector('.p-tell');
      if (tell) tell.onclick = () => tellInvite(sh);
      row.querySelector('.p-del').onclick = async () => {
        if (!await ask({ title: 'להפסיק לשתף?', text: `${sh.name || sh.email} לא יוכל יותר לפתוח את העיצוב.`, ok: 'להפסיק לשתף', danger: true })) return;
        try { await Cloud.removeShare(sh.id); ownShares = ownShares.filter(x => x.id !== sh.id); drawPeople(); renderGallery('mine'); updateCommentsBtn(); toast('השיתוף הופסק'); }
        catch (e) { console.warn(e); toast('לא הצלחתי להפסיק את השיתוף', 4000); }
      };
      people.appendChild(row);
    }
  };
  drawPeople();
  sharePeopleRedraw = drawPeople;
  body.querySelector('.share-form').onsubmit = e => {
    e.preventDefault();
    const input = body.querySelector('.share-email');
    const email = input.value.trim().toLowerCase();
    if (!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(email)) { toast('כתובת המייל לא נראית תקינה'); input.focus(); return; }
    if (email === (Cloud.user.email || '').toLowerCase()) { toast('זו הכתובת שלכם'); return; }
    if (sharesOf(d.id).some(x => x.email === email)) { toast('כבר שיתפתם עם הכתובת הזאת. אפשר לשנות לה את ההרשאה ברשימה'); return; }
    withBusy(body.querySelector('.share-send'), 'שולח...', async () => {
      try {
        await flushSaves();
        if (d !== state && account === 'user') await Cloud.saveDesign(d);
        const sh = await Cloud.invite(d, designName(d), email, role);
        if (!ownShares.some(x => x.id === sh.id)) ownShares.push(sh);
        input.value = '';
        drawPeople();
        renderGallery('mine');
        toast('ההזמנה נשלחה. היא תופיע אצלם כשייכנסו לאתר', 4000);
      } catch (err) {
        console.warn(err);
        toast(String(err && err.code).includes('permission') ? 'השיתוף עוד לא פעיל: צריך לפרסם את כללי האבטחה החדשים ב-Firebase' : 'לא הצלחתי לשלוח את ההזמנה. נסו שוב', 5000);
      }
    });
  };
}
// הודעה קצרה בוואטסאפ, כדי שהמוזמן יידע להיכנס ולאשר
function tellInvite(sh) {
  const url = location.origin + location.pathname;
  const text = `שיתפתי איתך את העיצוב "${sh.designName}" בסטודיו לכרטיסים (${roleName(sh.role)}). כדי לפתוח אותו, היכנס/י לאתר עם חשבון Google של ${sh.email} ואשר/י את ההזמנה ב"העיצובים שלי": ${url}`;
  open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
}

// ---------- מעקב חי ותגובות ----------
// כשהעיצוב הפתוח משותף: שינויים של אחרים נכנסים לבד, והתגובות מתעדכנות
let watchKey = '', unwatchDesign = null, unwatchComments = null, comments = [], commentsSeen = 0;
function syncWatch() {
  const owner = sharedCtx ? sharedCtx.owner : Cloud.user && Cloud.user.uid;
  const key = account === 'user' && state.saved && openIsShared() ? `${owner}/${state.id}` : '';
  if (key === watchKey) return;
  if (unwatchDesign) unwatchDesign();
  if (unwatchComments) unwatchComments();
  unwatchDesign = unwatchComments = null;
  comments = [];
  watchKey = key;
  updateCommentsBtn();
  if (!key) return;
  const id = state.id;
  unwatchDesign = Cloud.watchDesign(owner, id, d => applyRemote(d));
  unwatchComments = Cloud.watchComments(owner, id, list => {
    comments = list;
    updateCommentsBtn();
    if (!document.getElementById('sheet').hidden && document.querySelector('.comments-list')) drawComments();
  }, e => console.warn('תגובות', e));
}
// ---------- עריכה משותפת בלי למחוק שינויים של אחרים ----------
// לכל עיצוב משותף זוכרים את הגרסה האחרונה שראינו בענן (syncBase). כשגם אנחנו וגם השותף שינינו,
// ממזגים: מה שרק צד אחד שינה נשמר, ובשינוי של אותו דבר בדיוק (אותו טקסט, אותה שכבה) השינוי שלנו קובע.
// המיזוג הוא לפי כרטיס, צד, ובתוך הצד לפי כל טקסט וכל הגדרה בנפרד.
// כל שמירה של עיצוב משותף מקבלת מזהה גרסה (rev) ואת מזהה הגרסה שעליה נבנתה (parentRev).
// כך, כשמגיעה גרסה של השותף, יודעים מאיזו גרסה הוא התחיל, וממזגים מולה (גם כששנינו שמרנו באותו רגע).
const syncBase = {}, syncRev = {};
const revs = new Map(); // מזהה גרסה -> התוכן שלה (הגרסאות האחרונות שראינו או ששמרנו)
function knownRev(rev, json) {
  if (!rev) return;
  revs.set(rev, json);
  if (revs.size > 60) revs.delete(revs.keys().next().value);
}
const plainJson = d => JSON.stringify(d, (k, v) => (k === 'updated' || k === 'saved' || k === 'rev' || k === 'parentRev' ? undefined : v));
const isSharedDesign = id => (sharedCtx && state.id === id) || sharesOf(id).some(x => x.status === 'accepted') || sharedItems.some(x => x.design.id === id);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function merge3(base, ours, theirs) {
  if (same(ours, theirs)) return structuredClone(ours);
  if (same(base, ours)) return structuredClone(theirs);
  if (same(base, theirs)) return structuredClone(ours);
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  if (isObj(base) && isObj(ours) && isObj(theirs)) {
    const out = {};
    for (const k of new Set([...Object.keys(ours), ...Object.keys(theirs), ...Object.keys(base)])) {
      const inO = k in ours, inT = k in theirs, inB = k in base;
      if (!inO && !inT) continue;
      if (!inO) { if (!inB || !same(base[k], theirs[k])) out[k] = structuredClone(theirs[k]); continue; }   // אנחנו מחקנו, הם לא שינו: נשאר מחוק
      if (!inT) { if (!inB || !same(base[k], ours[k])) out[k] = structuredClone(ours[k]); continue; }
      out[k] = merge3(inB ? base[k] : undefined, ours[k], theirs[k]);
    }
    return out;
  }
  // רשימת הכרטיסים: אם רק צד אחד שינה את מספר הכרטיסים, לוקחים את הרשימה שלו וממזגים כל כרטיס שקיים בשלושתן
  if (Array.isArray(base) && Array.isArray(ours) && Array.isArray(theirs) && base.length && isObj(base[0])) {
    const list = structuredClone(ours.length !== base.length ? ours : theirs);
    const n = Math.min(base.length, ours.length, theirs.length);
    for (let i = 0; i < n; i++) list[i] = merge3(base[i], ours[i], theirs[i]);
    return list;
  }
  return structuredClone(ours);
}
function replaceDesign(target, next) {
  const keep = { id: target.id, saved: target.saved, updated: target.updated, deleted: target.deleted };
  for (const k of Object.keys(target)) delete target[k];
  Object.assign(target, next, keep);
  if (target !== state) return;
  cardIdx = Math.min(cardIdx, state.cards.length - 1);
  hist.base = snap();
  buildFields();
  buildColors();
  render();
}
async function mergeBeforeSave(owner, target) {
  const base = syncBase[target.id];
  const remote = await Cloud.loadShared(owner, target.id).catch(() => null);
  if (!remote) return;
  const theirs = JSON.parse(plainJson(upgrade(remote)));
  const tj = JSON.stringify(theirs);
  knownRev(remote.rev, tj);
  const from = (remote.parentRev && revs.get(remote.parentRev)) || base;
  syncRev[target.id] = remote.rev || null;
  syncBase[target.id] = tj;
  if (!base || tj === base) return;
  replaceDesign(target, merge3(JSON.parse(from), JSON.parse(plainJson(target)), theirs));
}
function applyRemote(d) {
  if (d.id !== state.id) return;
  const theirs = JSON.parse(plainJson(upgrade(d)));
  const tj = JSON.stringify(theirs), mine = plainJson(state);
  knownRev(d.rev, tj);
  // מתחילים מהגרסה שהשותף בנה עליה, אם אנחנו מכירים אותה
  const base = (d.parentRev && revs.get(d.parentRev)) || syncBase[d.id];
  syncBase[d.id] = tj;
  syncRev[d.id] = d.rev || null;
  if (tj === mine) return;                 // השמירה שלנו חזרה מהענן, או שאין שינוי
  if (!base) {
    // פעם ראשונה שרואים את העיצוב בענן: אם אין לנו שינויים שעוד לא נשמרו, מקבלים את הגרסה שלו
    if (dirty.has(d.id) || !((d.updated || 0) > (state.updated || 0))) return;
    replaceDesign(state, JSON.parse(tj));
  } else if (tj === base) {
    return;
  } else if (mine === base && !dirty.has(d.id)) {
    replaceDesign(state, JSON.parse(tj));
  } else {
    // שנינו שינינו: ממזגים, והתוצאה נשמרת בענן
    const merged = merge3(JSON.parse(base), JSON.parse(mine), theirs);
    replaceDesign(state, merged);
    if (plainJson(state) !== tj) persist(state);
  }
  toast('העיצוב עודכן אצל שותף', 2000);
}
function updateCommentsBtn() {
  const b = document.getElementById('commentsBtn');
  if (!b) return;
  b.hidden = !(account === 'user' && openIsShared());
  const n = comments.length;
  b.querySelector('.cm-count').textContent = n || '';
  b.querySelector('.cm-count').hidden = !n;
  b.classList.toggle('has-new', n > commentsSeen && !!watchKey);
}
const commentWhere = c => c.card == null ? '' : `${state.cards.length > 1 ? `כרטיס ${c.card + 1} · ` : ''}${sideName(state, c.side) || ''}`;
function openComments() {
  commentsSeen = comments.length;
  updateCommentsBtn();
  const body = openSheet('תגובות', `
    <div class="comments-list"></div>
    ${canComment() ? `<form class="comment-form">
      <textarea class="comment-text" rows="2" maxlength="2000" placeholder="מה דעתכם? התגובה תופיע ליד ${state.cards.length > 1 ? 'הכרטיס' : 'הצד'} שפתוח עכשיו"></textarea>
      <button class="btn btn-main btn-inline" type="submit">שליחה</button></form>`
      : '<p class="hint-small">יש לכם הרשאת צפייה, אז אפשר לקרוא תגובות אבל לא לכתוב.</p>'}`, () => { commentsSeen = comments.length; updateCommentsBtn(); });
  drawComments();
  const form = body.querySelector('.comment-form');
  if (form) form.onsubmit = e => {
    e.preventDefault();
    const ta = form.querySelector('.comment-text');
    const text = ta.value.trim();
    if (!text) return;
    const owner = sharedCtx ? sharedCtx.owner : Cloud.user.uid;
    withBusy(form.querySelector('button'), 'שולח...', async () => {
      try { await Cloud.addComment(owner, state.id, { text, card: cardIdx, side: sideKey }); ta.value = ''; commentsSeen = comments.length + 1; }
      catch (err) { console.warn(err); toast('התגובה לא נשלחה. נסו שוב', 4000); }
    });
  };
}
function drawComments() {
  const box = document.querySelector('#sheet .comments-list');
  if (!box) return;
  const me = Cloud.user && Cloud.user.uid;
  const owner = sharedCtx ? sharedCtx.owner : me;
  box.innerHTML = comments.length ? '' : '<p class="empty small">עוד אין תגובות.</p>';
  for (const c of comments) {
    const row = document.createElement('div');
    row.className = 'comment' + (c.uid === me ? ' mine' : '');
    const where = commentWhere(c);
    row.innerHTML = `<div class="cm-head"><b>${escapeXml(c.uid === me ? 'אני' : c.name || 'שותף')}</b><span class="cm-time">${formatDate(c.created)}</span>
      ${where ? `<button class="cm-where" title="מעבר לכרטיס">${escapeXml(where)}</button>` : ''}
      ${c.uid === me || owner === me ? '<button class="cm-del" title="מחיקה" aria-label="מחיקת התגובה">✕</button>' : ''}</div>
      <div class="cm-text"></div>`;
    row.querySelector('.cm-text').textContent = c.text;
    const w = row.querySelector('.cm-where');
    if (w) w.onclick = () => { closeSheet(); if (c.card < state.cards.length) goCard(c.card); if (c.side && c.side !== sideKey) switchSide(c.side); };
    const del = row.querySelector('.cm-del');
    if (del) del.onclick = () => Cloud.deleteComment(owner, state.id, c.id).catch(e => { console.warn(e); toast('לא הצלחתי למחוק', 3000); });
    box.appendChild(row);
  }
  box.scrollTop = box.scrollHeight;
}

// ---------- חשבון: כניסה עם גוגל או מצב אורח ----------
function setupAccount() {
  document.getElementById('googleBtn').onclick = e => signInGoogle(e.currentTarget);
  setupLanding();
  document.getElementById('nudgeSignIn').onclick = e => signInGoogle(e.currentTarget);
  document.getElementById('nudgeClose').onclick = () => { guestNudgeClosed = true; document.getElementById('guestNudge').hidden = true; fitSoon(); };
  document.getElementById('guestBtn').onclick = () => enterGuest();
  // אורח שסוגר את הדף מאבד את העיצובים, אז הדפדפן שואל לפני
  // גם משתמש מחובר: אם שינוי עוד לא הגיע לענן (שנייה אחרי עריכה, או כשאין אינטרנט), הדפדפן שואל לפני סגירה
  addEventListener('beforeunload', e => {
    if ((account === 'guest' && designs.length) || unsavedWork()) {
      flushSaves(); flushSettings();
      e.preventDefault(); e.returnValue = '';
    }
  });
  addEventListener('pagehide', () => { flushSaves(); flushSettings(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { flushSaves(); flushSettings(); } });

  if (!Cloud.configured()) { enterGuest(); return; }
  showWelcome('loading');
  const startCloud = () => Cloud.start(onAuth).catch(err => {
    console.warn('החיבור ל-Firebase נכשל', err);
    if (!account) showWelcome('choose');
    toast('לא הצלחתי להתחבר לענן. אפשר להמשיך כאורח', 4000);
  });
  // מי שכבר נכנס בעבר: מתחברים מיד. מבקר חדש רואה מיד את דף הנחיתה, ו-Firebase נטען ברקע
  Cloud.hasSavedLogin().then(saved => {
    if (saved) return startCloud();
    if (!account) showWelcome('choose');
    const later = () => (window.requestIdleCallback ? requestIdleCallback(startCloud, { timeout: 2500 }) : setTimeout(startCloud, 800));
    if (document.readyState === 'complete') later(); else addEventListener('load', later, { once: true });
  });
}

function showWelcome(mode) {
  const el = document.getElementById('welcome');
  // בלי חשבון מחובר, מבקר חדש מקבל את דף הנחיתה במקום חלון הבחירה
  if (mode === 'choose' && wantsLanding()) { el.hidden = true; return showLanding(); }
  if (mode) hideLanding();
  el.hidden = !mode;
  if (!mode) return;
  document.getElementById('welcomeLoading').hidden = mode !== 'loading';
  document.getElementById('welcomeChoose').hidden = mode === 'loading';
  document.getElementById('googleBtn').hidden = !Cloud.configured();
  document.getElementById('guestBtn').textContent = account === 'guest' ? 'חזרה כאורח' : 'המשך כאורח';
}

// ---------- דף הנחיתה ----------
// מבקר חדש (לא מחובר, ובלי מקום שמור בכתובת) רואה קודם דף שמסביר מה אפשר לעשות באתר.
// מי שמחובר כבר נכנס ישר לעורך, וגם ריענון (המקום שמור בכתובת) חוזר ישר לאותו מקום.
let landingDone = false;
const wantsLanding = () => !landingDone && !START_LOC.view;

function showLanding() {
  const el = document.getElementById('landing');
  if (!el.hidden) return;
  buildLandingCards();
  document.getElementById('welcome').hidden = true;
  el.hidden = false;
  el.scrollTop = 0;
  document.body.classList.add('landing-open');
  if (!ldTimer) ldStartMotion();
  if (!reducedMotion() && el.animate) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out' });
}

function hideLanding() {
  const el = document.getElementById('landing');
  if (el.hidden) return;
  landingDone = true;
  document.body.classList.remove('landing-open');
  if (reducedMotion() || !el.animate) { el.hidden = true; return; }
  el.style.pointerEvents = 'none';
  const done = () => { el.hidden = true; el.style.pointerEvents = ''; };
  el.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(1.015)' }], { duration: 320, easing: 'ease-in' }).finished.then(done, done);
}

// כרטיסים לדוגמה בדף הנחיתה, מצוירים באותו מנוע של העורך (לא נשמרים בשום מקום)
function ldMake(kind, layers, fonts, palette, texts, o = {}) {
  const d = newDesign(kind);
  delete d.fold; // בדף הנחיתה מציירים כל צד שטוח, והתלת ממד בנוי כאן ב-CSS
  d.palette = palette;
  if (o.size) d.size = o.size;
  if (o.foil) d.foil = o.foil;
  if (o.corners) d.corners = o.corners;
  const fill = (s, ls, tx) => {
    s.layers = ls;
    FIELD_KEYS.forEach((key, i) => {
      s.fields[key].font = fonts[i] || null;
      if (tx && tx[i] != null) s.fields[key].text = tx[i];
    });
  };
  fill(d.cards[0].sides.front, layers, texts);
  if (o.back) fill(d.cards[0].sides.back, o.back, o.backTexts || ['', '', '']);
  return d;
}
const ldSvg = (d, key = 'front') => cardSvg(d, d.cards[0].sides[key], { mark: false });
const ldR = d => { const { w, h } = sizeOf(d); return +(w / h).toFixed(4); };
const ldKindName = id => (KINDS.find(k => k.id === id) || {}).name || '';

function buildLandingCards() {
  const box = document.getElementById('ldCards');
  if (box.childElementCount) return;
  // שני צדדים מתחלפים: בכל אחד כמה סוגי כרטיסים, ובאמצע הזמנה מתקפלת בתלת ממד וכרטיס ישיבה שעומד
  const left = [
    ldMake('greeting', ['ripples', 'speckle'], BOLD, 'warm', ['שנה טובה', 'מאחלים לכם\nשנה טובה ומתוקה', 'באהבה, משפחת כהן']),
    ldMake('thanks', ['grid', 'fadelines'], CLEAN, 'olive', ['תודה רבה!', 'על הכול, מכל הלב', 'משפחת לוי']),
    ldMake('greeting', ['hanging', 'speckle'], HAND, 'sea', ['יום הולדת שמח', 'עד מאה ועשרים!', 'אוהבים, סבא וסבתא']),
  ];
  const right = [
    ldMake('bookmark', ['sketch', 'fadelines'], CLEAN, 'slate', ['קריאה נעימה', 'ספר טוב\nהוא חבר טוב', '']),
    ldMake('label', ['frame'], ['Frank Ruhl Libre', 'Frank Ruhl Libre', 'Amatic SC'], 'warm', ['ריבת תות', 'תוצרת בית', '2026']),
    ldMake('menu', ['double-frame'], FESTIVE, 'navy', null),
  ];
  const cycle = (list, cls) => `<div class="ld-card ${cls} ld-cycle">` + list.map((d, i) =>
    `<div class="ld-slide${i ? '' : ' on'}" style="--r:${ldR(d)}">${ldSvg(d)}<span class="ld-tag">${ldKindName(d.kind)}</span></div>`).join('') + '</div>';
  const invite = ldMake('invite', ['arch-window'], FESTIVE, 'ivory', ['נועה ויונתן', 'בשמחה רבה\nאנו מתכבדים להזמינכם\nלשמחת נישואינו', 'אולמי הגן, ירושלים'],
    { size: 'a6', foil: 'title', back: ['branch'], backTexts: ['', 'יום חמישי, כ"ה באדר\nקבלת פנים 19:00\nחופה 20:00', 'נשמח לראותכם'] });
  const place = ldMake('place', ['double-frame'], FESTIVE, 'navy', ['משפחת כהן', 'שולחן 5', '']);
  box.innerHTML = cycle(left, 'ld-card-0') +
    `<div class="ld-card ld-card-1 ld-3d-book" style="--r:${ldR(invite)}">${ld3dBook(invite)}<span class="ld-tag">הזמנה מתקפלת · תלת ממד</span></div>` +
    cycle(right, 'ld-card-2') +
    `<div class="ld-tent-wrap">${ld3dTent(place)}</div>`;
  buildLandingExtras();
  ldStartMotion();
}

// ספר: הכריכה נפתחת על הציר הימני (כמו כרטיס בעברית), ובפנים הצד השני של הכרטיס
function ld3dBook(d) {
  return `<div class="l3-book"><div class="l3-page">${ldSvg(d, 'back')}</div>` +
    `<div class="l3-cover"><div class="l3-face">${ldSvg(d)}</div><div class="l3-face l3-in"></div></div></div>`;
}
// כרטיס שולחני: שני חלקים בצורת אוהל, שמסתובב לאט
function ld3dTent(d) {
  return `<div class="l3-tent" style="--r:${ldR(d)}"><div class="l3-tf">${ldSvg(d)}</div><div class="l3-tb">${ldSvg(d)}</div><i class="l3-shadow"></i></div>`;
}
// שלושה חלקים כמו אקורדיון: נפתחים ונסגרים
function ld3dZig(d) {
  return `<div class="l3-zig" style="--r:${ldR(d)}"><div class="l3-z l3-z1">${ldSvg(d)}</div><div class="l3-z l3-z2">${ldSvg(d, 'back')}</div><div class="l3-z l3-z3">${ldSvg(d)}</div></div>`;
}

function buildLandingExtras() {
  const ex = (d, cap, key = 'front') => `<figure class="ld-ex"><div class="ld-ex-card" style="--r:${ldR(d)}">${ldSvg(d, key)}</div><figcaption>${cap}</figcaption></figure>`;
  const sets = {
    kinds: [
      [ldMake('greeting', ['ripples', 'speckle'], BOLD, 'warm', ['חנוכה שמח', 'שהאור של הנרות\nימלא את הבית שלכם בשמחה', 'משפחת כהן']), 'ברכה'],
      [ldMake('invite', ['double-frame'], FESTIVE, 'navy', ['בר מצווה', 'אנו מזמינים אתכם\nלשמוח איתנו בבר המצווה\nשל בננו איתי', 'יום שני, 18:30'], { foil: 'title' }), 'הזמנה'],
      [ldMake('thanks', ['floating', 'speckle'], HAND, 'warm', ['תודה רבה!', 'על הכול, מכל הלב', 'משפחת לוי']), 'תודה'],
      [ldMake('business', ['pinwheel'], CLEAN, 'slate', ['ישראל ישראלי', 'עיצוב והדפסה · 050-0000000', 'רחוב הדקל 5, ירושלים'], { corners: 1 }), 'כרטיס ביקור'],
      [ldMake('bookmark', ['sketch-center', 'cornerlines'], SERIF, 'sage', ['קריאה נעימה', 'ספר טוב\nהוא חבר טוב', '']), 'סימנייה'],
      [ldMake('label', ['sunrise'], ['Suez One', 'Frank Ruhl Libre', 'Heebo'], 'gold', ['דבש', 'מהכוורת שלנו', 'ראש השנה'], { corners: 2 }), 'תווית'],
      [ldMake('menu', ['branch'], FESTIVE, 'sage', null), 'תפריט'],
      [ldMake('table', ['arch-window'], FESTIVE, 'ivory', ['שולחן 7', '', '']), 'מספר שולחן'],
      [ldMake('greeting', ['arches'], SERIF, 'sea', ['רפואה שלמה', 'מאחלים לך\nהחלמה מהירה ובריאות טובה', 'החברים מהעבודה'], { size: 'a6l' }), 'ברכה לרוחב'],
      [ldMake('greeting', ['scatter'], HAND, 'olive', ['שבת שלום', 'שבת של מנוחה,\nשלווה ושמחה', ''], { size: 'tag' }), 'תג למתנה'],
    ],
    event: [
      [ldMake('invite', ['double-frame'], FESTIVE, 'navy', ['נועה ויונתן', 'בשמחה רבה ובהודיה לה׳\nאנו מתכבדים להזמינכם\nלשמחת נישואי ילדינו', 'אולמי הגן, ירושלים']), 'הזמנה'],
      [ldMake('menu', ['double-frame'], FESTIVE, 'navy', null), 'תפריט'],
      ...[1, 2, 3].map(i => [ldMake('table', ['double-frame'], FESTIVE, 'navy', [`שולחן ${i}`, '', '']), `שולחן ${i}`]),
      ...['משפחת כהן', 'יעל ודני', 'סבתא רחל', 'משפחת לוי'].map(nm => [ldMake('place', ['double-frame'], FESTIVE, 'navy', [nm, 'שולחן 2', '']), 'כרטיס ישיבה']),
      [ldMake('thanks', ['double-frame'], FESTIVE, 'navy', ['תודה שבאתם', 'שמחנו לחגוג איתכם', 'נועה ויונתן']), 'תודה'],
    ],
    palettes: PALETTES.map(p => [ldMake('greeting', ['ripples', 'speckle'], BOLD, p.id, ['חג שמח', 'מאחלים לכם\nחג של שמחה ונחת', 'משפחת כהן']), p.name]),
  };
  for (const car of document.querySelectorAll('#landing .ld-car')) {
    const track = car.querySelector('.ld-car-track');
    if (track.childElementCount) continue;
    track.innerHTML = (sets[car.dataset.car] || []).map(([d, cap]) => ex(d, cap)).join('');
    const step = () => { const it = track.firstElementChild; return it ? it.getBoundingClientRect().width + 18 : 200; };
    // בעברית הגלילה הולכת שמאלה: "הבא" = שמאלה
    car.querySelector('.ld-car-next').onclick = () => ldCarMove(track, 1, step());
    car.querySelector('.ld-car-prev').onclick = () => ldCarMove(track, -1, step());
    const pause = v => () => (track.dataset.pause = v);
    for (const ev of ['pointerenter', 'focusin', 'touchstart']) car.addEventListener(ev, pause('1'), { passive: true });
    for (const ev of ['pointerleave', 'focusout']) car.addEventListener(ev, pause(''));
  }
  const row = document.getElementById('ld3dRow');
  if (row && !row.childElementCount) {
    const book = ldMake('greeting', ['ripples', 'speckle'], BOLD, 'warm', ['יום הולדת שמח', 'עד מאה ועשרים!', ''],
      { back: ['speckle'], backTexts: ['', 'המון בריאות,\nאהבה ושמחה', 'אוהבים, המשפחה'] });
    const tent = ldMake('place', ['double-frame'], FESTIVE, 'navy', ['שולחן 12', 'משפחת אברהם', ''], { foil: 'title' });
    const zig = ldMake('greeting', ['grid'], CLEAN, 'olive', ['תודה', 'שלוש תמונות\nבכרטיס אחד', ''], { size: 'bm', back: ['fadelines'], backTexts: ['', 'אקורדיון', ''] });
    row.innerHTML =
      `<figure class="ld-3d-item"><div class="ld-3d-stage"><div class="ld-3d-book" style="--r:${ldR(book)}">${ld3dBook(book)}</div></div><figcaption>כמו ספר</figcaption></figure>` +
      `<figure class="ld-3d-item"><div class="ld-3d-stage">${ld3dTent(tent)}</div><figcaption>כרטיס שולחני שעומד</figcaption></figure>` +
      `<figure class="ld-3d-item"><div class="ld-3d-stage">${ld3dZig(zig)}</div><figcaption>אקורדיון בשלושה חלקים</figcaption></figure>`;
  }
}

function ldCarMove(track, dir, step) {
  const rtl = getComputedStyle(track).direction === 'rtl';
  const max = track.scrollWidth - track.clientWidth;
  const pos = Math.abs(track.scrollLeft);
  const smooth = reducedMotion() ? 'auto' : 'smooth';
  if (dir > 0 && pos >= max - 4) return track.scrollTo({ left: 0, behavior: smooth });
  if (dir < 0 && pos <= 4) return track.scrollTo({ left: rtl ? -max : max, behavior: smooth });
  track.scrollBy({ left: (rtl ? -1 : 1) * dir * step, behavior: smooth });
}

// תנועה בדף: הכרטיסים בראש הדף מתחלפים, והקרוסלות מתקדמות לבד (עוצרות כשהעכבר או האצבע עליהן)
let ldTimer = null;
function ldStartMotion() {
  clearInterval(ldTimer);
  if (reducedMotion()) return;
  let tick = 0;
  ldTimer = setInterval(() => {
    const el = document.getElementById('landing');
    if (el.hidden) { clearInterval(ldTimer); ldTimer = null; return; }
    if (document.hidden) return;
    tick++;
    for (const c of el.querySelectorAll('.ld-cycle')) {
      const slides = [...c.children], i = slides.findIndex(s => s.classList.contains('on'));
      slides[i].classList.remove('on');
      slides[(i + 1) % slides.length].classList.add('on');
    }
    for (const t of el.querySelectorAll('.ld-car-track')) {
      if (t.dataset.pause) continue;
      const r = t.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) continue;
      const it = t.firstElementChild;
      ldCarMove(t, 1, it ? it.getBoundingClientRect().width + 18 : 200);
    }
  }, 3600);
}

function setupLanding() {
  for (const b of document.querySelectorAll('#landing [data-ld]')) {
    // הכניסה עם Google חייבת לצאת ישר מהלחיצה (אחרת הדפדפן חוסם את החלון)
    b.onclick = e => {
      if (b.dataset.ld === 'google') return signInGoogle(e.currentTarget);
      hideLanding();
      enterGuest();
      // מבקר חדש שלוחץ "להתחיל לעצב" מתחיל במסך הפתיחה של עיצוב חדש
      if (!state.saved && currentView === 'edit') openWizard();
    };
  }
}

// אפליקציות כמו פייסבוק ואינסטגרם פותחות קישורים בדפדפן פנימי, ו-Google לא מרשה להיכנס משם
function inAppBrowser() {
  const ua = navigator.userAgent || '';
  return /FBAN|FBAV|FB_IAB|Instagram|Line\/|WhatsApp|Snapchat|TikTok|musical_ly|; wv\)/i.test(ua);
}

async function inAppHelp() {
  const android = /Android/i.test(navigator.userAgent);
  const r = await ask({
    title: 'צריך לפתוח את האתר בדפדפן',
    text: 'Google לא מאפשרת להיכנס מתוך האפליקציה שבה נפתח הקישור. ' +
      (android ? 'לחצו "פתיחה ב-Chrome", או בתפריט ⋮ בחרו "פתיחה בדפדפן".' : 'בתפריט ··· או בכפתור השיתוף בחרו "פתיחה ב-Safari", או העתיקו את הקישור והדביקו אותו ב-Safari.'),
    ok: 'העתקת הקישור', cancel: 'סגירה', alt: android ? 'פתיחה ב-Chrome' : '',
  });
  if (r === 'alt') {
    location.href = `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;end`;
  } else if (r) {
    try { await navigator.clipboard.writeText(location.href); toast('הקישור הועתק. הדביקו אותו בדפדפן', 4000); }
    catch { toast(location.href, 8000); }
  }
}

// חייב להיקרא ישר מהלחיצה, בלי לחכות לכלום לפני: אחרת ספארי ודפדפנים אחרים חוסמים את חלון הכניסה
function signInGoogle(btn) {
  if (inAppBrowser()) return inAppHelp();
  let job;
  try { job = Cloud.signIn(); } catch (e) { job = Promise.reject(e); }
  return withBusy(btn, 'נכנסים...', () => job.catch(signInFailed));
}

function signInFailed(e) {
  {
    const code = e && e.code || '';
    if (code.includes('popup-closed') || code.includes('cancelled-popup')) return;
    console.warn('הכניסה נכשלה', e);
    toast(code.includes('popup-blocked') ? 'הדפדפן חסם את חלון הכניסה. אפשרו חלונות קופצים ונסו שוב'
      : code.includes('unauthorized-domain') ? 'האתר עוד לא מאושר לכניסה ב-Firebase'
      : code.includes('network-request-failed') ? 'אין חיבור לאינטרנט. בדקו את החיבור ונסו שוב'
      : code.includes('operation-not-supported') || code.includes('web-storage-unsupported') ? 'הדפדפן הזה לא מאפשר להיכנס. נסו לפתוח את האתר ב-Chrome או ב-Safari'
      : `הכניסה לא הצליחה. נסו שוב${code ? ` (${code.replace('auth/', '')})` : ''}`, 6000);
  }
}

async function signOutNow() {
  await Promise.all([flushSaves(), flushSettings()]);
  await Cloud.signOut();
}

// פס קטן מעל הכרטיס: אורח שהתחיל לעבוד מקבל תזכורת שהעיצוב לא נשמר, עם כניסה בלחיצה אחת
let guestNudgeClosed = false;
function showGuestNudge() {
  const el = document.getElementById('guestNudge');
  const hide = guestNudgeClosed || account !== 'guest' || !Cloud.configured();
  if (el.hidden !== hide) { el.hidden = hide; fitSoon(); }
}

function enterGuest() {
  if (account === 'user') return;
  account = 'guest';
  showWelcome(null);
  updateAccountUi();
  showGuestNudge();
  restoreLoc();
}

async function onAuth(user) {
  if (user) return enterUser(user);
  if (account === 'user') {
    // יצאו מהחשבון: מנקים מהמסך את כל מה ששייך לו
    account = null;
    designs = [];
    dirty.clear();
    settingsDirty = false;
    templatesInCloud = false;
    clearTimeout(saveSettings.t);
    uploadedFonts.length = 0;
    for (const k in uploadedFontData) delete uploadedFontData[k];
    images = [];
    customPalettes = [];
    myTemplates = [];
    layerRowKey = '';
    lastBackup = 0;
    stopShareWatch();
    Plan.reset();
    ownShares = []; invites = []; sharedItems = [];
    startFresh();
    updateInviteDot();
    syncWatch();
    toast('יצאתם מהחשבון');
  }
  updateAccountUi();
  if (account !== 'guest') showWelcome('choose');
}

async function enterUser(user) {
  showWelcome('loading');
  try {
    const [list, meta] = await Promise.all([Cloud.loadDesigns(), Cloud.getMeta(), Plan.start()]);
    const fromGuest = account === 'guest' ? designs.filter(d => d.saved) : [];
    const guestFonts = account === 'guest' ? Object.entries(uploadedFontData) : [];
    const guestImages = account === 'guest' ? images.slice() : [];
    const guestPalettes = account === 'guest' ? customPalettes.slice() : [];
    const guestTemplates = account === 'guest' ? myTemplates.slice() : [];
    account = 'user';
    // הסרת הרקע החכמה יורדת ברקע אחרי שהאתר נרגע, כדי שתעבוד מיד כשצריך (js/bgremove.js)
    setTimeout(() => (window.requestIdleCallback || setTimeout)(() => SmartBg.preload()), 6000);
    const all = list.map(upgrade);
    // מנקים מהפח עיצובים ישנים
    const expired = all.filter(d => d.deleted && Date.now() - d.deleted >= TRASH_DAYS * 864e5);
    designs = all.filter(d => !expired.includes(d));
    removeFromCloud(expired.map(d => d.id));
    for (const d of designs) if (!knownSize(d)) d.size = 'a6';
    // מה שעוצב כאורח עובר לחשבון
    for (const d of fromGuest) if (!designs.some(x => x.id === d.id)) designs.push(d);
    if (fromGuest.length) persist(...fromGuest);
    for (const [name, data] of guestFonts) Cloud.saveFont(name, data).catch(() => {});
    lastBackup = meta.lastBackup || 0;
    customPalettes = [...(meta.palettes || []), ...guestPalettes.filter(p => !(meta.palettes || []).some(x => x.id === p.id))];
    if (meta.settings) { settings = { ...DEFAULT_SETTINGS, ...meta.settings }; keepSettingsLocal(); }
    // עוד אין הגדרות בחשבון: מה שנבחר בדפדפן הזה עולה לחשבון
    else if (JSON.stringify(settings) !== JSON.stringify(DEFAULT_SETTINGS)) setTimeout(saveSettings, 0);
    applySettings(false);
    buildPalettes();
    // התבניות שלי: מהאוסף שלהן, ועוד תבניות ישנות שעדיין במסמך המשתמש (עוברות לאוסף בשמירה הבאה)
    let cloudTpl = null;
    try { cloudTpl = await Cloud.loadTemplates(); }
    catch (e) { console.warn('התבניות שלי נשמרות במסמך המשתמש עד שיפורסמו כללי האבטחה החדשים', e); }
    templatesInCloud = !!cloudTpl;
    const oldTpl = (meta.templates || []).filter(t => !(cloudTpl || []).some(x => x.id === t.id));
    const known = [...(cloudTpl || []), ...oldTpl];
    myTemplates = [...known, ...guestTemplates.filter(t => !known.some(x => x.id === t.id))];
    layerRowKey = '';
    if (guestPalettes.length || guestTemplates.length || (templatesInCloud && oldTpl.length)) saveSettings();
    try {
      images = await Cloud.loadImages();
      images.sort((a, b) => (b.created || 0) - (a.created || 0));
      for (const im of images) { im.url = bufToDataUrl(im.data, im.type); im.parts = Math.max(1, Math.ceil(im.data.byteLength / (700 * 1024))); }
    } catch (e) { console.warn('לא הצלחתי לטעון תמונות', e); images = []; }
    for (const im of guestImages) if (!images.some(x => x.id === im.id)) { images.unshift(im); Cloud.saveImage(im).catch(() => {}); }
    await restoreUploadedFonts();
    let imported = 0;
    try { imported = await importLegacy(); }
    catch (e) { console.warn('ההעברה מהדפדפן לענן נכשלה, ננסה שוב בכניסה הבאה', e); }
    if (!state.saved) {
      const latest = designs.filter(d => !d.deleted).sort((a, b) => b.updated - a.updated)[0];
      if (latest) state = latest;
    }
    // אחרי ריענון: חוזרים לעיצוב, לכרטיס ולצד שהיו פתוחים
    const back = locDesign();
    if (back) { state = back; setSharedCtx(null); }
    sideKey = back && START_LOC.side === 'back' && !back.oneSided ? 'back' : 'front';
    cardIdx = back ? Math.min(START_LOC.card, state.cards.length - 1) : 0;
    buildEditor();
    resetHistory();
    showStep(state.saved ? 'design' : 'kind');
      showView(currentView);
    updateAccountUi();
    showWelcome(null);
    restoreLoc();
    startShareWatch();
    Plan.afterLogin();
    if (imported) toast(`${imported} עיצובים שהיו שמורים בדפדפן עברו לחשבון ✓`, 4500);
    else if (fromGuest.length) toast('העיצובים שלכם עברו לחשבון ✓');
  } catch (e) {
    console.warn('לא הצלחתי לטעון מהענן', e);
    toast(`לא הצלחתי לטעון את העיצובים מהענן. נסו לרענן את הדף (${String(e && (e.code || e.message) || '').slice(0, 60)})`, 7000);
    await Cloud.signOut().catch(() => {});
  }
}

function updateAccountUi() {
  const user = account === 'user' ? Cloud.user : null;
  const btn = document.getElementById('accountBtn');
  btn.hidden = !account;
  const first = user ? (user.displayName || user.email || '').split(' ')[0] : 'אורח';
  const avatar = user && user.photoURL
    ? `<img class="avatar" src="${escapeXml(user.photoURL)}" alt="" referrerpolicy="no-referrer">`
    : `<span class="avatar">${escapeXml((first || '?')[0])}</span>`;
  btn.innerHTML = `${avatar}<span class="account-name">${escapeXml(first)}</span><span class="gear-badge" aria-hidden="true">
    <svg class="ic-gear" viewBox="0 0 24 24"><path d="M10.34 4.58 L10.70 2.08 L13.30 2.08 L13.66 4.58 L16.07 5.58 L18.09 4.07 L19.93 5.91 L18.42 7.93 L19.42 10.34 L21.92 10.70 L21.92 13.30 L19.42 13.66 L18.42 16.07 L19.93 18.09 L18.09 19.93 L16.07 18.42 L13.66 19.42 L13.30 21.92 L10.70 21.92 L10.34 19.42 L7.93 18.42 L5.91 19.93 L4.07 18.09 L5.58 16.07 L4.58 13.66 L2.08 13.30 L2.08 10.70 L4.58 10.34 L5.58 7.93 L4.07 5.91 L5.91 4.07 L7.93 5.58Z"/><circle cx="12" cy="12" r="3.2"/></svg>
    <svg class="ic-pen" viewBox="0 0 24 24"><path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19z"/><path d="M13.5 7l3.5 3.5"/></svg></span>`;
  setAccountTitle();
  if (currentView === 'settings') buildSettingsPage();
  document.body.classList.toggle('is-guest', account === 'guest');
  if (account !== 'guest') document.getElementById('guestNudge').hidden = true;
}


// עיצוב חדש לא נפתח ריק: הפנים מקבלים עיצוב מוכן מתוך הצירופים המתוכננים, ומתחת לכרטיס מוצע "הצעה אחרת"
function dressNew() {
  const s = state.cards[0].sides.front;
  const pool = recipesFor(state.kind);
  applyRecipe(state, s, pool[Math.floor(Math.random() * pool.length)]);
  suggestion = { key: `${state.id}|0|front` };
}

function startFresh() {
  state = newDesign();
  setSharedCtx(null);
  dressNew();
  sideKey = 'front';
  cardIdx = 0;
  buildEditor();
  resetHistory();
  showStep('kind');
  showView('edit');
}
