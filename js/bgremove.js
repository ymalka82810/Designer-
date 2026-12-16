// הסרת רקע חכמה: מודל בינה מלאכותית שרץ בדפדפן עצמו. בלי שרת, בלי מפתח ובלי תשלום.
// המודל: BiRefNet lite (רישיון MIT), נטען דרך Transformers.js מ-Hugging Face בפעם הראשונה בלבד.
// אחר כך הדפדפן שומר אותו אצלו, והסרת הרקע הבאה מתחילה מיד וגם בלי אינטרנט.
// התמונה עצמה לא יוצאת מהמכשיר.
const SmartBg = (() => {
  const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
  const MODEL = 'onnx-community/BiRefNet_lite-ONNX';
  const SIZE_MB = { gpu: 115, cpu: 224 }; // גודל ההורדה החד פעמית
  let loading = null, onProgress = null, gpuCheck = null;

  // עם WebGPU (רוב הדפדפנים החדשים) המודל קטן ומהיר יותר
  const hasGpu = () => (gpuCheck ||= (async () => {
    try { return !!(navigator.gpu && (await navigator.gpu.requestAdapter())); } catch { return false; }
  })());
  const modelFile = gpu => `onnx/${gpu ? 'model_fp16' : 'model'}.onnx`;

  // האם המודל כבר שמור בדפדפן (אז לא צריך לשאול לפני ההורדה)
  async function isReady() {
    if (loading) return true;
    try {
      const c = await caches.open('transformers-cache');
      return !!(await c.match(`https://huggingface.co/${MODEL}/resolve/main/${modelFile(await hasGpu())}`));
    } catch { return false; }
  }
  async function downloadMb() { return SIZE_MB[(await hasGpu()) ? 'gpu' : 'cpu']; }

  function load() {
    if (loading) return loading;
    loading = (async () => {
      const T = await import(LIB);
      const gpu = await hasGpu();
      const files = {};
      const progress_callback = p => {
        if (p.status !== 'progress' || !p.total) return;
        files[p.file] = [p.loaded, p.total];
        let a = 0, b = 0;
        for (const [l, t] of Object.values(files)) { a += l; b += t; }
        if (onProgress) onProgress(a / b);
      };
      const opts = { progress_callback };
      let model;
      try { model = await T.AutoModel.from_pretrained(MODEL, { ...opts, device: gpu ? 'webgpu' : 'wasm', dtype: gpu ? 'fp16' : 'fp32' }); }
      catch (e) {
        if (!gpu) throw e;
        console.warn('WebGPU לא עבד, עוברים למעבד', e);
        model = await T.AutoModel.from_pretrained(MODEL, { ...opts, device: 'wasm', dtype: 'fp32' });
      }
      const processor = await T.AutoProcessor.from_pretrained(MODEL);
      return { T, model, processor };
    })();
    loading.catch(() => (loading = null)); // אפשר לנסות שוב אחרי תקלה ברשת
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

  // מחזיר קנבס של האובייקט בלבד (רקע שקוף), חתוך סביבו. box: איפה הוא בתוך התמונה המלאה
  async function remove(src, { progress } = {}) {
    onProgress = progress || null;
    try {
      const { T, model, processor } = await load();
      if (progress) progress(1);
      const canvas = await toCanvas(src, 1400);
      const { width: w, height: h } = canvas;
      const { pixel_values } = await processor(T.RawImage.fromCanvas(canvas));
      const out = await model({ input_image: pixel_values });
      const logits = out.output_image || Object.values(out)[0];
      const mask = await T.RawImage.fromTensor(logits[0].sigmoid().mul(255).to('uint8')).resize(w, h);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const im = ctx.getImageData(0, 0, w, h);
      const ch = mask.channels || 1;
      let x0 = w, y0 = h, x1 = -1, y1 = -1;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        let a = mask.data[i * ch];
        a = a < 14 ? 0 : a > 242 ? 255 : a; // שאריות חלשות של רקע נעלמות, והאובייקט נשאר מלא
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
    } finally { onProgress = null; }
  }

  // לפני ההורדה הראשונה שואלים, כי זה קובץ גדול (חשוב בטלפון עם חבילת גלישה)
  async function confirmDownload() {
    if (await api.isReady()) return true;
    const mb = await api.downloadMb();
    return ask({
      title: 'להפעיל הסרת רקע חכמה?',
      text: `בפעם הראשונה הדפדפן מוריד את כלי הסרת הרקע (כ-${mb}MB, עדיף ב-WiFi). אחר כך הוא שמור במכשיר ועובד מהר, גם בלי אינטרנט. התמונות שלכם לא נשלחות לשום מקום.`,
      ok: 'להוריד ולהתחיל',
    });
  }

  const api = { remove, isReady, confirmDownload, downloadMb };
  return api;
})();

const BG_FAIL = 'לא הצלחתי להפעיל את הסרת הרקע. בדקו את החיבור לאינטרנט ונסו שוב';
// התקדמות בחלון העבודה. גם בודק אם לחצו "ביטול"
function bgJobProgress(f) {
  checkCancel();
  setJob('מסירים את הרקע', f < 1 ? `מורידים את הכלי (פעם אחת בלבד)... ${Math.round(f * 100)}%` : 'מזהים את האובייקט בתמונה...', f < 1 ? f : null);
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
      toast(BG_FAIL, 5000);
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
  setSection = 'templates';
  if (currentView !== 'settings') openSettings('templates'); else buildSettingsPage();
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
        const canvas = await SmartBg.remove(list[i].url, { progress: f => { if (f < 1) bgJobProgress(f); else checkCancel(); } });
        if (canvas) out[i] = await canvasImageRecord(canvas, list[i].name);
        else failed++;
      } catch (e) {
        if (e.name === 'Cancelled') throw e;
        console.warn('הסרת הרקע נכשלה', e);
        failed++;
        if (i === 0) { toast(BG_FAIL, 5000); return; } // בדרך כלל תקלה ברשת: לא מנסים שוב לכל תמונה
      }
    }
  });
  if (failed && failed < list.length) toast(`ב-${failed} תמונות לא מצאתי אובייקט ברור, והן נשארו כמו שהן`, 4500);
  return out;
}
