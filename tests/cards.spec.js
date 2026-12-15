// בדיקות לכלים שמיוחדים לכרטיסים: חד צדדי, גדלים, מילוי מהיר, קוד QR, טקסט שמתאים את עצמו וגרסאות קודמות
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

test('כרטיס חד צדדי: אין גב, לא בהדפסה ולא בהורדה', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => showStep('kind'));
  await page.click('.faces-btn[data-faces="1"]');
  await expect(page.locator('.side-switch')).toBeHidden();
  expect(await page.evaluate(() => { curCard().sides.back.fields.title.text = 'גב'; return facesOf(state); })).toBe(1);
  await page.click('.faces-btn[data-faces="2"]');
  await expect(page.locator('.side-switch')).toBeVisible();
  expect(await page.evaluate(() => facesOf(state))).toBe(2);
  expect(errors).toEqual([]);
});

test('גודל אחר במילימטרים', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { showStep('kind'); openCustomSize(); });
  await page.fill('#csW', '120');
  await page.fill('#csH', '80');
  await page.click('#csOk');
  expect(await page.evaluate(() => [state.size, sizeOf(state).w, sizeOf(state).h])).toEqual(['custom', 1200, 800]);
  expect(errors).toEqual([]);
});

test('הזמנה: מילוי מהיר עם תאריך עברי', async ({ page }) => {
  const errors = await open(page);
  expect(await page.evaluate(() => hebrewDate(new Date('2026-12-20T12:00')))).toBe('י׳ בטבת תשפ״ז');
  expect(await page.evaluate(() => gematria(15))).toBe('ט״ו');
  await page.evaluate(() => { document.querySelector('.kind-chip[data-id=invite]').click(); showStep('text'); document.querySelector('#quickFill details').open = true; });
  await page.fill('[data-q=date]', '2026-12-20');
  await page.fill('[data-q=time]', '19:30');
  await page.fill('[data-q=place]', 'רחוב הדקל 5');
  await page.click('#quickApply');
  const [body, sign] = await page.evaluate(() => [side().fields.body.text, side().fields.sign.text]);
  expect(body).toContain('ביום ראשון, י׳ בטבת תשפ״ז');
  expect(body).toContain('בשעה 19:30');
  expect(sign).toBe('רחוב הדקל 5');
  expect(errors).toEqual([]);
});

test('קוד QR מצויר על הכרטיס', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => showStep('text'));
  await page.fill('#qrText', 'https://example.com');
  await page.press('#qrText', 'Enter');
  await page.locator('#qrText').blur();
  await expect(page.locator('#card svg .qr path')).toHaveCount(1);
  await page.click('.qr-pos [data-pos=tl]');
  expect(await page.evaluate(() => side().qr.pos)).toBe('tl');
  expect(errors).toEqual([]);
});

test('טקסט ארוך קטן מעצמו ומתאזן', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const s = side();
    s.fields.body.text = 'מילים רבות מאוד '.repeat(14);
    changed();
    return [rawFieldStyle(state, s, 'body').size, fieldStyle(state, s, 'body').size];
  });
  expect(r[1]).toBeLessThan(r[0]);
  // בלי מילה אחת לבד בשורה האחרונה
  const lines = await page.evaluate(() => wrapText('אחת שתיים שלוש ארבע חמש שש שבע שמונה', { font: 'Heebo', size: 52, w: 700 }));
  if (lines.length > 1) expect(lines[lines.length - 1].split(' ').length).toBeGreaterThan(1);
  expect(errors).toEqual([]);
});

test('גרסאות קודמות: נשמרת גרסה לפני שינוי גורף, ואפשר לחזור אליה', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { touch(); swapSides([0]); });
  expect(await page.evaluate(() => (guestVersions[state.id] || []).some(v => v.reason === 'לפני החלפת פנים וגב'))).toBe(true);
  await page.evaluate(() => { showStep('out'); });
  await page.click('#versionsBtn');
  await page.locator('.version').first().click();
  await page.click('.dlg-ok');
  expect(await page.evaluate(() => curCard().sides.front.fields.title.text)).not.toBe('');
  expect(errors).toEqual([]);
});

test('סדרה מרשימת שמות, עם {שם} בתוך משפט', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { side().fields.title.text = 'לכבוד {שם}'; changed(); showStep('text'); });
  await page.click('#fromList');
  await page.fill('#nlText', 'משפחת כהן\n\nמשפחת לוי\n');
  await page.click('#nlOk');
  expect(await page.evaluate(() => state.cards.map(c => c.sides.front.fields.title.text))).toEqual(['לכבוד משפחת כהן', 'לכבוד משפחת לוי']);
  expect(errors).toEqual([]);
});

test('כרטיס מתקפל כמו ספר: שער, בפנים וגב, והדף הפתוח כפול ברוחבו', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => showStep('kind'));
  await page.click('.fold-btn[data-fold=book]');
  await expect(page.locator('.side-btn[data-side=inside]')).toBeVisible();
  await page.click('.side-btn[data-side=inside]');
  await page.evaluate(() => { side().fields.title.text = 'בפנים'; changed(); });
  const r = await page.evaluate(async () => {
    const D = out();
    const c = await sideCanvas(D, D.cards[0].sides.back, 1, 0, false, 0);
    return [sizeOf(D).mm, sidesOf(D, D.cards[0]), c.width, c.height, sidesOf(state, curCard())];
  });
  expect(r[0]).toEqual([210, 148]);
  expect(r[1]).toEqual(['front', 'back']);
  expect([r[2], r[3]]).toEqual([2100, 1480]);
  expect(r[4]).toContain('inside');
  expect(errors).toEqual([]);
});

test('כרטיס ישיבה: שולחני, דף אחד בגובה כפול', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { showStep('kind'); document.querySelector('.kind-chip[data-id=place]').click(); });
  expect(await page.evaluate(() => [state.fold, sizeOf(out()).mm, facesOf(out())])).toEqual(['tent', [90, 100], 1]);
  expect(errors).toEqual([]);
});

test('עריכה משותפת: מיזוג שומר שינויים של שני הצדדים', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const base = structuredClone(state);
    base.cards.push(structuredClone(base.cards[0]));
    const ours = structuredClone(base), theirs = structuredClone(base);
    ours.cards[0].sides.front.fields.title.text = 'שלי';
    theirs.cards[0].sides.front.fields.body.text = 'של השותף';
    theirs.cards[1].sides.front.layers = ['speckle'];
    theirs.name = 'שם חדש';
    const m = merge3(base, ours, theirs);
    // אותו שדה ששנינו שינינו: השינוי שלנו קובע
    const ours2 = structuredClone(base), theirs2 = structuredClone(base);
    ours2.cards[0].sides.front.fields.title.text = 'א';
    theirs2.cards[0].sides.front.fields.title.text = 'ב';
    const m2 = merge3(base, ours2, theirs2);
    return [m.cards[0].sides.front.fields.title.text, m.cards[0].sides.front.fields.body.text, m.cards[1].sides.front.layers, m.name, m2.cards[0].sides.front.fields.title.text];
  });
  expect(r).toEqual(['שלי', 'של השותף', ['speckle'], 'שם חדש', 'א']);
  expect(errors).toEqual([]);
});
