// בדיקות להזמנות לאירועים: טופס האירוע, הורים בשני טורים, תאריך עברי אחרי השקיעה, סט תואם והטבעת זהב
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
async function toInvite(page) {
  await page.evaluate(() => { document.querySelector('.kind-chip[data-id=invite]').click(); showStep('text'); document.querySelector('#quickFill details').open = true; });
}

test('חתונה: נוסח, שתי שעות, הורים בשני טורים ובס"ד', async ({ page }) => {
  const errors = await open(page);
  await toInvite(page);
  await page.click('[data-qc=event][data-v=wedding]');
  await page.fill('[data-q=names]', 'נועה ויונתן');
  await page.fill('[data-q=par1]', 'שרה ויוסף כהן');
  await page.fill('[data-q=par2]', 'רחל ודוד לוי');
  await page.fill('[data-q=date]', '2026-12-22');
  await page.fill('[data-q=time]', '19:00');
  await page.fill('[data-q=time2]', '20:00');
  await page.check('[data-q=night]');
  await page.check('[data-q=bsd]');
  await page.click('#quickApply');
  const r = await page.evaluate(() => {
    const s = side();
    const st = k => fieldStyle(state, s, k);
    const title = st('title');
    const firstY = k => layoutText(s.fields[k].text, st(k)).filter(l => l.text)[0].y;
    return { title: s.fields.title.text, body: s.fields.body.text, p1: s.fields.par1.text, p2: s.fields.par2.text, bsd: s.fields.bsd.text,
      x1: st('par1').x, x2: st('par2').x, cx: title.x, y1: firstY('par1'), y2: firstY('par2'), ty: firstY('title') };
  });
  expect(r.title).toBe('נועה ויונתן');
  expect(r.body).toContain('לשמחת נישואי ילדינו');
  expect(r.body).toContain('קבלת פנים: 19:00');
  expect(r.body).toContain('חופה וקידושין: 20:00');
  // 22.12.2026 בערב = אור לי״ג בטבת
  expect(r.body).toContain('ביום שלישי, אור לי״ג בטבת תשפ״ז');
  expect([r.p1, r.p2, r.bsd]).toEqual(['שרה ויוסף כהן', 'רחל ודוד לוי', 'בס״ד']);
  expect(r.x1).toBeGreaterThan(r.cx);
  expect(r.x2).toBeLessThan(r.cx);
  expect(Math.abs(r.y1 - r.y2)).toBeLessThan(1);
  expect(r.y1).toBeLessThan(r.ty);
  await expect(page.locator('#card svg text', { hasText: 'רחל ודוד לוי' })).toHaveCount(1);
  // בלי הורים מהצד השני: אין טורים, וההורים נכנסים לסוף הטקסט
  await page.fill('[data-q=par2]', '');
  await page.uncheck('[data-q=bsd]');
  await page.click('#quickApply');
  const after = await page.evaluate(() => ({ keys: Object.keys(side().fields), body: side().fields.body.text }));
  expect(after.keys).toEqual(['title', 'body', 'sign']);
  expect(after.body.endsWith('שרה ויוסף כהן')).toBe(true);
  expect(errors).toEqual([]);
});

test('ברית: כותרת קבועה ונוסח', async ({ page }) => {
  const errors = await open(page);
  await toInvite(page);
  await page.click('[data-qc=event][data-v=brit]');
  await page.fill('[data-q=date]', '2026-12-20');
  await page.click('#quickApply');
  const [title, body] = await page.evaluate(() => [side().fields.title.text, side().fields.body.text]);
  expect(title).toBe('ברית מילה');
  expect(body).toContain('בברית המילה של בננו');
  expect(body).toContain('ביום ראשון, י׳ בטבת תשפ״ז');
  expect(errors).toEqual([]);
});

test('תבניות חגיגיות, גופנים ופלטות חדשות', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(async () => {
    const ids = ['double-frame', 'arch-window', 'fine-corners', 'branch'];
    const ok = [];
    for (const id of ids) for (const size of ['a5', 'dl', 'a6l', 'sq', 'place']) {
      const d = newDesign('invite'); d.size = size;
      const s = d.cards[0].sides.front; s.layers = [id];
      const svg = cardSvg(d, s);
      ok.push(svg.includes('<path') || svg.includes('<rect') ? 1 : 0);
      if (!svg.includes('<text')) ok.push(0);
    }
    await document.fonts.load('40px "Bellefair"', 'אבג');
    await document.fonts.load('40px "David Libre"', 'אבג');
    return { ok, fonts: [document.fonts.check('40px "Bellefair"', 'אבג'), document.fonts.check('40px "David Libre"', 'אבג')],
      pals: ['ivory', 'navy', 'sage'].every(id => PALETTES.some(p => p.id === id)) };
  });
  expect(r.ok.every(Boolean)).toBe(true);
  expect(r.fonts).toEqual([true, true]);
  expect(r.pals).toBe(true);
  expect(errors).toEqual([]);
});

test('עיצוב חדש שעובר להזמנה מקבל עיצוב חגיגי', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { startFresh(); document.querySelector('.kind-chip[data-id=invite]').click(); });
  const r = await page.evaluate(() => ({ layers: side().layers, recipes: EVENT_RECIPES.map(x => x.layers.join()) }));
  expect(r.recipes).toContain(r.layers.join());
  expect(errors).toEqual([]);
});

test('סט תואם: ישיבה, שולחנות, תפריט ותודה באותו עיצוב', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { showStep('kind'); document.querySelector('.kind-chip[data-id=invite]').click(); state.palette = 'navy'; state.name = 'החתונה'; changed(); });
  await expect(page.locator('#eventSetBox')).toBeVisible();
  await page.click('#eventSetBtn');
  await page.fill('#setTables', '12');
  await page.click('#setOk');
  const r = await page.evaluate(() => designs.filter(d => d.name.startsWith('החתונה · ')).map(d => ({
    kind: d.kind, cards: d.cards.length, pal: d.palette, same: d.cards[0].sides.front.layers.join() === state.cards[0].sides.front.layers.join(),
    t: d.cards[d.cards.length - 1].sides.front.fields.title.text })));
  expect(r.map(x => x.kind).sort()).toEqual(['menu', 'place', 'table', 'thanks']);
  expect(r.every(x => x.pal === 'navy' && x.same)).toBe(true);
  const table = r.find(x => x.kind === 'table');
  expect(table.cards).toBe(12);
  expect(table.t).toBe('שולחן 12');
  expect(errors).toEqual([]);
});

test('הטבעת זהב: זהב במסך ועמוד שכבת זהב בקובץ לבית דפוס', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => showStep('out'));
  await page.click('#foilBox .dd-btn'); await page.click('#foilBox [data-foil=title]');
  const r = await page.evaluate(() => {
    const s = side();
    return { t: fieldStyle(state, s, 'title').color, b: fieldStyle(state, s, 'body').color, pages: shopPlan().map(p => !!p.foil), sides: sidesOf(out(), curCard()).length };
  });
  expect(r.t).toBe('#B8923E');
  expect(r.b).not.toBe('#B8923E');
  expect(r.pages.filter(Boolean).length).toBeGreaterThan(0);
  expect(r.pages[1]).toBe(true);
  // העמוד של שכבת הזהב: לבן, ורק הכותרת בשחור
  const dark = await page.evaluate(async () => {
    const c = await foilCanvas(state, side(), 0.5, 0);
    const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let black = 0, other = 0;
    for (let i = 0; i < px.length; i += 4) { if (px[i] < 60) black++; else if (px[i] < 240) other++; }
    return { black, white: px.length / 4 - black - other };
  });
  expect(dark.black).toBeGreaterThan(10);
  expect(dark.white).toBeGreaterThan(dark.black);
  await page.click('#foilBox .dd-btn'); await page.click('#foilBox [data-foil=""]');
  expect(await page.evaluate(() => state.foil)).toBeUndefined();
  expect(errors).toEqual([]);
});
