// הסרת רקע ברקע של הדפדפן (Web Worker): המודל רץ כאן ולא בדף עצמו, כך שהאתר לא קופא בזמן שהוא עובד.
// נטען מ-js/bgremove.js. מקבל את הפיקסלים של התמונה, ומחזיר אותם עם רקע שקוף ואת המסגרת של האובייקט.
let loading = null;

function load(m) {
  if (loading) return loading;
  loading = (async () => {
    const T = await import(m.lib).catch(e => { e.stage = 'lib'; throw e; });
    T.env.allowLocalModels = true;
    T.env.allowRemoteModels = false;
    T.env.localModelPath = m.base;
    const files = {};
    const progress_callback = p => {
      if (p.status !== 'progress' || !p.total) return;
      files[p.file] = [p.loaded, p.total];
      let a = 0, b = 0;
      for (const [l, t] of Object.values(files)) { a += l; b += t; }
      postMessage({ id: m.id, progress: a / b });
    };
    try {
      const model = await T.AutoModel.from_pretrained(m.model, { progress_callback, device: 'wasm', dtype: m.dtype });
      const processor = await T.AutoProcessor.from_pretrained(m.model);
      return { T, model, processor };
    } catch (e) { if (e && typeof e === 'object') e.stage ||= 'model'; throw e; }
  })();
  loading.catch(() => (loading = null)); // אפשר לנסות שוב אחרי תקלה
  return loading;
}

async function run(m) {
  const { T, model, processor } = await load(m);
  postMessage({ id: m.id, progress: 1 });
  const { w, h } = m, px = new Uint8ClampedArray(m.rgba);
  let mask;
  try {
    const { pixel_values } = await processor(new T.RawImage(px, w, h, 4));
    const out = await model({ input_image: pixel_values });
    const prob = out.output_image || Object.values(out)[0]; // כבר בין 0 ל-1
    mask = await T.RawImage.fromTensor(prob[0].mul(255).to('uint8')).resize(w, h);
  } catch (e) { if (e && typeof e === 'object') e.stage ||= 'run'; throw e; }
  const ch = mask.channels || 1;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    let a = mask.data[i * ch];
    a = a < 14 ? 0 : a > 242 ? 255 : a; // שאריות חלשות של רקע נעלמות, והאובייקט נשאר מלא
    const fa = Math.min(px[i * 4 + 3], a);
    px[i * 4 + 3] = fa;
    if (fa > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return { rgba: px.buffer, box: x1 < 0 ? null : { x0, y0, x1, y1 } };
}

onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'load') { await load(m); postMessage({ id: m.id, done: true }); return; }
    const r = await run(m);
    postMessage({ id: m.id, done: true, ...r }, [r.rgba]);
  } catch (e) {
    postMessage({ id: m.id, error: String((e && (e.message || e)) || 'error'), stage: e && e.stage });
  }
};
