// שיתוף עיצוב בין שני משתמשים, מול אמולטור של Firebase (auth + firestore) עם firestore.rules של האתר.
// הבדיקה רצה רק כשהאמולטור פועל:  npx firebase-tools emulators:start --only auth,firestore --project demo-designer
// בלי אמולטור (למשל ב-GitHub) היא מדולגת.
const { test, expect } = require('@playwright/test');
const http = require('http');

const up = () => new Promise(r => http.get('http://127.0.0.1:8080', res => { res.resume(); r(true); }).on('error', () => r(false)));
const CONFIG = 'window.FIREBASE_CONFIG = { apiKey: "demo-key", authDomain: "demo-designer.firebaseapp.com", projectId: "demo-designer", appId: "1:1:web:1" }; window.FIREBASE_EMULATOR = true;';

async function login(browser, who) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/firebase-config.js*', r => r.fulfill({ contentType: 'text/javascript', body: CONFIG }));
  await page.goto('/index.html');
  // Firebase נטען ברקע אצל מבקר חדש (דף הנחיתה מופיע קודם)
  await page.waitForFunction(() => window.FB && Cloud.ready());
  await page.evaluate(w => FB.signInWithCredential(Cloud.auth, FB.GoogleAuthProvider.credential(JSON.stringify({
    sub: w.uid, email: w.email, email_verified: true, name: w.name }))), who);
  await expect(page.locator('#welcome')).toBeHidden();
  return { page, errors };
}

test('שיתוף: הזמנה, אישור, צפייה בלבד, עריכה משותפת ותגובות', async ({ browser, isMobile }) => {
  test.skip(isMobile || !(await up()), 'צריך אמולטור של Firebase');
  test.setTimeout(90000);
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-designer/databases/(default)/documents', { method: 'DELETE' });
  const n = Date.now();
  const A = await login(browser, { uid: 'ownerA' + n, email: `mom${n}@example.com`, name: 'אמא' });
  const B = await login(browser, { uid: 'kidB' + n, email: `kid${n}@example.com`, name: 'ילד' });

  // אמא שומרת עיצוב ומשתפת אותו עם הילד בצפייה בלבד
  await A.page.evaluate(() => { state.name = 'ברכה לחג'; touch(); return flushSaves(); });
  await A.page.click('.step-tab[data-step=out]');
  await A.page.click('#shareDesign');
  await A.page.fill('#sheet .share-email', `KID${n}@example.com`);
  await A.page.click('#sheet .share-roles .chip[data-role=view]');
  await A.page.click('#sheet .share-send');
  await expect(A.page.locator('#sheet .person')).toHaveCount(1);
  await expect(A.page.locator('#sheet .status-pill')).toHaveText('ממתין לאישור');

  // לפני אישור: אין לילד גישה לעיצוב עצמו
  const ownerUid = await A.page.evaluate(() => Cloud.user.uid);
  const denied = await B.page.evaluate(([o, id]) => Cloud.loadShared(o, id).then(() => 'open', e => e.code), [ownerUid, await A.page.evaluate(() => state.id)]);
  expect(denied).toContain('permission');

  // הילד רואה הזמנה, מאשר, והעיצוב מופיע אצלו
  await B.page.click('.tab[data-view=mine]');
  await expect(B.page.locator('#inviteBox .invite')).toHaveCount(1);
  await expect(B.page.locator('.tab[data-view=mine] .invite-dot')).toBeVisible();
  await B.page.click('#inviteBox .inv-yes');
  await expect(B.page.locator('#sharedList .gitem')).toHaveCount(1);
  await expect(B.page.locator('#sharedList .gname')).toHaveText('ברכה לחג');

  // צפייה בלבד: בלי כלי עריכה, ושינוי לא נשמר (גם הכללים בענן חוסמים)
  await B.page.click('#sharedList .sh-open');
  await expect(B.page.locator('#sharedBar')).toBeVisible();
  await expect(B.page.locator('.step-tab[data-step=design]')).toBeHidden();
  await expect(B.page.locator('#undo')).toBeHidden();
  const blocked = await B.page.evaluate(([o, d]) => Cloud.saveShared(o, d).then(() => 'saved', e => e.code), [ownerUid, await B.page.evaluate(() => state)]);
  expect(blocked).toContain('permission');
  await expect(B.page.locator('#commentsBtn')).toBeVisible();
  await B.page.click('#commentsBtn');
  await expect(B.page.locator('#sheet .comment-form')).toHaveCount(0);
  await B.page.click('#sheet .sheet-x');

  // אמא משנה להרשאת עריכה. הילד משנה כותרת, והשינוי מגיע לאמא לבד
  await A.page.click('#sheet .role-mini .chip[data-role=edit]');
  await expect(A.page.locator('#sheet .role-mini .chip.active')).toHaveText('עריכה');
  await A.page.click('#sheet .sheet-x');
  await expect(B.page.locator('.step-tab[data-step=design]')).toBeVisible();
  await B.page.evaluate(() => { state.cards[0].sides.front.fields.title.text = 'שונה על ידי הילד'; changed(); return flushSaves(); });
  await expect.poll(() => A.page.evaluate(() => state.cards[0].sides.front.fields.title.text), { timeout: 10000 }).toBe('שונה על ידי הילד');

  // שניהם עורכים בבת אחת דברים שונים: אף שינוי לא נמחק
  await A.page.evaluate(() => { state.cards[0].sides.front.fields.body.text = 'אמא שינתה את הברכה'; changed(); });
  await B.page.evaluate(() => { state.cards[0].sides.front.fields.sign.text = 'הילד שינה את החתימה'; changed(); });
  await Promise.all([A.page.evaluate(() => flushSaves()), B.page.evaluate(() => flushSaves())]);
  const both = p => p.evaluate(() => [state.cards[0].sides.front.fields.body.text, state.cards[0].sides.front.fields.sign.text]);
  await expect.poll(() => both(A.page), { timeout: 10000 }).toEqual(['אמא שינתה את הברכה', 'הילד שינה את החתימה']);
  await expect.poll(() => both(B.page), { timeout: 10000 }).toEqual(['אמא שינתה את הברכה', 'הילד שינה את החתימה']);
  const inCloud = await A.page.evaluate(() => Cloud.loadShared(Cloud.user.uid, state.id).then(d => [d.cards[0].sides.front.fields.body.text, d.cards[0].sides.front.fields.sign.text]));
  expect(inCloud).toEqual(['אמא שינתה את הברכה', 'הילד שינה את החתימה']);

  // תגובה מהילד מגיעה לאמא
  await B.page.click('#commentsBtn');
  await B.page.fill('#sheet .comment-text', 'יפה מאוד!');
  await B.page.click('#sheet .comment-form button');
  await expect(B.page.locator('#sheet .comment')).toHaveCount(1);
  await expect(A.page.locator('#commentsBtn .cm-count')).toHaveText('1', { timeout: 10000 });
  await A.page.click('#commentsBtn');
  await expect(A.page.locator('#sheet .cm-text')).toHaveText('יפה מאוד!');

  expect(A.errors).toEqual([]);
  expect(B.errors).toEqual([]);
});
