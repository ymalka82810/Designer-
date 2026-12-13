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
  await page.click('#suggest .sg-yes');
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
