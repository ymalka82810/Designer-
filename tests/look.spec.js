// בהירות לכל חלק בעיצוב, מעבר בהירות (יכולת מתקדמת) ושורת ערבוב הצבעים
const { test, expect } = require('@playwright/test');

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/firebase-config.js*', r => r.fulfill({ contentType: 'text/javascript', body: 'window.FIREBASE_CONFIG = {};' }));
  await page.goto('/index.html');
  await expect(page.locator('#card svg')).toBeVisible();
  await expect(page.locator('#intro')).toHaveCount(0);
  return errors;
}
// שלושה עיצובים, תבנית של המשתמש ותמונה
const setup = page => page.evaluate(() => {
  images.push({ id: 'pic', name: 'פרח', ar: 1, url: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><rect width="50" height="50" fill="#808080"/></svg>') });
  myTemplates.push({ id: 'mine', name: 'הלב שלי', base: '', rot: 0, edits: {}, items: [{ id: 'a', type: 'shape', kind: 'heart', x: 500, y: 500, w: 300, h: 300, c: 'rust', f: 'none' }] });
  const s = side();
  s.layers = ['ripples', 'frame', 'speckle'];
  s.images = [{ id: 'pic', x: 500, y: 700, w: 300, ar: 1, rot: 0 }];
  putMyTemplate(s, myTemplates[0]);
  delete s.mix; s.seed = 0;
  changed(); showStep('design');
});
const slide = (page, sel, v) => page.locator(sel).evaluate((el, x) => { el.value = x; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); }, v);

test('בהירות נפרדת לכל עיצוב, לתבנית שלי ולתמונה, עם ביטול', async ({ page }) => {
  const errors = await open(page);
  await setup(page);
  await expect(page.locator('#layerBri .bri-part')).toHaveCount(5);
  await expect(page.locator('#layerBri [data-fade]')).toHaveCount(0);
  await slide(page, '#layerBri [data-part=ripples] input', 30);
  await slide(page, '#layerBri [data-part=mine] input', -40);
  await slide(page, '#layerBri [data-part=im0-pic] input', 20);
  expect(await page.evaluate(() => [side().bri, side().images[0].bri])).toEqual([{ ripples: 0.3, mine: -0.4 }, 0.2]);
  await page.evaluate(() => undo());
  await expect(page.locator('#layerBri [data-part=im0-pic] input')).toHaveValue('0');
  await expect(page.locator('#layerBri [data-part=mine] input')).toHaveValue('-40');
  expect(errors).toEqual([]);
});

test('ערבוב צבעים: כל האפשרויות בשורה, לכולם יחד או לעיצוב אחד', async ({ page }) => {
  const errors = await open(page);
  await setup(page);
  const n = await page.evaluate(() => new Set(designParts(side()).flatMap(p => usedMixColors(state, side(), p.keys))).size);
  const fact = k => (k < 2 ? 1 : k * fact(k - 1));
  const opts = page.locator('#mixRow .mix-opt');
  await expect(opts).toHaveCount(fact(n));
  await expect(opts.first()).toHaveClass(/active/);
  await expect(opts.nth(1).locator('svg')).toBeAttached();
  const texts = await page.locator('#card svg text').allTextContents();
  await opts.nth(1).click();
  await expect(opts.nth(1)).toHaveClass(/active/);
  await expect(page.locator('#mixRow .mix-opt.active')).toHaveCount(1);
  const all = await page.evaluate(() => side().mix['*']);
  // עיצוב אחד: רק הוא משתנה
  await page.click('#mixParts [data-part=mine]');
  await page.locator('#mixRow .mix-opt:not(.active)').first().click();
  const mix = await page.evaluate(() => side().mix);
  expect(mix['*']).toBe(all);
  expect(mix.mine).not.toBe(all);
  expect(await page.locator('#card svg text').allTextContents()).toEqual(texts);
  // כל האפשרויות שונות זו מזו
  const uniq = await page.evaluate(() => { const o = mixOptions([0, 1, 3], [0, 1, 3, 4]); return [o.length, new Set(o.map(p => p[0] + p[1] + p[3])).size, o.every(p => new Set(p).size === 5)]; });
  expect(uniq).toEqual([24, 24, true]);
  expect(errors).toEqual([]);
});

test('עיצוב ישן שעורבב עם seed נשאר באותם צבעים', async ({ page }) => {
  await open(page);
  // הסידורים שהקוד הקודם (recolor לפי seed) נתן
  const same = await page.evaluate(() => [1, 77, 123456].every(seed => {
    const from = [P.orange, P.rust, P.peach, P.brown, P.dark], to = from.slice(), rnd = seededRandom(seed);
    for (let i = 4; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [to[i], to[j]] = [to[j], to[i]]; }
    return recolor(from.join(), mixOf({ seed }, 'x')) === to.join();
  }));
  expect(same).toBe(true);
});

test('יכולות מתקדמות: כבויות בהתחלה, ומעבר הבהירות יוצא גם בתמונה להדפסה', async ({ page }) => {
  const errors = await open(page);
  await setup(page);
  await page.click('#accountBtn');
  await page.click('.set-tab[data-s=basic]');
  await page.click('.set-row[data-key=advanced] [data-v=true]');
  await page.click('#accountBtn');
  await expect(page.locator('#layerBri .bri-part')).toHaveCount(6); // וגם "הכל יחד"
  await page.click('#layerBri [data-part=im0-pic] [data-fade]');
  await page.click('#layerBri [data-part=im0-pic] [data-dir=down]');
  await slide(page, '#layerBri [data-part=im0-pic] [data-k=bri]', -60);
  await slide(page, '#layerBri [data-part=im0-pic] [data-k=to]', 60);
  // ריבוע אפור (128): למעלה כהה (128*0.4), באמצע רגיל, למטה בהיר (128+127*0.6)
  const px = speed => page.evaluate(async sp => {
    const s = structuredClone(side());
    s.layers = []; delete s.items; FIELD_KEYS.forEach(k => (s.fields[k].text = ''));
    s.images[0].fade.sp = sp;
    const c = await sideCanvas(state, s, 1, 0, false), x = c.getContext('2d');
    return [553, 625, 700, 775, 847].map(y => x.getImageData(500, y, 1, 1).data[0]);
  }, speed);
  const slow = await px(0), fast = await px(1);
  const near = (a, b) => expect(Math.abs(a - b)).toBeLessThanOrEqual(6);
  [51, 90, 128, 166, 204].forEach((v, i) => near(slow[i], v));
  [51, 51, 128, 204, 204].forEach((v, i) => near(fast[i], v));
  // כיבוי היכולות לא מוחק את מה שכבר בכרטיס, ואפשר עדיין לבטל אותו
  await page.evaluate(() => setSetting('advanced', false));
  await expect(page.locator('#layerBri [data-fade]')).toHaveCount(1);
  await page.click('#layerBri [data-dir=""]');
  expect(await page.evaluate(() => side().images[0].fade)).toBeUndefined();
  // בשכבת ההטבעה לבית הדפוס אין בהירות
  expect(await page.evaluate(() => { side().fade = { ripples: { d: 'out', to: 0.5 } }; side().bri = { '*': 0.2 }; return /fade-veil|#bri/.test(foilMaskSvg(state, side(), 'gold', 0)); })).toBe(false);
  expect(errors).toEqual([]);
});
