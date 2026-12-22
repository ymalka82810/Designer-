// שליחה, הורדה, PDF וביטול של עבודות ארוכות
const { test, expect } = require('@playwright/test');

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // חלון השיתוף של הטלפון: מדמים אותו ושומרים מה נשלח
  await page.addInitScript(() => {
    window.__shared = [];
    navigator.canShare = data => !!(data && data.files && data.files.length);
    navigator.share = async data => {
      if (!navigator.userActivation || !navigator.userActivation.isActive) throw new DOMException('no activation', 'NotAllowedError');
      window.__shared.push(data.files.map(f => ({ name: f.name, type: f.type, size: f.size })));
    };
  });
  await page.route('**/firebase-config.js*', r => r.fulfill({ contentType: 'text/javascript', body: 'window.FIREBASE_CONFIG = {};' }));
  await page.goto('/index.html');
  await expect(page.locator('#card svg')).toBeVisible();
  await page.click('#suggest .sg-again');
  await page.click('.step-tab[data-step=out]');
  return errors;
}

test('שליחת כרטיס יחיד: תמונה, אחרי לחיצה על "שליחה"', async ({ page }) => {
  const errors = await open(page);
  await page.click('#share');
  await expect(page.locator('#dialog .dlg-title')).toHaveText(/מוכן לשליחה/);
  await page.click('#dialog .dlg-ok');
  await expect.poll(() => page.evaluate(() => window.__shared.length)).toBe(1);
  const files = await page.evaluate(() => window.__shared[0]);
  expect(files.length).toBe(1);
  expect(files[0].type).toBe('image/jpeg');
  expect(files[0].size).toBeGreaterThan(5000);
  expect(errors).toEqual([]);
});

test('שליחת סדרה: קובץ PDF אחד', async ({ page }) => {
  const errors = await open(page);
  for (let i = 0; i < 4; i++) await page.click('#addCard');
  await page.click('#share');
  await expect(page.locator('#dialog .dlg-alt')).toBeVisible();
  await page.click('#dialog .dlg-ok'); // כל הסדרה
  await expect(page.locator('#dialog .dlg-title')).toHaveText(/מוכן לשליחה/, { timeout: 20000 });
  await page.click('#dialog .dlg-ok');
  await expect.poll(() => page.evaluate(() => window.__shared.length)).toBe(1);
  const files = await page.evaluate(() => window.__shared[0]);
  expect(files.length).toBe(1);
  expect(files[0].type).toBe('application/pdf');
  expect(errors).toEqual([]);
});

test('אפשר לבטל יצירת PDF באמצע', async ({ page }) => {
  const errors = await open(page);
  // סדרה גדולה, כמו 50 כרטיסים בטלפון
  await page.evaluate(() => { for (let i = 0; i < 49; i++) state.cards.push(structuredClone(state.cards[0])); changed(); });
  let downloaded = false;
  page.on('download', () => (downloaded = true));
  await page.click('#pdfBtn');
  await expect(page.locator('#job')).toBeVisible();
  await page.locator('#jobCancel').click({ force: true });
  await expect(page.locator('#job')).toBeHidden({ timeout: 15000 });
  await expect(page.locator('#toast')).toHaveText('בוטל');
  await page.waitForTimeout(500);
  expect(downloaded).toBe(false);
  expect(errors).toEqual([]);
});

test('הורדה ו-PDF מסתיימים ויורדים', async ({ page }) => {
  const errors = await open(page);
  const [img] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
  expect(img.suggestedFilename()).toMatch(/\.png$/);
  const [pdf] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('#pdfBtn')]);
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
  await expect(page.locator('#job')).toBeHidden();
  expect(errors).toEqual([]);
});

test('הדפסה: החלון "מכין" נסגר לפני ההדפסה, ובדף המודפס יש רק כרטיסים', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { window.__print = []; window.print = () => window.__print.push(document.getElementById('job').hidden); });
  await page.click('#print');
  // אחרי הכנה מבקשים לחיצה אם הדפדפן כבר לא מרשה להדפיס לבד
  const dlg = page.locator('#dialog .dlg-ok');
  await expect.poll(async () => (await page.evaluate(() => window.__print.length)) || (await dlg.isVisible() ? -1 : 0), { timeout: 15000 }).not.toBe(0);
  if (await dlg.isVisible()) await dlg.click();
  await expect.poll(() => page.evaluate(() => window.__print)).toEqual([true]);
  expect(await page.locator('#printArea .sheet').count()).toBeGreaterThan(0);
  await page.emulateMedia({ media: 'print' });
  const visible = await page.evaluate(() => [...document.body.children].filter(el => getComputedStyle(el).display !== 'none').map(el => el.id || el.className));
  expect(visible).toEqual(['printArea']);
  await page.emulateMedia({ media: 'screen' });
  expect(errors).toEqual([]);
});

test('הורדה של סדרה: כל תמונה כקובץ נפרד, בלי ZIP', async ({ page }) => {
  const errors = await open(page);
  await page.click('#addCard');
  await page.click('#addCard');
  const names = [];
  page.on('download', d => names.push(d.suggestedFilename()));
  await page.click('#download');
  await expect.poll(() => names.length, { timeout: 15000 }).toBe(3);
  expect(names.every(n => n.endsWith('.png'))).toBe(true);
  expect(names.some(n => n.endsWith('.zip'))).toBe(false);
  expect(errors).toEqual([]);
});

test('שליחת תמונה: שם קובץ באנגלית', async ({ page }) => {
  const errors = await open(page);
  await page.click('#share');
  await page.click('#dialog .dlg-ok');
  await expect.poll(() => page.evaluate(() => window.__shared.length)).toBe(1);
  expect(await page.evaluate(() => window.__shared[0][0].name)).toMatch(/^[\w.-]+\.jpg$/);
  expect(errors).toEqual([]);
});

test('שוליים לחיתוך: כל כרטיס בדף מקבל 3 מ"מ משלו, עם רווח בין הכרטיסים', async ({ page }) => {
  const errors = await open(page);
  const plan = () => page.evaluate(() => {
    const opt = printOptions(state).find(o => o.id === state.printMode);
    const pages = printPlan();
    return { label: opt.label, bleed: opt.layout ? opt.layout.bleed : null, items: pages[0].items.map(it => ({ x: it.x, y: it.y, w: it.w, h: it.h, b: it.bleed })) };
  });
  await page.evaluate(() => { state.kind = 'business'; state.size = 'bc'; state.printMode = 'max'; state.bleed = 0; changed(); });
  const off = await plan();
  expect(off.label).toMatch(/^12 /);
  await page.click('#bleedBox .dd-btn'); await page.click('.bleed-opt[data-v="3"]');
  const on = await plan();
  expect(on.bleed).toBe(3);
  expect(on.label).toMatch(/^10 /);
  // אין שני כרטיסים שקווי החיתוך שלהם נוגעים זה בזה: בין כרטיס לכרטיס יש לפחות 6 מ"מ
  const trims = on.items.map(it => ({ x1: it.x + it.b, y1: it.y + it.b, x2: it.x + it.w - it.b, y2: it.y + it.h - it.b }));
  for (const a of trims) for (const c of trims) {
    if (a === c) continue;
    const gapX = Math.max(c.x1 - a.x2, a.x1 - c.x2), gapY = Math.max(c.y1 - a.y2, a.y1 - c.y2);
    expect(Math.max(gapX, gapY)).toBeGreaterThanOrEqual(5.99);
  }
  expect(errors).toEqual([]);
});

test('קובץ לבית דפוס: עמוד לכל צד, גלישה של 5 מ"מ וסימני חיתוך, ובדיקה לפני הדפסה', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { state.kind = 'business'; state.size = 'bc'; state.corners = 1; const c = curCard(); c.sides.back.layers = ['grid']; changed(); });
  await expect(page.locator('#printChecks li')).toHaveCount(5);
  await expect(page.locator('#printChecks .pc-warn')).toHaveCount(0);
  // טקסט בהיר על רקע בהיר מסומן
  await page.evaluate(() => { side().color = '#FBF3E6'; changed(); });
  await expect(page.locator('#printChecks .pc-warn')).toContainText('בהיר');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('#shopPdf')]);
  expect(dl.suggestedFilename()).toBe('print-shop-90x50mm-bleed5mm.pdf');
  const pdf = require('fs').readFileSync(await dl.path(), 'latin1');
  expect(pdf.match(/\/Type \/Page\b/g).length).toBe(2);
  // 90×50 מ"מ + 5 מ"מ גלישה מכל צד + 10 מ"מ שוליים לסימנים = 120×80 מ"מ בנקודות
  expect(pdf).toContain('/MediaBox [0 0 340.16 226.77]');
  // הכרטיס עם הגלישה (100×60 מ"מ) יושב 10 מ"מ מהקצה, וסביבו 8 סימני חיתוך שחורים
  expect(pdf).toContain('283.46 0 0 170.08 28.35 28.35 cm');
  expect(pdf).toContain('0.5 w 0 G');
  expect((pdf.match(/ l S\n/g) || []).length).toBe(16);
  expect(errors).toEqual([]);
});

test('שוליים של 5 מ"מ, ותיקון אוטומטי שמכניס טקסט קרוב לקצה לאזור הבטוח', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { state.kind = 'business'; state.size = 'bc'; changed(); });
  await page.click('#bleedBox .dd-btn'); await page.click('.bleed-opt[data-v="5"]');
  expect(await page.evaluate(() => [bleedMm(state), printOptions(state)[0].layout.bleed])).toEqual([5, 5]);
  // טקסט שנגרר עד הקצה, ושורה ארוכה מדי
  await page.evaluate(() => {
    const s = side(), keys = fieldKeys(s);
    s.fields[keys[0]].dx = -400; s.fields[keys[0]].dy = -120;
    s.fields[keys[1]].text = 'שורה ארוכה מאוד מאוד שלא נכנסת בכלל ברוחב של כרטיס ביקור קטן';
    changed();
  });
  await expect(page.locator('#printChecks .pc-fix')).toBeVisible();
  const before = await page.evaluate(() => JSON.stringify(side().fields));
  await page.click('#printChecks .pc-fix');
  await expect(page.locator('#printChecks .pc-fix')).toHaveCount(0);
  // הכל הוקטן יחד: הטקסטים עצמם לא זזו ולא שונו, רק הצד כולו קיבל הקטנה
  expect(await page.evaluate(() => JSON.stringify(side().fields))).toBe(before);
  expect(await page.evaluate(() => side().fit)).toBeLessThan(1);
  await expect(page.locator('#card svg g[transform*="scale"]:not(.site-mark)')).toHaveCount(1);
  expect(await page.evaluate(() => fieldKeys(side()).some(k => textOutOfSafe(state, side(), k)))).toBe(false);
  // אפשר לבטל
  await page.click('#undo');
  expect(await page.evaluate(() => fieldKeys(side()).some(k => textOutOfSafe(state, side(), k)))).toBe(true);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('#shopPdf')]);
  expect(dl.suggestedFilename()).toBe('print-shop-90x50mm-bleed5mm.pdf');
  expect(errors).toEqual([]);
});

test('עם שוליים לחיתוך ההדפסה זהה למסך בתוך קו החיתוך', async ({ page }) => {
  const errors = await open(page);
  const diff = await page.evaluate(async () => {
    const s = side();
    const a = await sideCanvas(state, s, 1, 0, false), b = await sideCanvas(state, s, 1, 50, false);
    const w = a.width, h = a.height;
    const da = a.getContext('2d').getImageData(0, 0, w, h).data, db = b.getContext('2d').getImageData(50, 50, w, h).data;
    let sum = 0;
    for (let i = 0; i < da.length; i++) sum += Math.abs(da[i] - db[i]);
    return sum / da.length;
  });
  expect(diff).toBeLessThan(2);
  expect(errors).toEqual([]);
});

test('הדפסה של טווח כרטיסים: מכרטיס עד כרטיס', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { for (let i = 0; i < 4; i++) state.cards.push(structuredClone(state.cards[0])); changed(); });
  await page.evaluate(() => { state.printScope = 'range'; state.printFrom = 4; state.printTo = 2; changed(); });
  expect(await page.evaluate(() => [printRange(), printCards().length, srcPrintCards().length])).toEqual([[2, 4], 3, 3]);
  expect(errors).toEqual([]);
});

test('בהירות ולוגו: מסנן בהירות לעיצוב, והלוגו בתוך האזור הבטוח', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const s = side();
    if (!s.layers.length) s.layers.push(LAYERS[0].id);
    s.bri = { [s.layers[0]]: 0.3 };
    const svg = cardSvg(state, s, {});
    const { w: W, h: H } = sizeOf(state);
    const g = safeEdgeOf(state);
    const m = /class="site-mark" transform="translate\(([\d.]+) ([\d.]+)\) scale\(([\d.]+)\)/.exec(svg);
    return { bri: svg.includes('filter="url(#bri30)"'), inside: !!m && +m[1] + MARK_W * m[3] <= W - g + 0.5 && +m[2] + MARK_H * m[3] <= H - g + 0.5 && +m[1] >= g };
  });
  expect(r).toEqual({ bri: true, inside: true });
  expect(errors).toEqual([]);
});
