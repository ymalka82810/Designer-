// דף הנחיתה: מבקר חדש (בלי חשבון ובלי מקום שמור בכתובת) רואה אותו לפני העורך.
// ריענון (המקום שמור בכתובת) לא מציג אותו, וחוזר ישר לעורך.
const { test, expect } = require('@playwright/test');

async function open(page, url = '/index.html') {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.route('**/firebase-config.js*', r => r.fulfill({ contentType: 'text/javascript', body: 'window.FIREBASE_CONFIG = {};' }));
  await page.goto(url);
  await expect(page.locator('#card svg')).toBeVisible();
  await page.evaluate(() => document.getElementById('intro')?.remove());
  return errors;
}

test('מבקר חדש רואה את דף הנחיתה, ו"להתחיל לעצב" מכניס לעורך', async ({ page }) => {
  const errors = await open(page);
  // מה שקורה כשהחשבון נטען ואין משתמש מחובר
  await page.evaluate(() => showWelcome('choose'));
  await expect(page.locator('#landing')).toBeVisible();
  await expect(page.locator('#welcome')).toBeHidden();
  // בראש הדף כמה סוגי כרטיסים והזמנה בתלת ממד, ובהמשך קרוסלות עם דוגמאות
  expect(await page.locator('#ldCards .ld-slide svg').count()).toBeGreaterThanOrEqual(6);
  await expect(page.locator('#ldCards .l3-cover svg')).toHaveCount(1);
  for (const key of ['kinds', 'event', 'palettes']) expect(await page.locator(`.ld-car[data-car=${key}] .ld-ex svg`).count()).toBeGreaterThanOrEqual(6);
  await expect(page.locator('#ld3dRow .ld-3d-item')).toHaveCount(3);
  await page.locator('#landing .ld-hero [data-ld=start]').click();
  await expect(page.locator('#landing')).toBeHidden();
  await expect(page.locator('#welcome')).toBeHidden();
  await expect(page.locator('#card svg')).toBeVisible();
  expect(await page.evaluate(() => account)).toBe('guest');
  // אחרי שכבר נכנסו, חלון הכניסה הרגיל חוזר להיות חלון קטן
  await page.evaluate(() => showWelcome('choose'));
  await expect(page.locator('#welcome')).toBeVisible();
  await expect(page.locator('#landing')).toBeHidden();
  expect(errors).toEqual([]);
});

test('ריענון עם מקום שמור בכתובת לא מציג את דף הנחיתה', async ({ page }) => {
  const errors = await open(page, '/index.html#v=edit&s=text');
  await page.evaluate(() => showWelcome('choose'));
  await expect(page.locator('#landing')).toBeHidden();
  await expect(page.locator('#welcome')).toBeVisible();
  expect(errors).toEqual([]);
});

test('כניסה עם משתמש מחובר מסתירה את דף הנחיתה', async ({ page }) => {
  await open(page);
  await page.evaluate(() => showWelcome('choose'));
  await expect(page.locator('#landing')).toBeVisible();
  // enterUser קורא ל-showWelcome('loading') ואז ל-showWelcome(null)
  await page.evaluate(() => { showWelcome('loading'); showWelcome(null); });
  await expect(page.locator('#landing')).toBeHidden();
  await expect(page.locator('#welcome')).toBeHidden();
});
