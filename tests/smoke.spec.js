// בדיקת עשן: האתר נפתח, הכרטיס מצויר, ואין שגיאות. רצה במחשב ובטלפון.
// החיבור ל-Firebase מנותק בבדיקות (מצב אורח בלבד), כדי שהבדיקה לא תלויה ברשת.
const { test, expect } = require('@playwright/test');

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.route('**/firebase-config.js*', r => r.fulfill({ contentType: 'text/javascript', body: 'window.FIREBASE_CONFIG = {};' }));
  await page.goto('/index.html');
  await expect(page.locator('#card svg')).toBeVisible();
  return errors;
}

test('הדף נפתח והכרטיס מצויר בלי שגיאות', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('#card svg text').first()).toBeVisible();
  await expect(page.locator('#accountBtn')).toBeVisible();
  await expect(page.locator('#welcome')).toBeHidden();
  expect(errors).toEqual([]);
});

test('יצירת עיצוב, שמירה ב"העיצובים שלי" וביטול', async ({ page }) => {
  const errors = await open(page);
  await page.click('#suggest .sg-yes');
  await expect.poll(() => page.evaluate(() => side().layers.length)).toBeGreaterThan(0);
  await expect(page.locator('#countMine')).toHaveText('1');
  await page.click('#suggest .sg-again');
  await page.click('#undo');
  await page.click('.tab[data-view=mine]');
  await expect(page.locator('#mineList .gitem')).toHaveCount(1);
  await page.click('.tab[data-view=edit]');
  expect(errors).toEqual([]);
});

test('כל השלבים בעורך נפתחים', async ({ page }) => {
  const errors = await open(page);
  for (const step of ['kind', 'design', 'text', 'out']) {
    await page.click(`.step-tab[data-step=${step}]`);
    await expect(page.locator(`.step[data-step=${step}]`)).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('חלון אישור לפני ערבוב צבעים, וביטול לא משנה כלום', async ({ page }) => {
  const errors = await open(page);
  await page.click('#suggest .sg-yes');
  await page.click('.step-tab[data-step=design]');
  const seed = await page.evaluate(() => side().seed);
  await page.click('#shuffle');
  await expect(page.locator('#dialog')).toBeVisible();
  await page.click('#dialog .dlg-cancel');
  await expect(page.locator('#dialog')).toBeHidden();
  expect(await page.evaluate(() => side().seed)).toBe(seed);
  expect(errors).toEqual([]);
});

test('דף ההגדרות: כל החלקים נפתחים, ומצב לילה עובד', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('#accountBtn .ic-pen')).toBeHidden();
  await page.click('#accountBtn');
  await expect(page.locator('#view-settings')).toBeVisible();
  // בהגדרות: בלי פס האזורים, והכפתור מראה עט לחזרה
  await expect(page.locator('.top .tabs')).toBeHidden();
  await expect(page.locator('#accountBtn .ic-pen')).toBeVisible();
  await expect(page.locator('#accountBtn .ic-gear')).toBeHidden();
  for (const s of ['basic', 'display', 'colors', 'images', 'text']) {
    await page.click(`.set-tab[data-s=${s}]`);
    await expect(page.locator('#setBody .set-block').first()).toBeVisible();
  }
  await page.click('.set-tab[data-s=basic]');
  await page.click('.set-row[data-key=mode] [data-v=night]');
  await expect(page.locator('html')).toHaveClass(/night/);
  await page.click("#accountBtn");
  await expect(page.locator('#view-edit')).toBeVisible();
  // הכפתור למעלה עובד כמתג: פותח וסוגר את ההגדרות
  await page.click('.tab[data-view=mine]');
  await page.click('#accountBtn');
  await expect(page.locator('#view-settings')).toBeVisible();
  await page.click('#accountBtn');
  await expect(page.locator('#view-mine')).toBeVisible();
  // וגם כפתור "חזור" של הדפדפן
  await page.click('#accountBtn');
  await page.goBack();
  await expect(page.locator('#view-mine')).toBeVisible();
  expect(errors).toEqual([]);
});

test('יצירת ערכת צבעים ובחירה בה לכרטיס', async ({ page }) => {
  const errors = await open(page);
  await page.click('#accountBtn');
  await page.click('.set-tab[data-s=colors]');
  await page.click('#palNew');
  await page.click('.swatch[data-role=orange] >> nth=5');
  await page.click('#palSave');
  await page.click("#accountBtn");
  await page.click('.step-tab[data-step=design]');
  await page.click('#palettes .palette[data-id^=my]');
  expect(await page.evaluate(() => !!state.palColors)).toBe(true);
  expect(errors).toEqual([]);
});

test('העלאת תמונה, הנחה על הכרטיס וייצוא', async ({ page }) => {
  const errors = await open(page);
  await page.click('.step-tab[data-step=design]');
  // תמונה קטנה שנוצרת בבדיקה עצמה
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mP8z8DwHwMDAwMjIwMDAwBA+wP9u3K5WQAAAABJRU5ErkJggg==', 'base64');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.img-add')]);
  await chooser.setFiles({ name: 'dot.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('#card svg image')).toHaveCount(1);
  const size = await page.evaluate(async () => (await sideCanvas(state, side(), 1)).width);
  expect(size).toBeGreaterThan(100);
  expect(errors).toEqual([]);
});

test('תצוגת שורה מציגה את כל הכרטיסים בסדרה', async ({ page }) => {
  const errors = await open(page);
  await page.click('#addCard');
  await page.click('#addCard');
  await page.evaluate(() => { settings.view = 'row'; applySettings(); });
  await expect(page.locator('#cardRow .row-card')).toHaveCount(3);
  expect(errors).toEqual([]);
});

test('מעבר חלק בין אזורים, שלבים ולשוניות הגדרות', async ({ page }) => {
  const errors = await open(page);
  // רושמים כל אנימציה שמתחילה, כדי לוודא שהמעבר לא קופץ בבת אחת
  await page.evaluate(() => { window._anims = []; document.addEventListener('animationstart', e => window._anims.push(e.animationName + ':' + (e.target.id || e.target.className))); });
  for (const sel of ['.tab[data-view=mine]', '.tab[data-view=edit]', '.step-tab[data-step=text]', '#accountBtn', '.set-tab[data-s=colors]']) {
    await page.click(sel);
    await page.waitForTimeout(150);
  }
  const anims = await page.evaluate(() => window._anims);
  expect(anims).toContain('from-left:view-mine');
  expect(anims).toContain('from-right:view-edit');
  expect(anims.some(a => a.startsWith('from-left:') && a.includes('step'))).toBe(true);
  expect(anims).toContain('rise:view-settings');
  expect(anims).toContain('from-left:setBody');
  // בסוף האנימציה לא נשאר מחלקה תלויה
  await expect(page.locator('#view-settings')).not.toHaveClass(/rise/);
  expect(errors).toEqual([]);
});

test('כשהמכשיר מבקש פחות תנועה, אין אנימציית מעבר', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors = await open(page);
  await page.evaluate(() => { window._anims = []; document.addEventListener('animationstart', e => window._anims.push(e.animationName)); });
  await page.click('.tab[data-view=mine]');
  await expect(page.locator('#view-mine')).toBeVisible();
  expect(await page.evaluate(() => window._anims.filter(a => /from-|rise/.test(a)))).toEqual([]);
  expect(errors).toEqual([]);
  await ctx.close();
});
