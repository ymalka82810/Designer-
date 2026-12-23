// הזזת תיבות טקסט בכל הפריסות, ושינוי סדר הכרטיסים בסדרה. במחשב עם עכבר, ובטלפון עם מגע אמיתי.
const { test, expect } = require('@playwright/test');

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/firebase-config.js*', r => r.fulfill({ contentType: 'text/javascript', body: 'window.FIREBASE_CONFIG = {};' }));
  await page.goto('/index.html');
  await expect(page.locator('#card svg')).toBeVisible();
  await expect(page.locator('#intro')).toBeHidden();
  await page.evaluate(() => { if (!document.getElementById('landing').hidden) hideLanding(); });
  return errors;
}
async function drag(page, isMobile, from, dx, dy) {
  const at = i => ({ x: from.x + dx * i / 8, y: from.y + dy * i / 8 });
  if (!isMobile) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(at(i).x, at(i).y);
    await page.mouse.up();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  await send('touchStart', [at(0)]);
  for (let i = 1; i <= 8; i++) { await send('touchMove', [at(i)]); await page.waitForTimeout(20); }
  await send('touchEnd', []);
}
// מיקום הכותרת על המסך, והגודל של כל הטקסטים
const look = page => page.evaluate(() => {
  const r = currentSvg().getBoundingClientRect(), { w, h } = sizeOf(state), b = fieldBox(state, side(), 'title');
  const sizes = {};
  for (const k of ['title', 'body', 'sign']) sizes[k] = Math.round(fieldStyle(state, side(), k).size);
  return { x: r.left + (b.x + b.w / 2) / w * r.width, y: r.top + (b.y + b.h / 2) / h * r.height, sizes };
});

for (const view of ['stack', 'row', 'grid']) {
  test(`גרירת טקסט מזיזה אותו בלי לשנות גודל של אף טקסט (${view})`, async ({ page, isMobile }) => {
    const errors = await open(page);
    await page.evaluate(v => {
      const f = side().fields;
      f.title.text = 'מזל טוב לכל המשפחה היקרה שלנו';
      f.body.text = 'מאחלים לכם הרבה אושר ושמחה\nובריאות טובה לאורך ימים ושנים\nבאהבה גדולה מכל הלב\nתמיד ביחד';
      f.sign.text = 'משפחת כהן';
      f.title.scale = f.body.scale = 1.5;
      state.cards.push(structuredClone(curCard()));
      changed();
      setLayout(v);
      setEditMode(true);
    }, view);
    await page.waitForTimeout(900);
    const a = await look(page);
    await drag(page, isMobile, a, 12, -40);
    await expect.poll(() => page.evaluate(() => !!side().fields.title.dy)).toBe(true);
    const b = await look(page);
    expect(Math.abs(b.x - a.x - 12)).toBeLessThan(3);
    expect(Math.abs(b.y - a.y + 40)).toBeLessThan(3);
    expect(b.sizes).toEqual(a.sizes);
    // רק הכרטיס הנוכחי זז
    expect(await page.evaluate(() => !!state.cards[1].sides.front.fields.title.dy)).toBe(false);
    expect(errors).toEqual([]);
  });
}

test('סדר הכרטיסים: גרירה וחצים, שמירה, המשך עריכה של אותו כרטיס וביטול', async ({ page, isMobile }) => {
  const errors = await open(page);
  await expect(page.locator('#orderCards')).toBeHidden();
  await page.evaluate(() => {
    for (let i = 0; i < 2; i++) state.cards.push(structuredClone(curCard()));
    state.cards.forEach((c, i) => (c.sides.front.fields.title.text = 'כרטיס ' + 'אבג'[i]));
    changed();
  });
  const titles = () => page.evaluate(() => state.cards.map(c => c.sides.front.fields.title.text.slice(-1)).join(''));
  await page.click('#moreBtn');
  await page.click('#orderCards');
  await expect(page.locator('.order-tile')).toHaveCount(3);
  await expect(page.locator('.order-go')).toBeDisabled();
  const center = async l => { const b = await l.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const from = await center(page.locator('.order-tile[data-i="0"] .order-grip')), to = await center(page.locator('.order-tile[data-i="1"] .order-grip'));
  await drag(page, isMobile, from, to.x - from.x, to.y - from.y);
  await expect(page.locator('.order-tile').first()).toHaveAttribute('data-i', '1');
  await page.click('.order-tile[data-i="0"] [data-move="1"]');
  expect(await titles()).toBe('אבג');
  await page.click('.order-go');
  expect(await titles()).toBe('בגא');
  expect(await page.evaluate(() => cardIdx)).toBe(2);
  await page.click('#undo');
  expect(await titles()).toBe('אבג');
  expect(errors).toEqual([]);
});
