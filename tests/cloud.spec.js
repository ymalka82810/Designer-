// שמירה בענן מול אמולטור של Firebase: התבניות שלי באוסף משלהן, ומחיקה לצמיתות שלא משאירה כלום.
// רצה רק כשהאמולטור פועל:  npx firebase-tools emulators:start --only auth,firestore --project demo-designer
const { test, expect } = require('@playwright/test');
const http = require('http');

const up = () => new Promise(r => http.get('http://127.0.0.1:8080', res => { res.resume(); r(true); }).on('error', () => r(false)));
const CONFIG = 'window.FIREBASE_CONFIG = { apiKey: "demo-key", authDomain: "demo-designer.firebaseapp.com", projectId: "demo-designer", appId: "1:1:web:1" }; window.FIREBASE_EMULATOR = true;';

async function login(page, who) {
  await page.route('**/firebase-config.js*', r => r.fulfill({ contentType: 'text/javascript', body: CONFIG }));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.FB && Cloud.ready());
  await page.evaluate(w => FB.signInWithCredential(Cloud.auth, FB.GoogleAuthProvider.credential(JSON.stringify({
    sub: w.uid, email: w.email, email_verified: true, name: w.name }))), who);
  await expect(page.locator('#welcome')).toBeHidden();
  await page.waitForFunction(() => account === 'user');
}

test('התבניות שלי נשמרות כל אחת במסמך משלה, ותבניות ישנות ממסמך המשתמש עוברות לשם', async ({ page, isMobile }) => {
  test.skip(isMobile || !(await up()), 'צריך אמולטור של Firebase');
  const n = Date.now();
  const who = { uid: 'tpl' + n, email: `tpl${n}@example.com`, name: 'אמא' };
  await login(page, who);
  // מצב ישן: שתי תבניות במסמך המשתמש
  await page.evaluate(() => Cloud.setMeta({ templates: [{ id: 'old1', name: 'ישנה 1', base: '', items: [] }, { id: 'old2', name: 'ישנה 2', base: '', items: [] }] }));
  // טעינה מחדש של החשבון (כמו בכניסה הבאה לאתר)
  await page.evaluate(() => enterUser(Cloud.user));
  expect(await page.evaluate(() => myTemplates.map(t => t.id))).toEqual(['old1', 'old2']);
  await page.evaluate(() => flushSettings());
  const after = await page.evaluate(async () => ({
    col: (await Cloud.loadTemplates()).map(t => t.id),
    meta: ((await Cloud.getMeta()).templates || []).length,
  }));
  expect(after.col).toEqual(['old1', 'old2']);
  expect(after.meta).toBe(0);
  // מחיקה ושינוי סדר מגיעים לענן
  await page.evaluate(() => { myTemplates = [myTemplates[1]]; saveSettings(); return flushSettings(); });
  await page.evaluate(() => enterUser(Cloud.user));
  expect(await page.evaluate(() => myTemplates.map(t => t.id))).toEqual(['old2']);
});

test('מחיקה לצמיתות מוחקת גם את הגרסאות, התגובות וההזמנות', async ({ page, isMobile }) => {
  test.skip(isMobile || !(await up()), 'צריך אמולטור של Firebase');
  const n = Date.now();
  await login(page, { uid: 'del' + n, email: `del${n}@example.com`, name: 'אמא' });
  const left = await page.evaluate(async n => {
    state.name = 'למחיקה'; touch(); await flushSaves();
    const id = state.id;
    await Cloud.saveVersion(id, JSON.stringify(state), 'בדיקה');
    await Cloud.addComment(Cloud.user.uid, id, { text: 'יפה', card: 0, side: 'front' });
    await Cloud.invite(state, 'למחיקה', `friend${n}@example.com`, 'view');
    await Cloud.deleteDesign(id);
    const versions = (await Cloud.listVersions(id)).length;
    const shares = (await Cloud.myShares()).filter(x => x.designId === id).length;
    let comments = -1;
    await new Promise(r => { const off = Cloud.watchComments(Cloud.user.uid, id, list => { comments = list.length; off(); r(); }, r); });
    return { versions, shares, comments, design: (await Cloud.loadDesigns()).some(d => d.id === id) };
  }, n);
  expect(left).toEqual({ versions: 0, shares: 0, comments: 0, design: false });
});

test('"שומר…" מתחלף ב"נשמר ✓" רק אחרי שהענן קיבל את השינוי', async ({ page, isMobile }) => {
  test.skip(isMobile || !(await up()), 'צריך אמולטור של Firebase');
  const n = Date.now();
  await login(page, { uid: 'note' + n, email: `note${n}@example.com`, name: 'אמא' });
  await page.evaluate(() => { side().fields.title.text = 'שלום'; touch(); });
  await expect(page.locator('#savedNote')).toHaveText('שומר…');
  await expect(page.locator('#savedNote')).toHaveText('נשמר ✓', { timeout: 8000 });
  expect(await page.evaluate(() => dirty.size)).toBe(0);
});

test('אם כללי האבטחה החדשים עוד לא פורסמו, התבניות נשארות במסמך המשתמש ולא הולכות לאיבוד', async ({ page, isMobile }) => {
  test.skip(isMobile || !(await up()), 'צריך אמולטור של Firebase');
  const n = Date.now();
  await login(page, { uid: 'fb' + n, email: `fb${n}@example.com`, name: 'אמא' });
  const r = await page.evaluate(async () => {
    await Cloud.setMeta({ templates: [{ id: 'keep1', name: 'שלי', base: '', items: [] }] });
    const real = Cloud.loadTemplates;
    Cloud.loadTemplates = () => Promise.reject(Object.assign(new Error('denied'), { code: 'permission-denied' }));
    await enterUser(Cloud.user);
    myTemplates.push({ id: 'new1', name: 'חדשה', base: '', items: [] });
    saveSettings(); await flushSettings();
    Cloud.loadTemplates = real;
    return { inCloud: templatesInCloud, meta: ((await Cloud.getMeta()).templates || []).map(t => t.id) };
  });
  expect(r).toEqual({ inCloud: false, meta: ['keep1', 'new1'] });
});

test('מה ששולם: המשתמש קורא את שלו, ואף אחד לא כותב מהדפדפן', async ({ page, isMobile }) => {
  test.skip(isMobile || !(await up()), 'צריך אמולטור של Firebase');
  const n = Date.now();
  await login(page, { uid: 'pay' + n, email: `pay${n}@example.com`, name: 'אמא' });
  const { uid, token } = await page.evaluate(async () => ({ uid: Cloud.user.uid, token: await Cloud.idToken() }));
  const db = 'http://127.0.0.1:8080/v1/projects/demo-designer/databases/(default)/documents/';
  const ask = async (p, method = 'GET') => (await fetch(db + p, { method, headers: { Authorization: 'Bearer ' + token },
    ...(method === 'PATCH' ? { body: JSON.stringify({ fields: { pass: { integerValue: '9000000000000' } } }) } : {}) })).status;
  // 404: מותר לקרוא, ופשוט עוד אין שם כלום. 403: אסור
  expect([await ask('entitlements/' + uid), await ask('entitlements/someone'), await ask('entitlements/' + uid, 'PATCH'), await ask('orders/x', 'PATCH'), await ask('orders/x')])
    .toEqual([404, 403, 403, 403, 403]);
  // שרת התשלומים (עוקף את הכללים) כותב, והסימן יורד מהכרטיס הפתוח בלי ריענון
  await expect(page.locator('#card .site-mark')).toHaveCount(1);
  const res = await fetch(db + 'entitlements/' + uid, {
    method: 'PATCH', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({ fields: { pass: { integerValue: String(Date.now() + 1e9) } } }) });
  expect(res.ok).toBe(true);
  await expect(page.locator('#card .site-mark')).toHaveCount(0);
});
