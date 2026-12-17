// הסרת רקע חכמה והפיכת תמונה לתבנית.
// המודל האמיתי (כ-44MB, ב-models/isnet) לא רץ בבדיקות: SmartBg.remove מוחלף בגזירה פשוטה לפי צבע,
// כך שבודקים את כל הדרך באתר (כפתורים, חלון אישור, תמונה חדשה, החלפה על הכרטיס, עורך התבניות) בלי רשת.
const { test, expect } = require('@playwright/test');

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.route('**/firebase-config.js*', r => r.fulfill({ contentType: 'text/javascript', body: 'window.FIREBASE_CONFIG = {};' }));
  await page.goto('/index.html');
  await expect(page.locator('#card svg')).toBeVisible();
  await expect(page.locator('#intro')).toHaveCount(0);
  await page.evaluate(async () => {
    // תמונה: רקע כחול ועיגול כתום באמצע
    const c = document.createElement('canvas'); c.width = 400; c.height = 300;
    const x = c.getContext('2d'); x.fillStyle = '#6a9ccf'; x.fillRect(0, 0, 400, 300);
    x.fillStyle = '#e07a28'; x.beginPath(); x.arc(200, 150, 80, 0, Math.PI * 2); x.fill();
    const rec = await canvasImageRecord(c, 'תמונה');
    images.unshift(rec);
    buildImageRow();
    window.__asked = 0;
    // במקום המודל: משאירים רק את הפיקסלים הכתומים
    SmartBg.remove = async (src, { progress } = {}) => {
      if (progress) { progress(0.5); progress(1); }
      const img = new Image(); img.src = src; await img.decode();
      const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
      const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, cv.width, cv.height);
      let x0 = cv.width, y0 = cv.height, x1 = -1, y1 = -1;
      for (let i = 0; i < d.data.length; i += 4) {
        if (d.data[i] > 150) { const p = i / 4, px = p % cv.width, py = (p / cv.width) | 0; x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
        else d.data[i + 3] = 0;
      }
      g.putImageData(d, 0, 0);
      const out = document.createElement('canvas'); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
      out.getContext('2d').drawImage(cv, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
      out.box = { x0: x0 / cv.width, y0: y0 / cv.height, w: out.width / cv.width, h: out.height / cv.height };
      return out;
    };
  });
  return errors;
}

test('התמונות שלי: הסרת רקע יוצרת תמונה חדשה, והמקורית נשארת', async ({ page }) => {
  const errors = await open(page);
  await page.click('#accountBtn');
  await page.click('.set-tab[data-s=images]');
  await page.click('.img-item [data-bg]');
  // בלי שאלה על הורדה: מתחיל מיד
  await expect(page.locator('.img-item')).toHaveCount(2);
  const list = await page.evaluate(() => images.map(i => ({ name: i.name, ar: i.ar })));
  expect(list[0].name).toBe('תמונה (בלי רקע)');
  expect(list[0].ar).toBeCloseTo(1, 1); // נחתך סביב העיגול
  expect(list[1].name).toBe('תמונה');
  await page.locator('.img-item [data-bg]').nth(1).click();
  await expect(page.locator('.img-item')).toHaveCount(3);
  expect(errors).toEqual([]);
});

test('תמונה שהועלתה הופכת לתבנית: קווים, ובהסרת רקע חכמה גם אובייקט', async ({ page }) => {
  const errors = await open(page);
  await page.click('#accountBtn');
  await page.click('.set-tab[data-s=images]');
  await page.click('.img-item [data-tpl]');
  await expect(page.locator('#studio')).toBeVisible();
  await expect(page.locator('[data-a=addPic]')).toBeEnabled({ timeout: 15000 });
  await page.click('[data-group=cut]'); // "גזירת אובייקט" מתחילה בגזירה אוטומטית
  await expect.poll(() => page.evaluate(() => studio.pic.mode === 'smart' && studio.pic.ready)).toBe(true);
  await page.click('[data-a=addPic]');
  await expect.poll(() => page.evaluate(() => studio.d.items.map(i => i.type))).toEqual(['cut']);
  // קווי מתאר של האובייקט בלבד
  await page.click('[data-a=deselect]');
  await page.click('[data-tab=image]');
  await page.click('.sd-libimg >> nth=1');
  await expect(page.locator('[data-a=addPic]')).toBeEnabled({ timeout: 15000 });
  expect(await page.evaluate(() => studio.pic.mode)).toBe('edges'); // תמונה רגילה: עברה לבד לקווי מתאר
  await page.click('[data-a=more]'); // "עוד אפשרויות"
  await page.click('[data-smartfirst="1"]');
  await expect.poll(() => page.evaluate(() => studio.pic.smartFirst && studio.pic.ready), { timeout: 15000 }).toBe(true);
  await page.click('[data-a=addPic]');
  await expect.poll(() => page.evaluate(() => studio.d.items.map(i => i.type))).toEqual(['cut', 'trace']);
  await page.fill('#tplName', 'מתמונה');
  await page.click('#tplSave');
  expect(await page.evaluate(() => myTemplates.map(t => t.name))).toEqual(['מתמונה']);
  expect(errors).toEqual([]);
});

test('על הכרטיס: הסרת רקע מחליפה את התמונה באותו מקום, וביטול מחזיר', async ({ page }) => {
  const errors = await open(page);
  const id0 = await page.evaluate(() => { showStep('design'); const id = images[0].id; placeImage(id); return id; });
  await page.click('#itemTools [data-a=bg]');
  await expect.poll(() => page.evaluate(() => side().images[0].id)).not.toBe(id0);
  const p = await page.evaluate(() => side().images[0]);
  const { w: W, h: H } = await page.evaluate(() => sizeOf(state));
  expect(p.x).toBeCloseTo(W / 2, 0);
  expect(p.y).toBeCloseTo(H / 2, 0);
  expect(p.ar).toBeCloseTo(1, 1);
  await page.click('#undo');
  expect(await page.evaluate(() => side().images[0].id)).toBe(id0);
  // "לתבנית" מהכרטיס פותח את עורך התבניות עם התמונה
  await page.click('#itemTools [data-a=tpl]');
  await expect(page.locator('#studio')).toBeVisible();
  await expect.poll(() => page.evaluate(() => studio.pic && studio.pic.imgId)).toBe(id0);
  // סגירה מחזירה לכרטיס, לא להגדרות
  await page.click('#studio [data-a=close]');
  await expect(page.locator('#studio')).toBeHidden();
  expect(await page.evaluate(() => currentView)).toBe('edit');
  await expect(page.locator('#itemTools')).toBeVisible();
  expect(errors).toEqual([]);
});

test('בהעלאת תמונה שואלים אם להסיר רקע (לקישוטים), ואפשר גם להשאיר', async ({ page }) => {
  const errors = await open(page);
  const png = Buffer.from((await page.evaluate(() => images[0].url)).split(',')[1], 'base64');
  const file = { name: 'קישוט.webp', mimeType: 'image/webp', buffer: png };
  await page.click('#accountBtn');
  await page.click('.set-tab[data-s=images]');
  // להשאיר כמו שהיא
  await page.setInputFiles('#imageFile', file);
  await expect(page.locator('#dialog')).toBeVisible();
  await page.click('#dialog .dlg-cancel');
  await expect(page.locator('.img-item')).toHaveCount(2);
  expect(await page.evaluate(() => images[0].ar)).toBeCloseTo(4 / 3, 2);
  // להסיר רקע: נשמרת רק התמונה בלי הרקע
  await page.setInputFiles('#imageFile', file);
  await page.click('#dialog .dlg-ok'); // להסיר רקע
  await expect(page.locator('.img-item')).toHaveCount(3);
  const im = await page.evaluate(() => ({ name: images[0].name, ar: images[0].ar }));
  expect(im.name).toBe('קישוט');
  expect(im.ar).toBeCloseTo(1, 1);
  expect(errors).toEqual([]);
});

test('עורך התבניות בכרטיס צר וגבוה: הכרטיס נכנס במסך והכלים נשארים גלויים', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { state.size = 'dl'; });
  await page.click('#accountBtn');
  await page.click('.set-tab[data-s=images]');
  await page.click('.img-item [data-tpl]');
  await expect(page.locator('#studio')).toBeVisible();
  await expect(page.locator('[data-a=addPic]')).toBeEnabled({ timeout: 15000 });
  const vh = page.viewportSize().height;
  const card = await page.locator('#tplCard').boundingBox();
  const tools = await page.locator('#studio .sd-panel').boundingBox();
  expect(card.y + card.height).toBeLessThanOrEqual(vh);
  expect(tools.y).toBeLessThan(vh - 100); // לפחות חלק מהכלים על המסך
  await expect(page.locator('[data-group=lines]')).toBeInViewport();
  expect(errors).toEqual([]);
});

test('כשהסרת הרקע נכשלת יש הודעה ברורה לפי הסיבה, עם קוד', async ({ page }) => {
  await open(page);
  const t = await page.evaluate(() => [
    bgFailText(new Error('failed to call OrtRun(). ERROR_CODE: 6, ERROR_MESSAGE: std::bad_alloc')),
    bgFailText(Object.assign(new TypeError('Failed to fetch dynamically imported module: https://x'), { stage: 'lib' })),
    bgFailText(new Error('something odd')),
  ]);
  expect(t[0]).toContain('זיכרון');
  expect(t[0]).toContain('bad_alloc');
  expect(t[1]).toContain('אינטרנט');
  expect(t[2]).toContain('לא עבדה');
  expect(t[2]).toContain('something odd');
  // בעורך התבניות ההודעה מופיעה מתחת לתצוגה
  await page.evaluate(() => { SmartBg.remove = async () => { throw new Error('failed to call OrtRun(). ERROR_CODE: 6, ERROR_MESSAGE: std::bad_alloc'); }; });
  await page.click('#accountBtn');
  await page.click('.set-tab[data-s=images]');
  await page.click('.img-item [data-tpl]');
  await expect(page.locator('[data-a=addPic]')).toBeEnabled({ timeout: 15000 });
  await page.click('[data-group=cut]');
  await expect(page.locator('#studio .sd-err')).toContainText('זיכרון');
});

test('קבצי כלי הסרת הרקע נמצאים באתר עצמו', async ({ request }) => {
  for (const f of ['config.json', 'preprocessor_config.json', 'onnx/model_uint8.onnx']) {
    const r = await request.head('/models/isnet/' + f);
    expect(r.ok(), f).toBe(true);
  }
});

test('התמונות שלי: "על הכרטיס" שם את התמונה וחוזר לכרטיס, ומחיקה מהפינה', async ({ page }) => {
  const errors = await open(page);
  await page.click('#accountBtn');
  await page.click('.set-tab[data-s=images]');
  await page.click('.img-item [data-place]');
  await expect.poll(() => page.evaluate(() => currentView)).toBe('edit');
  expect(await page.evaluate(() => [currentStep, side().images.length, editMode])).toEqual(['design', 1, true]);
  await page.click('#accountBtn');
  await page.click('.set-tab[data-s=images]');
  await page.click('.img-item .img-del');
  await expect(page.locator('#dialog')).toBeVisible();
  await page.click('#dialog .dlg-ok');
  await expect(page.locator('.img-item')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('המרת תמונה: התוצאה והכפתור "הוספה לתבנית" מופיעים מיד אחרי הבחירה, בלי לגלול', async ({ page }) => {
  const errors = await open(page);
  await page.click('#accountBtn');
  await page.click('.set-tab[data-s=images]');
  await page.click('.img-item [data-tpl]');
  await expect(page.locator('[data-a=addPic]')).toBeEnabled({ timeout: 15000 });
  const order = await page.evaluate(() => {
    const y = sel => document.querySelector('#studio ' + sel).getBoundingClientRect().top;
    return [y('[data-group=lines]') < y('.sd-preview'), y('[data-a=addPic]') < y('[data-detail="1"]')];
  });
  expect(order).toEqual([true, true]);
  // האפשרויות הנוספות מוסתרות עד שמבקשים
  await expect(page.locator('[data-colors]')).toHaveCount(0);
  await page.click('[data-a=more]');
  await expect(page.locator('[data-colors]')).toHaveCount(2);
  expect(errors).toEqual([]);
});
