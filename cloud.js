// חיבור ל-Firebase: כניסה עם גוגל, ושמירת העיצובים והגופנים בענן של כל משתמש.
// שום עיצוב או גופן לא נשמר בדפדפן. מבנה הנתונים ב-Firestore:
//   users/{uid}                       { lastBackup }
//   users/{uid}/designs/{id}          { json, updated, deleted }
//   users/{uid}/fonts/{id}            { name, parts, size }
//   users/{uid}/fonts/{id}/parts/{i}  { data } (חלקים של קובץ הגופן, כי מסמך מוגבל ל-1MB)
//   users/{uid}/templates/{id}        { json, order } (התבניות שלי, כל תבנית במסמך משלה)
//   users/{uid}/images/{id}           { name, type, ar, parts, size, created } (תמונות וציורים שהעלו לכרטיסים)
//   users/{uid}/images/{id}/parts/{i} { data }
//   users/{uid}/designs/{id}/versions/{at}  { json, at, reason } (גרסאות קודמות, עד 30)
//   users/{uid}/designs/{id}/comments/{cid}  { uid, name, text, created, card, side } (תגובות על עיצוב)
//   shares/{owner}__{designId}__{email}       { owner, ownerName, ownerEmail, designId, designName, email, role, status, uid, name, created }
//   entitlements/{uid}                { pass, designs } (מה שולם. נכתב רק משרת התשלומים, server/pay-worker)
//     role: 'view' צפייה, 'comment' צפייה ותגובות, 'edit' עריכה. status: 'pending' עד שהמוזמן מאשר, 'accepted', 'declined'

// האם לזכור את הכניסה בין ביקורים. רק הכניסה עצמה נזכרת, לא העיצובים.
// false = צריך להיכנס עם גוגל מחדש בכל פעם שפותחים את האתר.
const REMEMBER_LOGIN = true;
const FONT_PART = 700 * 1024;

const Cloud = (() => {
  let fb = null, auth = null, db = null, user = null;

  const configured = () => !!(window.FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId);

  function loadSdk() {
    if (window.FB) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'vendor/firebase-13.5.0.js';
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  // האם יש בדפדפן כניסה שמורה של Firebase, בלי לטעון את Firebase עצמו (קובץ גדול).
  // מבקר בלי כניסה שמורה רואה את האתר מיד, ו-Firebase נטען ברקע.
  // לא יוצרים את מסד הנתונים של Firebase אם הוא לא קיים: אם נוצר ריק, Firebase לא יוכל לשמור בו את הכניסה.
  async function hasSavedLogin() {
    if (!REMEMBER_LOGIN || !window.indexedDB || !indexedDB.databases) return true; // לא יודעים: טוענים כרגיל
    try {
      const dbs = await indexedDB.databases();
      if (!dbs.some(d => d.name === 'firebaseLocalStorageDb')) return false;
      return await new Promise(resolve => {
        const req = indexedDB.open('firebaseLocalStorageDb');
        req.onupgradeneeded = () => { req.transaction.abort(); resolve(true); };
        req.onerror = () => resolve(true);
        req.onsuccess = () => {
          const idb = req.result;
          if (!idb.objectStoreNames.contains('firebaseLocalStorage')) { idb.close(); return resolve(false); }
          const keys = idb.transaction('firebaseLocalStorage', 'readonly').objectStore('firebaseLocalStorage').getAllKeys();
          keys.onsuccess = () => { idb.close(); resolve(keys.result.some(k => String(k).startsWith('firebase:authUser:'))); };
          keys.onerror = () => { idb.close(); resolve(true); };
        };
      });
    } catch (e) {
      return true;
    }
  }

  // מתחיל את החיבור (פעם אחת). onUser נקרא בכל פעם שמישהו נכנס או יוצא (null = אין משתמש)
  let started = null, onUserCb = null;
  function start(onUser) {
    if (onUser) onUserCb = onUser;
    if (!started) started = connect().catch(e => { started = null; throw e; });
    return started;
  }
  const ready = () => !!auth;
  async function connect() {
    if (!configured()) return false;
    await loadSdk();
    fb = window.FB;
    const app = fb.initializeApp(FIREBASE_CONFIG);
    auth = fb.getAuth(app);
    // memoryLocalCache: גם Firestore לא שומר עותק בדפדפן
    // ignoreUndefinedProperties: שדה ריק (undefined) באחת התבניות או ההגדרות לא מפיל את השמירה כולה.
    // בלי זה setDoc זורק שגיאה מיד, והאתר הציג "משהו השתבש" למשל בסוף גרירת הפס שבין הכלים לכרטיס
    db = fb.initializeFirestore(app, { localCache: fb.memoryLocalCache(), ignoreUndefinedProperties: true });
    if (window.FIREBASE_EMULATOR) {
      fb.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      fb.connectFirestoreEmulator(db, '127.0.0.1', 8080);
    }
    if (!REMEMBER_LOGIN) await fb.setPersistence(auth, fb.inMemoryPersistence);
    fb.onAuthStateChanged(auth, u => { user = u; if (onUserCb) onUserCb(u); });
    return true;
  }

  async function signIn() {
    // אם Firebase עוד לא נטען (מבקר שלחץ מהר מאוד): טוענים ואז נכנסים
    if (!auth) await start();
    const provider = new fb.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await fb.signInWithPopup(auth, provider);
  }
  const signOut = () => fb.signOut(auth);

  const userDoc = () => fb.doc(db, 'users', user.uid);
  const designsCol = () => fb.collection(db, 'users', user.uid, 'designs');
  const fontsCol = () => fb.collection(db, 'users', user.uid, 'fonts');

  // ---------- כיווץ עיצוב לפני השמירה ----------
  // תבנית שלי (למשל קווים שהועתקו מתמונה) נשמרת בכל כרטיס בנפרד, ויכולה לשקול עשרות קילובייטים.
  // בסדרה של הרבה כרטיסים העיצוב עבר את המגבלה של Firestore (1MB למסמך), והשמירה נכשלה שוב ושוב.
  // לכן בענן כל רשימת פריטים זהה נשמרת פעם אחת ב-itemPool, ובכרטיסים נשאר רק מספר ("@3").
  // בטעינה הכל חוזר למבנה הרגיל, כך ששאר האתר לא יודע על זה בכלל.
  const DOC_LIMIT = 1000000; // קצת פחות מ-1MB, כי גם שמות השדות נספרים
  const DESIGN_LIMIT = 900000; // כללי האבטחה (firestore.rules) מקבלים עיצוב עד 900,000 תווים
  function pack(d) {
    const pool = [], index = new Map();
    const json = JSON.stringify(d, function (k, v) {
      if (k !== 'items' || !v || typeof v !== 'object' || Array.isArray(v)) return v;
      const out = {};
      for (const [id, list] of Object.entries(v)) {
        if (!Array.isArray(list)) { out[id] = list; continue; }
        const key = JSON.stringify(list);
        if (!index.has(key)) { index.set(key, pool.length); pool.push(list); }
        out[id] = '@' + index.get(key);
      }
      return out;
    });
    if (!pool.length) return json;
    const obj = JSON.parse(json);
    obj.itemPool = pool;
    return JSON.stringify(obj);
  }
  function unpackObj(d) {
    const pool = d && d.itemPool;
    if (!pool) return d;
    delete d.itemPool;
    const walk = o => {
      if (!o || typeof o !== 'object') return;
      for (const [k, v] of Object.entries(o)) {
        if (k === 'items' && v && typeof v === 'object' && !Array.isArray(v)) {
          for (const [id, ref] of Object.entries(v)) if (typeof ref === 'string' && ref[0] === '@') v[id] = structuredClone(pool[+ref.slice(1)] || []);
        } else walk(v);
      }
    };
    walk(d);
    return d;
  }
  const unpack = json => unpackObj(JSON.parse(json));
  const bytes = str => new TextEncoder().encode(str).length;
  // עיצוב שגדול מדי לענן גם אחרי הכיווץ: שגיאה ברורה, במקום ניסיונות חוזרים שלא יצליחו
  function packChecked(d) {
    const json = pack(d);
    if (json.length >= DESIGN_LIMIT || bytes(json) > DOC_LIMIT) { const e = new Error('too large'); e.code = 'too-large'; throw e; }
    return json;
  }

  async function loadDesigns() {
    const snap = await fb.getDocs(designsCol());
    const list = [];
    snap.forEach(d => { try { list.push(unpack(d.data().json)); } catch (e) { console.warn('עיצוב פגום בענן', d.id); } });
    return list;
  }
  async function saveDesign(d) {
    return fb.setDoc(fb.doc(designsCol(), d.id), { json: packChecked(d), updated: d.updated || Date.now(), deleted: d.deleted || null });
  }
  // מחיקה לצמיתות: גם הגרסאות הקודמות, התגובות וההזמנות לשיתוף נמחקות, ולא נשאר מהעיצוב כלום בענן
  async function deleteDesign(id) {
    const sub = async name => {
      const snap = await fb.getDocs(fb.collection(db, 'users', user.uid, 'designs', id, name));
      await Promise.all(snap.docs.map(x => fb.deleteDoc(x.ref)));
    };
    await Promise.all([sub('versions'), sub('comments'),
      fb.getDocs(fb.query(sharesCol(), fb.where('owner', '==', user.uid), fb.where('designId', '==', id)))
        .then(snap => Promise.all(snap.docs.map(x => fb.deleteDoc(x.ref))))]);
    await fb.deleteDoc(fb.doc(designsCol(), id));
  }

  // ---------- התבניות שלי ----------
  // כל תבנית במסמך משלה (קודם כולן ישבו במסמך המשתמש, שמוגבל ל-1MB, ו-18 תבניות קווים כבר מילאו אותו).
  // saved: מה שכבר נמצא בענן (מזהה -> תוכן), כדי לשלוח רק תבניות שהשתנו ולמחוק רק מה שהוסר
  const templatesCol = () => fb.collection(db, 'users', user.uid, 'templates');
  let savedTpl = new Map();
  async function loadTemplates() {
    const snap = await fb.getDocs(templatesCol());
    const list = [];
    savedTpl = new Map();
    snap.forEach(x => {
      try {
        const { json, order } = x.data();
        list.push({ order: order || 0, t: JSON.parse(json) });
        savedTpl.set(x.id, `${order || 0}|${json}`);
      } catch (e) { console.warn('תבנית פגומה בענן', x.id); }
    });
    return list.sort((a, b) => a.order - b.order).map(x => x.t);
  }
  async function syncTemplates(list) {
    const keep = new Set();
    await Promise.all(list.map(async (t, order) => {
      const json = JSON.stringify(t);
      keep.add(t.id);
      if (savedTpl.get(t.id) === `${order}|${json}`) return;
      if (json.length >= DESIGN_LIMIT) { const e = new Error('too large'); e.code = 'too-large'; throw e; }
      await fb.setDoc(fb.doc(templatesCol(), t.id), { json, order });
      savedTpl.set(t.id, `${order}|${json}`);
    }));
    await Promise.all([...savedTpl.keys()].filter(id => !keep.has(id)).map(async id => {
      await fb.deleteDoc(fb.doc(templatesCol(), id));
      savedTpl.delete(id);
    }));
  }

  // גרסאות קודמות של עיצוב: users/{uid}/designs/{id}/versions/{at} { json, at, reason }
  // שומרים עד VERSIONS_MAX גרסאות, והישנות נמחקות
  const VERSIONS_MAX = 30;
  const versionsCol = (owner, id) => fb.collection(db, 'users', owner || user.uid, 'designs', id, 'versions');
  async function listVersions(id, owner) {
    const snap = await fb.getDocs(versionsCol(owner, id));
    const list = [];
    snap.forEach(x => {
      const v = { id: x.id, ...x.data() };
      // גרסה שנשמרה מכווצת חוזרת לטקסט הרגיל של העיצוב
      if (v.json && v.json.includes('"itemPool"')) { try { v.json = JSON.stringify(unpack(v.json)); } catch (e) {} }
      list.push(v);
    });
    return list.sort((a, b) => b.at - a.at);
  }
  async function saveVersion(id, json, reason, owner) {
    const at = Date.now();
    await fb.setDoc(fb.doc(versionsCol(owner, id), String(at)), { json: packChecked(JSON.parse(json)), at, reason: reason || '' });
    const list = await listVersions(id, owner);
    await Promise.all(list.slice(VERSIONS_MAX).map(v => fb.deleteDoc(fb.doc(versionsCol(owner, id), v.id))));
  }

  // שם גופן יכול להכיל כל תו, אבל מזהה מסמך לא יכול להכיל /
  const fontId = name => encodeURIComponent(name).replace(/\./g, '%2E').slice(0, 300);

  async function saveFont(name, data) {
    const bytes = new Uint8Array(data);
    const id = fontId(name);
    const parts = Math.max(1, Math.ceil(bytes.length / FONT_PART));
    for (let i = 0; i < parts; i++) {
      const chunk = bytes.subarray(i * FONT_PART, (i + 1) * FONT_PART);
      await fb.setDoc(fb.doc(fontsCol(), id, 'parts', String(i)), { data: fb.Bytes.fromUint8Array(chunk) });
    }
    // המסמך הראשי נכתב אחרון, כך שגופן חצי-שמור לא מופיע ברשימה
    await fb.setDoc(fb.doc(fontsCol(), id), { name, parts, size: bytes.length });
  }

  async function loadFonts() {
    const snap = await fb.getDocs(fontsCol());
    const out = [];
    for (const d of snap.docs) {
      try {
        const { name, parts, size } = d.data();
        const all = new Uint8Array(size);
        let at = 0;
        for (let i = 0; i < parts; i++) {
          const p = await fb.getDoc(fb.doc(fontsCol(), d.id, 'parts', String(i)));
          const chunk = p.data().data.toUint8Array();
          all.set(chunk, at);
          at += chunk.length;
        }
        out.push({ name, data: all.buffer });
      } catch (e) { console.warn('לא הצלחתי לטעון גופן מהענן', d.id, e); }
    }
    return out;
  }

  // תמונות: נשמרות בחלקים כמו גופנים
  const imagesCol = () => fb.collection(db, 'users', user.uid, 'images');
  async function saveImage(img) {
    const bytes = new Uint8Array(img.data);
    const parts = Math.max(1, Math.ceil(bytes.length / FONT_PART));
    for (let i = 0; i < parts; i++) {
      const chunk = bytes.subarray(i * FONT_PART, (i + 1) * FONT_PART);
      await fb.setDoc(fb.doc(imagesCol(), img.id, 'parts', String(i)), { data: fb.Bytes.fromUint8Array(chunk) });
    }
    await fb.setDoc(fb.doc(imagesCol(), img.id), { name: img.name, type: img.type, ar: img.ar, parts, size: bytes.length, created: img.created });
  }
  async function loadImages() {
    const snap = await fb.getDocs(imagesCol());
    const out = [];
    for (const d of snap.docs) {
      try {
        const { name, type, ar, parts, size, created } = d.data();
        const all = new Uint8Array(size);
        let at = 0;
        for (let i = 0; i < parts; i++) {
          const p = await fb.getDoc(fb.doc(imagesCol(), d.id, 'parts', String(i)));
          const chunk = p.data().data.toUint8Array();
          all.set(chunk, at);
          at += chunk.length;
        }
        out.push({ id: d.id, name, type, ar, created, data: all.buffer });
      } catch (e) { console.warn('לא הצלחתי לטעון תמונה מהענן', d.id, e); }
    }
    return out;
  }
  async function deleteImage(id, parts = 4) {
    for (let i = 0; i < parts; i++) await fb.deleteDoc(fb.doc(imagesCol(), id, 'parts', String(i))).catch(() => {});
    await fb.deleteDoc(fb.doc(imagesCol(), id));
  }

  // ---------- שיתוף ----------
  const sharesCol = () => fb.collection(db, 'shares');
  const myEmail = () => (user && user.email || '').toLowerCase();
  const shareId = (owner, designId, email) => `${owner}__${designId}__${email}`;
  const listOf = snap => snap.docs.map(d => ({ id: d.id, ...d.data() }));
  // ההזמנות ששלחתי (לכל העיצובים שלי)
  const myShares = async () => listOf(await fb.getDocs(fb.query(sharesCol(), fb.where('owner', '==', user.uid))));
  // ההזמנות שקיבלתי
  const myInvites = async () => myEmail() ? listOf(await fb.getDocs(fb.query(sharesCol(), fb.where('email', '==', myEmail())))) : [];
  // מעקב חי: ההזמנות ששלחתי ושקיבלתי מתעדכנות לבד (אישור, הרשאה חדשה, ביטול)
  const watchMyShares = (fn, onErr) => fb.onSnapshot(fb.query(sharesCol(), fb.where('owner', '==', user.uid)), s => fn(listOf(s)), onErr);
  const watchInvites = (fn, onErr) => fb.onSnapshot(fb.query(sharesCol(), fb.where('email', '==', myEmail())), s => fn(listOf(s)), onErr);
  async function invite(design, designName, email, role) {
    email = email.trim().toLowerCase();
    const id = shareId(user.uid, design.id, email);
    const data = { owner: user.uid, ownerName: user.displayName || '', ownerEmail: user.email || '', designId: design.id, designName,
      email, role, status: 'pending', uid: null, name: '', created: Date.now() };
    await fb.setDoc(fb.doc(sharesCol(), id), data);
    return { id, ...data };
  }
  const setShareRole = (id, role) => fb.updateDoc(fb.doc(sharesCol(), id), { role });
  const removeShare = id => fb.deleteDoc(fb.doc(sharesCol(), id));
  const answerInvite = (id, yes) => fb.updateDoc(fb.doc(sharesCol(), id),
    { status: yes ? 'accepted' : 'declined', uid: user.uid, name: user.displayName || '', answered: Date.now() });
  // עיצוב של מישהו אחר ששותף איתי
  async function loadShared(owner, designId) {
    const s = await fb.getDoc(fb.doc(db, 'users', owner, 'designs', designId));
    return s.exists() ? unpack(s.data().json) : null;
  }
  // שותף עם הרשאת עריכה שומר רק את העיצוב עצמו (לא מוחק, לא מעביר לפח)
  const saveShared = async (owner, d) => fb.updateDoc(fb.doc(db, 'users', owner, 'designs', d.id), { json: packChecked(d), updated: d.updated || Date.now() });
  // מעקב חי אחרי עיצוב משותף: כשמישהו אחר משנה אותו, מקבלים את הגרסה החדשה
  const watchDesign = (owner, designId, fn) => fb.onSnapshot(fb.doc(db, 'users', owner, 'designs', designId),
    s => { if (s.exists() && !s.metadata.hasPendingWrites) { try { fn(unpack(s.data().json)); } catch (e) {} } }, () => {});

  // ---------- תגובות ----------
  const commentsCol = (owner, designId) => fb.collection(db, 'users', owner, 'designs', designId, 'comments');
  const watchComments = (owner, designId, fn, onErr = () => {}) => fb.onSnapshot(commentsCol(owner, designId),
    snap => fn(listOf(snap).sort((a, b) => a.created - b.created)), onErr);
  const addComment = (owner, designId, c) => fb.addDoc(commentsCol(owner, designId),
    { uid: user.uid, name: user.displayName || user.email || '', text: c.text, card: c.card ?? null, side: c.side || null, created: Date.now() });
  const deleteComment = (owner, designId, id) => fb.deleteDoc(fb.doc(commentsCol(owner, designId), id));

  // מה שולם (plan.js). רק שרת התשלומים כותב לשם
  const watchPlan = (fn, onErr) => fb.onSnapshot(fb.doc(db, 'entitlements', user.uid), s => fn(s.exists() ? s.data() : {}), onErr);
  const idToken = () => user.getIdToken();

  async function getMeta() {
    const s = await fb.getDoc(userDoc());
    return s.exists() ? s.data() : {};
  }
  // async: גם שגיאה מיידית הופכת להבטחה שנדחית, כך שה-catch של מי שקרא לה תופס אותה
  // גם כאן יש מגבלה של 1MB (התבניות שלי עם קווים מתמונה יכולות להגיע אליה)
  const setMeta = async data => {
    if (bytes(JSON.stringify(data)) > DOC_LIMIT) { const e = new Error('too large'); e.code = 'too-large'; throw e; }
    return fb.setDoc(userDoc(), data, { merge: true });
  };

  return {
    pack, unpack, loadTemplates, syncTemplates, configured, hasSavedLogin, start, ready, signIn, signOut, loadDesigns, saveDesign, deleteDesign, listVersions, saveVersion, saveFont, loadFonts, getMeta, setMeta,
    saveImage, loadImages, deleteImage,
    myShares, myInvites, watchMyShares, watchInvites, invite, setShareRole, removeShare, answerInvite, loadShared, saveShared, watchDesign,
    watchComments, addComment, deleteComment, watchPlan, idToken,
    get user() { return user; },
    get auth() { return auth; },
  };
})();
