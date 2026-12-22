// סימן האתר, מה נקי ממנו, וחלון ההסרה (js/plan.js). התשלום עצמו נבדק ב-pay-worker.spec.js
const { test, expect } = require('@playwright/test');

// user: משתמש מחובר מדומה (בלי Firebase). live: כאילו שרת התשלומים מחובר
async function open(page, { live = false, user = false, url = '/index.html' } = {}) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/firebase-config.js*', r => r.fulfill({ contentType: 'text/javascript', body: 'window.FIREBASE_CONFIG = {};' }));
  if (live) await page.route('**/pay-config.js*', r => r.fulfill({ contentType: 'text/javascript',
    body: 'window.PAY_CONFIG = { endpoint: "https://pay.example", prices: { design: 29, year: 89 } };' }));
  await page.goto(url);
  await expect(page.locator('#card svg')).toBeVisible();
  await expect(page.locator('#intro')).toHaveCount(0);
  if (user) await page.evaluate(() => {
    Object.defineProperty(Cloud, 'user', { value: { uid: 'u1', email: 'a@example.com', displayName: 'רות כהן' } });
    Cloud.idToken = async () => 'tok';
    Cloud.saveDesign = async () => {}; Cloud.setMeta = async () => {}; Cloud.syncTemplates = async () => {}; Cloud.saveVersion = async () => {};
    Cloud.watchPlan = fn => { window.setPlan = fn; fn({}); return () => {}; };
    account = 'user';
    return Plan.start();
  });
  return errors;
}

test('הסימן קריא, בתוך האזור הבטוח ולא על הטקסט, בכל הגדלים', async ({ page }) => {
  const errors = await open(page);
  const bad = await page.evaluate(() => {
    const out = [];
    for (const k of KINDS) for (const sz of SIZES) {
      const d = newDesign(k.id); d.size = sz.id;
      applyRecipe(d, d.cards[0].sides.front, recipesFor(k.id)[0]);
      const s = d.cards[0].sides.front, { w: W, h: H } = sizeOf(d), m = markPlace(d, s, W, H), g = safeEdgeOf(d);
      const w = MARK_W * m.k, h = MARK_H * m.k;
      if (w < 219 || m.x < g - 1 || m.y < g - 1 || m.x + w > W - g + 1 || m.y + h > H - g + 1) out.push([k.id, sz.id, 'place']);
      if (m.hit > w * h * 0.1) out.push([k.id, sz.id, 'text', +(m.hit / w / h).toFixed(2)]);
    }
    return out;
  });
  expect(bad).toEqual([]);
  expect(errors).toEqual([]);
});

test('הסימן יוצא בתמונה, ומי ששילם מקבל תמונה נקייה, גם בסט לאירוע', async ({ page }) => {
  const errors = await open(page, { user: true });
  const r = await page.evaluate(async () => {
    const { w: W, h: H } = sizeOf(state), m = markPlace(state, side(), W, H);
    const px = async () => (await sideCanvas(state, side(), 1, 0)).getContext('2d').getImageData(m.x + 14 * m.k, m.y + MARK_H / 2 * m.k, 1, 1).data.slice(0, 3).join();
    const marks = d => cardSvg(d, d.cards[0].sides.front).includes('site-mark');
    side().layers = []; state.palette = 'olive';
    const before = await px();
    const { d: menu } = matchingDesign('menu', state, 'תפריט');
    const other = newDesign('greeting');
    setPlan({ designs: { [state.id]: 1 } });
    const after = await px(), one = [state, menu, other].map(marks);
    setPlan({ pass: Date.now() + 1e6 }); const pass = marks(other);
    setPlan({ pass: Date.now() - 1 }); const expired = marks(other);
    Plan.reset();
    return { changed: before !== after, one, pass, expired, out: marks(state) };
  });
  expect(r).toEqual({ changed: true, one: [false, false, true], pass: false, expired: true, out: true });
  expect(errors).toEqual([]);
});

test('כרטיס מתקפל: הסימן על השער והגב ולא בפנים, ואותו דבר בדף להדפסה', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    state.fold = 'book'; ensureInside(state);
    const c = state.cards[0];
    for (const k of ['front', 'inside', 'back']) c.sides[k].fields.title.text = 'שלום';
    const count = svg => (svg.match(/site-mark/g) || []).length;
    const D = out();
    return [...['front', 'inside', 'back'].map(k => count(cardSvg(state, c.sides[k]))), count(cardSvg(D, D.cards[0].sides.front)), count(cardSvg(D, D.cards[0].sides.back))];
  });
  expect(r).toEqual([1, 0, 1, 2, 0]);
});

test('בלי שרת תשלומים: לחיצה על הסימן מסבירה, בלי מחיר, והקובץ לבית דפוס יורד', async ({ page }) => {
  const errors = await open(page);
  await page.click('#suggest >> text=מתאים לי'); // הפס הזה צף מעל תחתית הכרטיס
  await page.locator('#card .site-mark').click();
  await expect(page.locator('#sheet .plan-note')).toBeVisible();
  await expect(page.locator('#sheet .plan-price')).toHaveCount(0);
  await expect(page.locator('#sheet .site-mark')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.click('.step-tab[data-step=out]');
  await expect(page.locator('#planBox')).toContainText('עוצב בסטודיו לכרטיסים');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#shopPdf')]);
  expect(dl.suggestedFilename()).toContain('print-shop');
  expect(errors).toEqual([]);
});

test('תשלום: בדיקת הפרטים, מעבר לדף התשלום, והסימן יורד כשהאישור מגיע', async ({ page }) => {
  const errors = await open(page, { live: true, user: true });
  let sent;
  await page.route('https://pay.example/checkout', async r => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } });
    sent = r.request().postDataJSON();
    return r.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: { url: 'https://pay.example/page' } });
  });
  await page.route('https://pay.example/page', r => r.fulfill({ contentType: 'text/html', body: 'דף תשלום' }));
  // בית דפוס: שואלים פעם אחת, ואפשר להמשיך עם הסימן
  await page.click('.step-tab[data-step=out]');
  await page.click('#shopPdf');
  await page.click('#dialog .dlg-ok');
  await expect(page.locator('#sheet .plan-price')).toHaveText(['29 ₪', '89 ₪']);
  await page.fill('#payPhone', '123');
  await page.click('#payGo');
  await expect(page.locator('#payError')).toBeVisible();
  await page.fill('#payPhone', '050-1234567');
  const id = await page.evaluate(() => state.id);
  // האישור מגיע בזמן שהאתר פתוח: הכרטיס מתנקה מיד
  await page.evaluate(id => setPlan({ designs: { [id]: 1 } }), id);
  await expect(page.locator('#card .site-mark')).toHaveCount(0);
  await expect(page.locator('#planBox')).toContainText('נקי');
  await page.evaluate(() => setPlan({}));
  await page.click('#payGo');
  await page.waitForURL('https://pay.example/page');
  expect(sent).toEqual({ product: 'design', designId: id, openId: id, fullName: 'רות כהן', phone: '0501234567' });
  expect(errors).toEqual([]);
});

test('אורח מתבקש להיכנס לפני תשלום', async ({ page }) => {
  await open(page, { live: true });
  await page.click('#suggest >> text=מתאים לי'); // הפס הזה צף מעל תחתית הכרטיס
  await page.locator('#card .site-mark').click();
  await expect(page.locator('#payLogin')).toBeVisible();
  await expect(page.locator('#payGo')).toHaveCount(0);
});

test('חזרה מדף התשלום: אם האישור לא הגיע מבקשים בדיקה, והכתובת מתנקה בסוף', async ({ page }) => {
  await open(page, { live: true, user: true, url: '/index.html?paid=abc123.d9&response=success' });
  expect(await page.evaluate(() => [START_LOC.design, START_LOC.step])).toEqual(['d9', 'out']);
  let asked = 0;
  await page.route('https://pay.example/confirm', async r => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ headers });
    asked++;
    expect(r.request().postDataJSON()).toEqual({ order: 'abc123' });
    await page.evaluate(() => setPlan({ pass: Date.now() + 1e9 }));
    return r.fulfill({ headers, json: { status: 'paid' } });
  });
  await page.evaluate(() => Plan.afterLogin());
  await expect(page.locator('#toast')).toHaveText('תודה! הסימן הוסר ✓', { timeout: 12000 });
  expect(asked).toBe(1);
  expect(new URL(page.url()).search).toBe('');
});
