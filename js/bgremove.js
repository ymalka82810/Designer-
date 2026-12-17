// הסרת רקע חכמה: מודל בינה מלאכותית שרץ בדפדפן עצמו. בלי שרת, בלי מפתח ובלי תשלום.
// המודל: IS-Net (רישיון Apache-2.0), שמור באתר עצמו (models/isnet, כ-44MB). הספרייה שמריצה אותו
// (Transformers.js) נטענת מ-jsdelivr. בפעם הראשונה הכול יורד, ואחר כך הדפדפן שומר אצלו.
// התמונה עצמה לא יוצאת מהמכשיר.
// קודם היה כאן BiRefNet: בלי כרטיס גרפי מתאים (רוב הטלפונים) הוא נכשל תמיד בחוסר זיכרון (std::bad_alloc).
const SmartBg = (() => {
  const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
  const MODEL = 'isnet';
  const DTYPE = 'uint8';
  const SIZE_MB = 44; // גודל ההורדה החד פעמית
  const base = () => new URL('models/', document.baseURI).href;
  const fileUrl = f => base() + MODEL + '/' + f;
  const MODEL_FILE = `onnx/model_${DTYPE}.onnx`;
  let loading = null, onProgress = null;

  // האם המודל כבר שמור בדפדפן
  async function isReady() {
    if (loading || workerLoaded) return true;
    try { return !!(await (await caches.open('transformers-cache')).match(fileUrl(MODEL_FILE))); } catch { return false; }
  }
  async function downloadMb() { return SIZE_MB; }

  // שלב בתקלה: כדי לתת הודעה נכונה (רשת או זיכרון)
  const stage = (where, fn) => fn().catch(e => { if (e && typeof e === 'object') e.stage ||= where; throw e; });

  function load() {
    if (loading) return loading;
    loading = (async () => {
      if (preloading) { if (onProgress) onProgress(preFrac); await preloading; } // לא מורידים פעמיים
      const T = await stage('lib', () => import(LIB));
      // המודל מגיע מהאתר עצמו, לא מ-Hugging Face
      T.env.allowLocalModels = true;
      T.env.allowRemoteModels = false;
      T.env.localModelPath = base();
      const files = {};
      const progress_callback = p => {
        if (p.status !== 'progress' || !p.total) return;
        files[p.file] = [p.loaded, p.total];
        let a = 0, b = 0;
        for (const [l, t] of Object.values(files)) { a += l; b += t; }
        if (onProgress) onProgress(a / b);
      };
      const model = await stage('model', () => T.AutoModel.from_pretrained(MODEL, { progress_callback, device: 'wasm', dtype: DTYPE }));
      const processor = await stage('model', () => T.AutoProcessor.from_pretrained(MODEL));
      return { T, model, processor };
    })();
    loading.catch(() => (loading = null)); // אפשר לנסות שוב אחרי תקלה
    return loading;
  }

  async function toCanvas(src, max) {
    const img = new Image();
    img.src = src;
    await img.decode();
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(8, Math.round(img.naturalWidth * k));
    c.height = Math.max(8, Math.round(img.naturalHeight * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  }

  // ---- העבודה עצמה רצה ב-Web Worker (js/bgworker.js), כדי שהאתר לא יקפא בזמן שהמודל חושב ----
  const V = ((document.currentScript && document.currentScript.src) || '').match(/\?v=\w+/)?.[0] || '';
  let worker = null, workerLoaded = false, workerBroken = typeof Worker === 'undefined', seq = 0;
  const pending = new Map();
  function stopWorker(err) {
    if (worker) worker.terminate();
    worker = null;
    workerLoaded = false;
    for (const p of pending.values()) p.reject(err);
    pending.clear();
  }
  function getWorker() {
    if (workerBroken) return null;
    if (worker) return worker;
    try { worker = new Worker(new URL('js/bgworker.js' + V, document.baseURI), { type: 'module' }); } catch { workerBroken = true; return null; }
    worker.onmessage = ({ data }) => {
      const p = pending.get(data.id);
      if (!p) return;
      if (data.progress != null && !data.done && !data.error) return p.progress(data.progress);
      pending.delete(data.id);
      if (data.error) p.reject(Object.assign(new Error(data.error), { stage: data.stage }));
      else p.resolve(data);
    };
    // הדפדפן לא הצליח להפעיל את העבודה ברקע (דפדפן ישן): עוברים לעבודה בדף עצמו
    worker.onerror = e => { if (e.preventDefault) e.preventDefault(); workerBroken = true; stopWorker(Object.assign(new Error('worker'), { noWorker: true })); };
    return worker;
  }
  function ask(msg, progress, rgba) {
    const w = getWorker();
    if (!w) return Promise.reject(Object.assign(new Error('worker'), { noWorker: true }));
    const id = ++seq;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject, progress: progress || (() => {}) });
      w.postMessage({ ...msg, id, lib: LIB, base: base(), model: MODEL, dtype: DTYPE }, rgba ? [rgba] : []);
    });
  }

  // מחזיר קנבס של האובייקט בלבד (רקע שקוף), חתוך סביבו. box: איפה הוא בתוך התמונה המלאה
  // progress(f, שניות): f מתחת ל-1 = הורדה; 1 = המודל חושב (נקרא כל שנייה). אם progress זורק שגיאה (למשל "ביטול"), העבודה נעצרת
  async function remove(src, { progress } = {}) {
    let stop = null, timer = null;
    const stopped = new Promise((_, rej) => (stop = rej));
    stopped.catch(() => {});
    const report = (f, sec) => { try { if (progress) progress(f, sec); } catch (e) { stop(e); } };
    try {
      const canvas = await toCanvas(src, 1400);
      const { width: w, height: h } = canvas;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const im = ctx.getImageData(0, 0, w, h);
      let box, done;
      if (preloading) { report(preFrac); onProgress = f => report(f); await Promise.race([preloading, stopped]); } // לא מורידים פעמיים
      try {
        let thinking = false;
        const work = ask({ type: 'run', w, h, rgba: im.data.buffer }, f => {
          if (f < 1) return report(f);
          if (thinking) return;
          thinking = true;
          const t0 = Date.now();
          report(1, 0);
          timer = setInterval(() => report(1, Math.round((Date.now() - t0) / 1000)), 1000);
        }, im.data.buffer);
        const r = await Promise.race([work, stopped]);
        workerLoaded = true;
        done = new ImageData(new Uint8ClampedArray(r.rgba), w, h); // הפיקסלים המקוריים עברו לעבודה ברקע
        box = r.box;
      } catch (e) {
        if (e.name === 'Cancelled') { stopWorker(e); throw e; } // עוצרים את המודל באמת, ולא רק מסתירים
        if (!e.noWorker && e.stage !== 'lib') throw e;
        // אולי הדפדפן לא מריץ את זה ברקע: מנסים בדף עצמו, ואם זה עובד ממשיכים כך מעכשיו
        const cut = await removeHere(src, report);
        workerBroken = true;
        return cut;
      }
      if (!box) return null;
      ctx.putImageData(done, 0, 0);
      const { x0, y0, x1, y1 } = box;
      const cut = document.createElement('canvas');
      cut.width = x1 - x0 + 1; cut.height = y1 - y0 + 1;
      cut.getContext('2d').drawImage(canvas, x0, y0, cut.width, cut.height, 0, 0, cut.width, cut.height);
      cut.box = { x0: x0 / w, y0: y0 / h, w: cut.width / w, h: cut.height / h };
      return cut;
    } finally { clearInterval(timer); onProgress = null; }
  }

  // גיבוי לדפדפן שלא יודע להריץ את זה ברקע: אותה עבודה בדף עצמו (הדף ייתקע עד שזה ייגמר)
  async function removeHere(src, report) {
    onProgress = f => report(f);
    const { T, model, processor } = await load();
    report(1, 0);
    await new Promise(r => setTimeout(r, 60)); // שההודעה תספיק להופיע לפני שהדף נתקע
    const canvas = await toCanvas(src, 1400);
    const { width: w, height: h } = canvas;
    const mask = await stage('run', async () => {
      const { pixel_values } = await processor(T.RawImage.fromCanvas(canvas));
      const out = await model({ input_image: pixel_values });
      const prob = out.output_image || Object.values(out)[0]; // כבר בין 0 ל-1
      return T.RawImage.fromTensor(prob[0].mul(255).to('uint8')).resize(w, h);
    });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const im = ctx.getImageData(0, 0, w, h);
    const ch = mask.channels || 1;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let a = mask.data[i * ch];
      a = a < 14 ? 0 : a > 242 ? 255 : a;
      const fa = Math.min(im.data[i * 4 + 3], a);
      im.data[i * 4 + 3] = fa;
      if (fa > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return null;
    ctx.putImageData(im, 0, 0);
    const cut = document.createElement('canvas');
    cut.width = x1 - x0 + 1; cut.height = y1 - y0 + 1;
    cut.getContext('2d').drawImage(canvas, x0, y0, cut.width, cut.height, 0, 0, cut.width, cut.height);
    cut.box = { x0: x0 / w, y0: y0 / h, w: cut.width / w, h: cut.height / h };
    return cut;
  }

  // ההורדה לא שואלת: לחשבון רשום הכלי יורד ברקע כבר אחרי ההתחברות (preload), ואם לא, הוא יורד בשימוש הראשון
  async function confirmDownload() { return true; }

  // הורדה שקטה ברקע לזיכרון של הדפדפן (בלי להפעיל את המודל, כדי לא להעמיס על הטלפון)
  let preloading = null, preFrac = 0;
  function preload() {
    if (preloading || loading || workerLoaded) return preloading;
    const c = navigator.connection;
    if (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ''))) return null; // חיסכון בנתונים או רשת איטית: רק כשצריך
    preloading = (async () => {
      if (await isReady()) return;
      const cache = await caches.open('transformers-cache');
      for (const f of ['config.json', 'preprocessor_config.json', MODEL_FILE]) {
        const url = fileUrl(f);
        if (await cache.match(url)) continue;
        const res = await fetch(url);
        if (!res.ok) throw new Error('preload ' + res.status);
        const total = Number(res.headers.get('content-length')) || 0, reader = res.body.getReader(), parts = [];
        let got = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          parts.push(value); got += value.length;
          if (total && f.endsWith('.onnx')) { preFrac = got / total; if (onProgress) onProgress(preFrac); }
        }
        const headers = new Headers(res.headers);
        headers.set('content-length', String(got));
        await cache.put(url, new Response(new Blob(parts), { status: 200, headers }));
      }
    })().catch(e => console.warn('ההורדה ברקע של הסרת הרקע לא הצליחה, תנסה שוב בשימוש', e))
      .finally(() => { preloading = null; });
    return preloading;
  }

  // ניקוי ההורדה הישנה (BiRefNet, 115-224MB) שנשארה בזיכרון של הדפדפן
  setTimeout(() => {
    if (!window.caches) return;
    caches.open('transformers-cache').then(async c => {
      for (const r of await c.keys()) if (/BiRefNet/i.test(r.url)) await c.delete(r);
    }).catch(() => {});
  }, 8000);

  const api = { remove, isReady, confirmDownload, downloadMb, preload };
  return api;
})();

// הודעה ברורה לפי סוג התקלה. בסוף יש קוד קצר, כדי שאפשר יהיה לשלוח אותו ולדעת מה קרה
function bgFailText(e) {
  const msg = String((e && (e.message || e)) || '');
  const memory = /bad_alloc|out of memory|memory access out of bounds|Array buffer allocation|RangeError|Aborted\(|OOM/i.test(msg);
  const net = !memory && (e?.stage === 'lib' || /fetch|network|Load failed|dynamically imported module|404|preload/i.test(msg));
  const code = msg.replace(/^\w*Error:\s*/, '').replace(/\s+/g, ' ').slice(0, 70);
  const text = memory
    ? 'אין מספיק זיכרון במכשיר בשביל הסרת הרקע. סגרו לשוניות ואפליקציות אחרות ונסו שוב'
    : net
      ? 'לא הצלחתי להוריד את כלי הסרת הרקע. בדקו את החיבור לאינטרנט ונסו שוב'
      : 'הסרת הרקע לא עבדה במכשיר הזה. אפשר לנסות "גזירה לפי צבע" בעורך התבניות';
  return code ? `${text} (קוד: ${code})` : text;
}
// מה כתוב בזמן ההמתנה. בזמן שהמודל חושב סופרים שניות, כדי שיהיה ברור שהאתר עובד ולא תקוע
function bgWaitText(f, sec) {
  if (f < 1) return `מורידים את כלי הסרת הרקע (פעם אחת בלבד)... ${Math.round(f * 100)}%`;
  const t = sec >= 3 ? ` (${sec} שניות)` : '';
  return sec >= 8 ? `מזהים את האובייקט${t}. בטלפון זה יכול לקחת עד דקה` : `מזהים את האובייקט בתמונה...${t}`;
}
// התקדמות בחלון העבודה. גם בודק אם לחצו "ביטול" (וכך עוצר את המודל באמצע)
function bgJobProgress(f, sec = 0, prefix = '') {
  checkCancel();
  setJob('מסירים את הרקע', prefix + bgWaitText(f, sec), f < 1 ? f : null);
}

// הסרת רקע לתמונה מ"התמונות שלי": נוצרת תמונה חדשה בלי רקע, והמקורית נשארת
async function removeImageBg(id, { onCard = false } = {}) {
  const im = images.find(i => i.id === id);
  if (!im) return null;
  const place = onCard ? sideImages()[selImg] : null; // התמונה שעל הכרטיס, שתוחלף בסוף
  if (!(await SmartBg.confirmDownload())) return null;
  let box = null;
  const rec = await runJob('מסירים את הרקע', async () => {
    setJob('מסירים את הרקע', 'מכינים את הכלי...', 0);
    let canvas;
    try {
      canvas = await SmartBg.remove(im.url, { progress: bgJobProgress });
    } catch (e) {
      if (e.name === 'Cancelled') throw e;
      console.warn('הסרת הרקע נכשלה', e);
      toast(bgFailText(e), 9000);
      return null;
    }
    checkCancel();
    if (!canvas) { toast('לא מצאתי אובייקט ברור בתמונה הזו', 4000); return null; }
    box = canvas.box;
    return canvasImageRecord(canvas, im.name + ' (בלי רקע)');
  });
  if (!rec) return null;
  images.unshift(rec);
  if (account === 'user') Cloud.saveImage(rec).catch(e => { console.warn(e); toast('התמונה בלי הרקע נוספה, אבל השמירה שלה בחשבון לא הצליחה', 4000); });
  if (onCard) {
    // מחליפים את התמונה שעל הכרטיס באותו מקום ובאותו רוחב. "ביטול" מחזיר את המקורית
    const p = place;
    if (p && p.id === id && sideImages().includes(p)) {
      const b = box || { x0: 0, y0: 0, w: 1, h: 1 };
      const H = p.w / p.ar, cx = p.x - p.w / 2 + (b.x0 + b.w / 2) * p.w, cy = p.y - H / 2 + (b.y0 + b.h / 2) * H;
      const rot = (p.rot || 0) * Math.PI / 180, dx = cx - p.x, dy = cy - p.y;
      Object.assign(p, { id: rec.id, w: p.w * b.w, ar: rec.ar,
        x: p.x + dx * Math.cos(rot) - dy * Math.sin(rot), y: p.y + dx * Math.sin(rot) + dy * Math.cos(rot) });
      changed();
    }
  }
  buildImageRow();
  if (currentView === 'settings') buildSettingsPage();
  toast(onCard ? 'הרקע הוסר. התמונה המקורית נשארה ב"התמונות שלי"' : 'נוספה תמונה בלי רקע. המקורית נשארה', 4000);
  return rec;
}

// הפיכת תמונה מ"התמונות שלי" לתבנית: נפתח עורך התבניות עם התמונה מוכנה להמרה
function imageToTemplate(id) {
  const im = images.find(i => i.id === id);
  if (!im) return;
  if (studio) return startPic({ src: im.url, name: im.name, imgId: im.id });
  // העורך נפתח מעל המקום שבו נמצאים (הכרטיס או ההגדרות), ובסגירה חוזרים בדיוק לשם
  tplDraft = { name: im.name || '', base: '', rot: 0, edits: {}, items: [] };
  openStudio(tplDraft);
  startPic({ src: im.url, name: im.name, imgId: im.id });
}

// מיד אחרי העלאה: אפשר להסיר רקע (למשל לקישוטים ואביזרים). מחזיר את התמונות כמו שיישמרו:
// כל תמונה שהרקע שלה הוסר מחליפה את המקורית, ותמונה שלא הצליחה נשארת כמו שהיא
async function offerBgRemoval(list) {
  const many = list.length > 1;
  const yes = await ask({
    title: many ? `להסיר את הרקע מ-${list.length} התמונות?` : 'להסיר את הרקע מהתמונה?',
    text: 'מתאים לקישוטים ואביזרים: נשאר רק האובייקט, על רקע שקוף. אפשר גם להשאיר אותה כמו שהיא, ולהסיר רקע אחר כך ב"התמונות שלי".',
    ok: 'להסיר רקע', cancel: 'להשאיר כמו שהיא',
  });
  if (!yes || !(await SmartBg.confirmDownload())) return list;
  const out = list.slice();
  let failed = 0;
  await runJob('מסירים את הרקע', async () => {
    setJob('מסירים את הרקע', 'מכינים את הכלי...', 0);
    for (let i = 0; i < list.length; i++) {
      checkCancel();
      if (many) setJob('מסירים את הרקע', `תמונה ${i + 1} מתוך ${list.length}`, i / list.length);
      try {
        const canvas = await SmartBg.remove(list[i].url, { progress: (f, sec) => bgJobProgress(f, sec, many ? `תמונה ${i + 1} מתוך ${list.length}: ` : '') });
        if (canvas) out[i] = await canvasImageRecord(canvas, list[i].name);
        else failed++;
      } catch (e) {
        if (e.name === 'Cancelled') throw e;
        console.warn('הסרת הרקע נכשלה', e);
        failed++;
        if (i === 0) { toast(bgFailText(e), 9000); return; } // בדרך כלל תקלה ברשת: לא מנסים שוב לכל תמונה
      }
    }
  });
  if (failed && failed < list.length) toast(`ב-${failed} תמונות לא מצאתי אובייקט ברור, והן נשארו כמו שהן`, 4500);
  return out;
}
