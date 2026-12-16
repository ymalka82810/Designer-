// הפס שבין לוח הכלים לכרטיס (במחשב): גרירה לא מציגה "משהו השתבש".
// שתי סיבות היו לכך: אזהרת ResizeObserver שהדפדפן מדווח בזמן שינוי גודל נחשבה לתקלה,
// ושמירת ההגדרות בחשבון נפלה מיד (setDoc זורק) כשהיה שדה ריק (undefined) באחת התבניות.
const { test, expect } = require('@playwright/test');
const http = require('http');

const GUEST = 'window.FIREBASE_CONFIG = {};';
const EMU = 'window.FIREBASE_CONFIG = { apiKey: "demo-key", authDomain: "demo-designer.firebaseapp.com", projectId: "demo-designer", appId: "1:1:web:1" }; window.FIREBASE_EMULATOR = true;';
const up = () => new Promise(r => http.get('http://127.0.0.1:8080', res => { res.resume(); r(true); }).on('error', () => r(false)));

async function open(page, config = GUEST) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/firebase-config.js*', r => r.fulfill({ contentType: 'text/javascript', body: config }));
  await page.goto('/index.html');
  await expect(page.locator('#intro')).toHaveCount(0, { timeout: 10000 });   // פתיח האתר מכסה את הפס עד שהוא נגמר
  return errors;
}
async function drag(page) {
  const bar = page.locator('#splitter');
  await expect(bar).toBeVisible();
  const bb = await bar.boundingBox();
  const x = bb.x + bb.width / 2, y = bb.y + Math.min(200, bb.height / 2);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 220, y, { steps: 20 });   // מגדילים את הכלים
  await page.mouse.move(x + 320, y, { steps: 30 });   // ומקטינים עד הסוף
  await page.mouse.up();
}

test('גרירת הפס משנה את רוחב הכלים בלי הודעת תקלה', async ({ page, isMobile }) => {
  test.skip(isMobile, 'הפס קיים רק במחשב');
  const errors = await open(page);
  await expect(page.locator('#card svg')).toBeVisible();
  const before = await page.locator('#view-edit .panel').evaluate(el => el.offsetWidth);
  await drag(page);
  const after = await page.locator('#view-edit .panel').evaluate(el => el.offsetWidth);
  expect(after).toBeLessThan(before);
  await page.waitForTimeout(800);
  await expect(page.locator('#crash')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('אזהרת ResizeObserver לא מציגה הודעת תקלה', async ({ page }) => {
  await open(page);
  await expect(page.locator('#card svg')).toBeVisible();
  // לולאת ResizeObserver אמיתית: הדפדפן מדווח עליה כשגיאה עם כתובת הדף
  const msg = await page.evaluate(() => new Promise(res => {
    addEventListener('error', e => res(e.message), { once: true });
    const d = document.createElement('div');
    document.body.append(d);
    new ResizeObserver(() => { d.style.width = (d.offsetWidth + 10) + 'px'; }).observe(d);
    setTimeout(() => res(''), 2000);
  }));
  expect(msg).toMatch(/ResizeObserver loop/);
  await expect(page.locator('#crash')).toHaveCount(0);
});

test('שמירת ההגדרות בחשבון לא נופלת על שדה ריק בתבנית', async ({ page, isMobile }) => {
  test.skip(isMobile || !(await up()), 'צריך אמולטור של Firebase');
  const errors = await open(page, EMU);
  await page.waitForFunction(() => window.FB && Cloud.ready());
  await page.evaluate(() => FB.signInWithCredential(Cloud.auth, FB.GoogleAuthProvider.credential(JSON.stringify({
    sub: 'split' + Date.now(), email: `split${Date.now()}@example.com`, email_verified: true, name: 'בדיקה' }))));
  await expect.poll(() => page.evaluate(() => account)).toBe('user');
  await page.evaluate(() => myTemplates.push({ id: 'myx', name: 'x', base: '', rot: 0, edits: {},
    items: [{ id: 'i1', type: 'trace', parts: [], ar: 1, x: 0.5, y: 0.5, w: 0.3, h: 0.3, c: undefined }] }));
  await drag(page);
  await page.waitForTimeout(1200);   // השמירה יוצאת 600ms אחרי סוף הגרירה
  await expect(page.locator('#crash')).toHaveCount(0);
  expect(errors).toEqual([]);
  // אותה שמירה כמו בסוף הגרירה מצליחה (לא קוראים חזרה מהאמולטור: בדיקת השיתוף מוחקת אותו במקביל)
  const res = await page.evaluate(() => Cloud.setMeta({ settings, palettes: customPalettes, templates: myTemplates }).then(() => 'ok', e => e.message));
  expect(res).toBe('ok');
});
