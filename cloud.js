// חיבור ל-Firebase: כניסה עם גוגל, ושמירת העיצובים והגופנים בענן של כל משתמש.
// שום עיצוב או גופן לא נשמר בדפדפן. מבנה הנתונים ב-Firestore:
//   users/{uid}                       { lastBackup }
//   users/{uid}/designs/{id}          { json, updated, deleted }
//   users/{uid}/fonts/{id}            { name, parts, size }
//   users/{uid}/fonts/{id}/parts/{i}  { data } (חלקים של קובץ הגופן, כי מסמך מוגבל ל-1MB)
//   users/{uid}/images/{id}           { name, type, ar, parts, size, created } (תמונות וציורים שהעלו לכרטיסים)
//   users/{uid}/images/{id}/parts/{i} { data }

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

  // מתחיל את החיבור. onUser נקרא בכל פעם שמישהו נכנס או יוצא (null = אין משתמש)
  async function start(onUser) {
    if (!configured()) return false;
    await loadSdk();
    fb = window.FB;
    const app = fb.initializeApp(FIREBASE_CONFIG);
    auth = fb.getAuth(app);
    // memoryLocalCache: גם Firestore לא שומר עותק בדפדפן
    db = fb.initializeFirestore(app, { localCache: fb.memoryLocalCache() });
    if (window.FIREBASE_EMULATOR) {
      fb.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      fb.connectFirestoreEmulator(db, '127.0.0.1', 8080);
    }
    if (!REMEMBER_LOGIN) await fb.setPersistence(auth, fb.inMemoryPersistence);
    fb.onAuthStateChanged(auth, u => { user = u; onUser(u); });
    return true;
  }

  async function signIn() {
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

  async function getMeta() {
    const s = await fb.getDoc(userDoc());
    return s.exists() ? s.data() : {};
  }
  const setMeta = data => fb.setDoc(userDoc(), data, { merge: true });

  return {
    configured, start, signIn, signOut, loadDesigns, saveDesign, deleteDesign, saveFont, loadFonts, getMeta, setMeta,
    saveImage, loadImages, deleteImage,
    get user() { return user; },
    get auth() { return auth; },
  };
})();
