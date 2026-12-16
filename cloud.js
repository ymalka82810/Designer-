// חיבור ל-Firebase: כניסה עם גוגל, ושמירת העיצובים והגופנים בענן של כל משתמש.
// שום עיצוב או גופן לא נשמר בדפדפן. מבנה הנתונים ב-Firestore:
//   users/{uid}                       { lastBackup }
//   users/{uid}/designs/{id}          { json, updated, deleted }
//   users/{uid}/fonts/{id}            { name, parts, size }
//   users/{uid}/fonts/{id}/parts/{i}  { data } (חלקים של קובץ הגופן, כי מסמך מוגבל ל-1MB)
//   users/{uid}/images/{id}           { name, type, ar, parts, size, created } (תמונות וציורים שהעלו לכרטיסים)
//   users/{uid}/images/{id}/parts/{i} { data }
//   users/{uid}/designs/{id}/versions/{at}  { json, at, reason } (גרסאות קודמות, עד 30)
//   users/{uid}/designs/{id}/comments/{cid}  { uid, name, text, created, card, side } (תגובות על עיצוב)
//   shares/{owner}__{designId}__{email}       { owner, ownerName, ownerEmail, designId, designName, email, role, status, uid, name, created }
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

  async function loadDesigns() {
    const snap = await fb.getDocs(designsCol());
    const list = [];
    snap.forEach(d => { try { list.push(JSON.parse(d.data().json)); } catch (e) { console.warn('עיצוב פגום בענן', d.id); } });
    return list;
  }
  function saveDesign(d) {
    return fb.setDoc(fb.doc(designsCol(), d.id), { json: JSON.stringify(d), updated: d.updated || Date.now(), deleted: d.deleted || null });
  }
  const deleteDesign = id => fb.deleteDoc(fb.doc(designsCol(), id));

  // גרסאות קודמות של עיצוב: users/{uid}/designs/{id}/versions/{at} { json, at, reason }
  // שומרים עד VERSIONS_MAX גרסאות, והישנות נמחקות
  const VERSIONS_MAX = 30;
  const versionsCol = (owner, id) => fb.collection(db, 'users', owner || user.uid, 'designs', id, 'versions');
  async function listVersions(id, owner) {
    const snap = await fb.getDocs(versionsCol(owner, id));
    const list = [];
    snap.forEach(x => list.push({ id: x.id, ...x.data() }));
    return list.sort((a, b) => b.at - a.at);
  }
  async function saveVersion(id, json, reason, owner) {
    const at = Date.now();
    await fb.setDoc(fb.doc(versionsCol(owner, id), String(at)), { json, at, reason: reason || '' });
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
    return s.exists() ? JSON.parse(s.data().json) : null;
  }
  // שותף עם הרשאת עריכה שומר רק את העיצוב עצמו (לא מוחק, לא מעביר לפח)
  const saveShared = (owner, d) => fb.updateDoc(fb.doc(db, 'users', owner, 'designs', d.id), { json: JSON.stringify(d), updated: d.updated || Date.now() });
  // מעקב חי אחרי עיצוב משותף: כשמישהו אחר משנה אותו, מקבלים את הגרסה החדשה
  const watchDesign = (owner, designId, fn) => fb.onSnapshot(fb.doc(db, 'users', owner, 'designs', designId),
    s => { if (s.exists() && !s.metadata.hasPendingWrites) { try { fn(JSON.parse(s.data().json)); } catch (e) {} } }, () => {});

  // ---------- תגובות ----------
  const commentsCol = (owner, designId) => fb.collection(db, 'users', owner, 'designs', designId, 'comments');
  const watchComments = (owner, designId, fn, onErr = () => {}) => fb.onSnapshot(commentsCol(owner, designId),
    snap => fn(listOf(snap).sort((a, b) => a.created - b.created)), onErr);
  const addComment = (owner, designId, c) => fb.addDoc(commentsCol(owner, designId),
    { uid: user.uid, name: user.displayName || user.email || '', text: c.text, card: c.card ?? null, side: c.side || null, created: Date.now() });
  const deleteComment = (owner, designId, id) => fb.deleteDoc(fb.doc(commentsCol(owner, designId), id));

  async function getMeta() {
    const s = await fb.getDoc(userDoc());
    return s.exists() ? s.data() : {};
  }
  // async: גם שגיאה מיידית הופכת להבטחה שנדחית, כך שה-catch של מי שקרא לה תופס אותה
  const setMeta = async data => fb.setDoc(userDoc(), data, { merge: true });

  return {
    configured, hasSavedLogin, start, ready, signIn, signOut, loadDesigns, saveDesign, deleteDesign, listVersions, saveVersion, saveFont, loadFonts, getMeta, setMeta,
    saveImage, loadImages, deleteImage,
    myShares, myInvites, watchMyShares, watchInvites, invite, setShareRole, removeShare, answerInvite, loadShared, saveShared, watchDesign,
    watchComments, addComment, deleteComment,
    get user() { return user; },
    get auth() { return auth; },
  };
})();
