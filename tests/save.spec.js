// שמירה בענן: כיווץ של תבניות שחוזרות בהרבה כרטיסים, ואזהרה לפני סגירה כשיש שינוי שעוד לא נשמר
const { test, expect } = require('@playwright/test');

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/firebase-config.js*', r => r.fulfill({ contentType: 'text/javascript', body: 'window.FIREBASE_CONFIG = {};' }));
  await page.goto('/index.html');
  await expect(page.locator('#card svg')).toBeVisible();
  return errors;
}

test('סדרה עם תבנית קווים גדולה נשמרת מכווצת וחוזרת בדיוק כמו שהייתה', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    // תבנית "קווים מתמונה" של בערך 50KB, על 40 כרטיסים
    const pts = Array.from({ length: 6000 }, (_, i) => `${i % 1000} ${(i * 7) % 1000}`).join(' ');
    const items = [{ type: 'trace', parts: [{ c: 'dark', p: pts }], ar: 1.2, x: 500, y: 500, w: 600 }];
    const d = newDesign('greeting');
    d.cards = Array.from({ length: 40 }, () => {
      const c = newCard(KINDS[0]);
      c.sides.front.items = { tplA: structuredClone(items) };
      return c;
    });
    d.cards[3].sides.back.items = { tplB: [{ type: 'shape', kind: 'circle' }] };
    const plain = JSON.stringify(d);
    const packed = Cloud.pack(d);
    const back = Cloud.unpack(packed);
    // כל כרטיס מקבל עותק משלו (שינוי באחד לא משנה את האחרים)
    back.cards[0].sides.front.items.tplA[0].x = 1;
    return { plain: plain.length, packed: packed.length, same: JSON.stringify(Cloud.unpack(packed)) === plain,
      separate: back.cards[1].sides.front.items.tplA[0].x === 500 };
  });
  expect(r.plain).toBeGreaterThan(900000);   // בלי כיווץ: הכללים בענן היו דוחים את השמירה
  expect(r.packed).toBeLessThan(100000);
  expect(r.same).toBe(true);
  expect(r.separate).toBe(true);
  expect(errors).toEqual([]);
});

test('עיצוב בלי תבניות נשמר בדיוק כמו קודם', async ({ page }) => {
  await open(page);
  const same = await page.evaluate(() => Cloud.pack(state) === JSON.stringify(state));
  expect(same).toBe(true);
});

test('משתמש מחובר עם שינוי שעוד לא נשמר מקבל אזהרה לפני סגירת הדף', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const was = account;
    account = 'user';
    const before = unsavedWork();
    dirty.add(state.id);
    const after = unsavedWork();
    dirty.clear();
    account = was;
    return { before, after };
  });
  expect(r.before).toBe(false);
  expect(r.after).toBe(true);
});
