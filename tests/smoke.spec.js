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
  await page.click('#suggest .sg-again');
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
  await page.click('#suggest .sg-again');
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
  // ערכה חדשה מוצעת גם כצבעי האתר
  await expect(page.locator('#dialog .dlg-title')).toHaveText('לצבוע גם את האתר בערכה הזו?');
  await page.click('#dialog .dlg-ok');
  expect(await page.evaluate(() => settings.theme.startsWith('my'))).toBe(true);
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
  await page.click('#dialog .dlg-cancel'); // בלי הסרת רקע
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

test('כפתור פריסה: מעבר להשוואה, טווח ובחירה של כרטיסים', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => setCardCount(5));
  await page.click('#layoutBtn');
  await expect(page.locator('#layoutMenu')).toBeVisible();
  await page.click('.lm-opt[data-v=grid]');
  await expect(page.locator('#cardGrid')).toBeVisible();
  await expect(page.locator('#stack')).toBeHidden();
  await expect(page.locator('#cardGrid .grid-card')).toHaveCount(5);
  // כל הכרטיסים נכנסים ברוחב, בלי שהדף יתרחב
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // טווח: מכרטיס 1 עד 2, ואז עד 3
  await page.click('.lm-modes [data-mode=range]');
  await expect(page.locator('#cardGrid .grid-card')).toHaveCount(2);
  await page.click('[data-step=to][data-d="1"]');
  await expect(page.locator('#cardGrid .grid-card')).toHaveCount(3);
  // בחירה: כרטיסים 1, 2 ו-5
  await page.click('.lm-modes [data-mode=pick]');
  await page.click('[data-pick="4"]');
  await expect(page.locator('#cardGrid .grid-item')).toHaveCount(3);
  await expect(page.locator('#cardGrid .grid-num')).toHaveText(['1', '2', '5']);
  // פנים וגב יחד
  await page.click('[data-both]');
  await expect(page.locator('#cardGrid .grid-card')).toHaveCount(6);
  // לחיצה על כרטיס בהשוואה פותחת אותו לעריכה
  await page.click('[data-close]');
  await expect(page.locator('#layoutMenu')).toBeHidden();
  await page.click('#cardGrid .grid-card[data-i="4"][data-side="back"]');
  await expect.poll(() => page.evaluate(() => [cardIdx, sideKey].join())).toBe('4,back');
  await expect(page.locator('#cardGrid .grid-card.current')).toHaveCount(1);
  // חזרה לערימה דרך הכפתור, וההגדרה נשמרת גם בדף ההגדרות
  await page.click('#layoutBtn');
  await page.click('.lm-opt[data-v=stack]');
  await expect(page.locator('#stack')).toBeVisible();
  await expect(page.locator('#cardGrid')).toBeHidden();
  expect(await page.evaluate(() => settings.view)).toBe('stack');
  expect(errors).toEqual([]);
});

test('מעבר חלק בין אזורים, שלבים ולשוניות הגדרות', async ({ page }) => {
  const errors = await open(page);
  // רושמים כל תנועה שמתחילה (Web Animations), כדי לוודא שהמעבר לא קופץ בבת אחת
  await page.evaluate(() => {
    window._anims = [];
    const orig = Element.prototype.animate;
    Element.prototype.animate = function (k, o) { window._anims.push((this.id || this.className) + (k.length === 2 && k[0].opacity === 1 ? ':out' : ':in')); return orig.call(this, k, o); };
  });
  for (const sel of ['.tab[data-view=mine]', '.tab[data-view=edit]', '.step-tab[data-step=text]', '#accountBtn', '.set-tab[data-s=colors]']) {
    await page.click(sel);
    await page.waitForTimeout(450);
  }
  const anims = await page.evaluate(() => window._anims);
  for (const a of ['view-mine:in', 'view-edit:out', 'view-edit:in', 'view-mine:out', 'view-settings:in', 'setBody:in'])
    expect(anims).toContain(a);
  expect(anims.some(a => /^step/.test(a))).toBe(true);
  // בסוף המעבר רק אזור אחד גלוי, בלי סגנונות שנשארו תלויים
  await page.waitForTimeout(600);
  await expect(page.locator('.view:not([hidden])')).toHaveCount(1);
  // ושום דבר לא בולט הצידה ומרחיב את הדף בזמן המעבר
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.evaluate(() => document.querySelector('.view:not([hidden])').getAnimations().length)).toBe(0);
  expect(errors).toEqual([]);
});

test('כשהמכשיר מבקש פחות תנועה, אין אנימציית מעבר', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors = await open(page);
  await page.evaluate(() => { window._n = 0; const o = Element.prototype.animate; Element.prototype.animate = function (...a) { window._n++; return o.apply(this, a); }; });
  await page.click('.tab[data-view=mine]');
  await expect(page.locator('#view-mine')).toBeVisible();
  await expect(page.locator('#view-edit')).toBeHidden();
  expect(await page.evaluate(() => window._n)).toBe(0);
  expect(errors).toEqual([]);
  await ctx.close();
});

test('מעבר מהיר הלוך וחזור לא משאיר מסך שקוף', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { showView('mine'); showView('edit'); showView('trash'); showView('edit'); });
  await page.waitForTimeout(700);
  await expect(page.locator('#view-edit')).toBeVisible();
  await expect(page.locator('.view:not([hidden])')).toHaveCount(1);
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('view-edit')).opacity)).toBe('1');
  expect(errors).toEqual([]);
});

test('מצב צפייה: גרירה על הכרטיס לא מזיזה טקסט. מצב עריכה: כן', async ({ page }) => {
  const errors = await open(page);
  // המיקום נמדד מחדש לפני כל גרירה: כניסה למצב עריכה יכולה לשנות את גודל הכרטיס במסך
  const drag = async () => {
    await page.waitForTimeout(400);
    const box = await page.locator('#card svg text').first().boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 10, box.y + box.height / 2 + 40, { steps: 6 });
    await page.mouse.up();
  };
  const moved = () => page.evaluate(() => Object.values(side().fields).some(f => f.dy));
  await drag();
  expect(await moved()).toBe(false);
  await page.click('#modeBtn');
  await expect(page.locator('#modeBtn')).toHaveClass(/active/);
  await drag();
  expect(await moved()).toBe(true);
  await page.click('#modeBtn');
  await expect(page.locator('#modeBtn')).not.toHaveClass(/active/);
  expect(errors).toEqual([]);
});

test('הסרת עיצוב בודד בלי שאלה, הסרת הכל עם שאלה', async ({ page }) => {
  const errors = await open(page);
  await page.click('#suggest .sg-again');
  await page.click('.step-tab[data-step=design]');
  const n = await page.evaluate(() => side().layers.length);
  const id = await page.evaluate(() => side().layers[0]);
  await page.click(`#layerRow [data-id="${id}"]`);
  await expect(page.locator('#dialog')).toBeHidden();
  expect(await page.evaluate(() => side().layers.length)).toBe(n - 1);
  expect(errors).toEqual([]);
});

test('בטלפון צר (360px) שום דבר לא בורח מהמסך, גם במצב עריכה', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = await open(page);
  const overflow = () => page.evaluate(() => {
    const bad = [];
    for (const el of document.querySelectorAll('.stage-bar > *, .top *, .tabs *')) {
      const r = el.getBoundingClientRect();
      if (r.width && (r.left < -1 || r.right > innerWidth + 1)) bad.push((el.id || el.className) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
    }
    return bad;
  });
  expect(await overflow()).toEqual([]);
  await page.click('#modeBtn');
  await expect(page.locator('#modeBtn')).toHaveClass(/active/);
  expect(await overflow()).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
  await ctx.close();
});

test('שורה נגללת נמתחת בקצה וחוזרת בקפיץ', async ({ page }) => {
  const errors = await open(page);
  await page.click('.step-tab[data-step=design]');
  const r = await page.evaluate(async () => {
    const el = document.querySelector('#layerRow');
    el.scrollLeft = 0; // ההתחלה (בימין)
    const rect = el.getBoundingClientRect();
    const y = rect.top + rect.height / 2, x = rect.left + rect.width / 2;
    const t = cx => new Touch({ identifier: 1, target: el, clientX: cx, clientY: y });
    const fire = (type, cx) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [t(cx)], changedTouches: [t(cx)] }));
    fire('touchstart', x);
    for (let i = 1; i <= 6; i++) fire('touchmove', x - i * 25); // משיכה שמאלה בהתחלה = מעבר לקצה
    const during = parseFloat(el.style.getPropertyValue('--ob'));
    fire('touchend', x - 150);
    const after = parseFloat(el.style.getPropertyValue('--ob'));
    return { during, after, spring: el.classList.contains('hs-spring') };
  });
  expect(r.during).toBeLessThan(-30);
  expect(r.after).toBe(0);
  expect(r.spring).toBe(true);
  expect(errors).toEqual([]);
});

test('סדרה: קביעת מספר כרטיסים והחלת עיצוב על כולם', async ({ page }) => {
  const errors = await open(page);
  await page.fill('#cardCount', '5');
  await page.press('#cardCount', 'Enter');
  await expect.poll(() => page.evaluate(() => state.cards.length)).toBe(5);
  await expect(page.locator('#seriesPos')).toHaveText('כרטיס 1 מתוך 5');
  // הפחתה שואלת לפני
  await page.fill('#cardCount', '3');
  await page.press('#cardCount', 'Enter');
  await expect(page.locator('#dialog')).toBeVisible();
  await page.click('#dialog .dlg-ok');
  await expect.poll(() => page.evaluate(() => state.cards.length)).toBe(3);
  // עיצוב שונה בכרטיס הראשון, ואז החלה על כל הסדרה
  await page.click('.step-tab[data-step=design]');
  await page.evaluate(() => { state.cards[1].sides.front.fields.title.text = 'שונה'; side().layers = ['frame', 'speckle']; changed(); });
  await expect(page.locator('#applySeries')).toBeVisible();
  await page.click('#applySeries');
  await page.click('#dialog .dlg-ok');
  const r = await page.evaluate(() => state.cards.map(c => c.sides.front.layers.join('+') + '|' + c.sides.front.fields.title.text));
  expect(r[1]).toBe('frame+speckle|שונה');
  expect(r[2].startsWith('frame+speckle|')).toBe(true);
  expect(errors).toEqual([]);
});

test('בשורה רק עיצובים בסיסיים, והשאר בחלון צף שנשאר פתוח', async ({ page }) => {
  const errors = await open(page);
  await page.click('.step-tab[data-step=design]');
  const inRow = await page.locator('#layerRow .tpl:not(.tpl-more)').count();
  expect(inRow).toBeLessThan(10);
  await page.click('#moreLayers');
  await expect(page.locator('#layerPanel')).toBeVisible();
  const all = await page.locator('#layerPanel .tpl').count();
  expect(all).toBeGreaterThan(inRow);
  // בחירה של שני עיצובים בלי לסגור, והכרטיס נשאר גלוי
  // עיצוב חדש נפתח כבר עם עיצוב מוכן (אקראי), אז בוחרים רק עיצובים שעוד לא על הכרטיס (לחיצה על עיצוב קיים מסירה אותו)
  const ids = await page.locator('#layerPanel .tpl').evaluateAll(b => b.map(x => x.dataset.id).filter(id => id && !['ripples','sunrise','frame','arches','speckle','cornerlines'].includes(id) && !side().layers.includes(id)).slice(0, 2));
  for (const id of ids) await page.click(`#layerPanel .tpl[data-id="${id}"]`);
  await expect(page.locator('#layerPanel')).toBeVisible();
  await expect(page.locator('#card svg')).toBeVisible();
  expect(await page.evaluate(ids => ids.every(id => side().layers.includes(id)), ids)).toBe(true);
  // עיצוב שנבחר מהחלון מופיע גם בשורה
  await expect(page.locator(`#layerRow .tpl[data-id="${ids[0]}"]`)).toHaveCount(1);
  await page.click('#layerPanelClose');
  await expect(page.locator('#layerPanel')).toBeHidden();
  expect(errors).toEqual([]);
});

test('התבניות שלי: עורך במסך מלא, מתבנית מוכנה בלי לשנות אותה, צביעה, הזזה, עריכה ושימוש בכרטיס', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { side().layers = []; changed(); });
  const before = await page.evaluate(() => LAYERS.find(l => l.id === 'floating').shapes(1050, 1480));
  await page.click('#accountBtn');
  await page.click('.set-tab[data-s=templates]');
  await page.click('#tplNew');
  await page.click('.tpl-pick[data-base=floating]');
  await expect(page.locator('#studio')).toBeVisible();
  await expect(page.locator('#tplCard svg')).toBeVisible();
  await expect(page.locator('#card [data-s]')).toHaveCount(0);
  const target = await page.evaluate(() => {
    const els = [...document.querySelectorAll('#tplCard [data-s]')];
    const ok = els.map(el => ({ el, r: el.getBoundingClientRect() })).filter(({ el, r }) =>
      r.width > 10 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el)
      .sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height)[0];
    return ok && { s: ok.el.dataset.s, x: ok.r.left + ok.r.width / 2, y: ok.r.top + ok.r.height / 2 };
  });
  expect(target).toBeTruthy();
  const i = Number(target.s.split(':')[1]);
  await page.mouse.click(target.x, target.y);
  await expect(page.locator(`#tplCard [data-s="${target.s}"][data-sel]`)).toHaveCount(1);
  await page.click('.tpl-editor .st-swatch[data-c=none]');
  await page.click('.tpl-editor .st-swatch[data-c=dark]');
  expect(await page.evaluate(i => tplDraft.edits[i].c, i)).toBe('dark');
  const p = await page.evaluate(s => { const r = document.querySelector(`#tplCard [data-s="${s}"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, target.s);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 20, p.y + 12, { steps: 5 });
  await page.mouse.up();
  const e = await page.evaluate(i => tplDraft.edits[i], i);
  expect(Math.abs(e.dx || 0) + Math.abs(e.dy || 0)).toBeGreaterThan(5);
  await page.fill('#tplName', 'הבועות שלי');
  await page.click('#tplSave');
  await expect(page.locator('#studio')).toBeHidden();
  await expect(page.locator('.my-tpl-item')).toHaveCount(1);
  expect(await page.evaluate(() => LAYERS.find(l => l.id === 'floating').shapes(1050, 1480))).toBe(before);
  await page.click('#accountBtn');
  await page.click('.step-tab[data-step=design]');
  await page.click('#layerRow .tpl-mine');
  expect(await page.evaluate(i => side().edits.floating[i].c, i)).toBe('dark');
  // עריכה של התבנית שלי מעדכנת גם את הכרטיס שמשתמש בה
  await page.click('#accountBtn');
  await page.click('.set-tab[data-s=templates]');
  await page.click('.my-tpl-item [data-edit]');
  await page.evaluate(i => { studio.sel = { type: 'base', i }; studioRender(); }, i);
  await page.click('.tpl-editor .st-swatch[data-c=rust]');
  await page.click('#tplSave');
  expect(await page.evaluate(() => myTemplates.length)).toBe(1);
  expect(await page.evaluate(i => side().edits.floating[i].c, i)).toBe('rust');
  expect(errors).toEqual([]);
});

test('עורך התבניות: צורות, הזזה עם הצמדה, שינוי גודל, ביטול, ציור מתמונה לקווים וגזירת אובייקט', async ({ page }) => {
  const errors = await open(page);
  await page.click('#accountBtn');
  await page.click('.set-tab[data-s=templates]');
  await page.click('#tplNew');
  // העורך נפתח מיד, על "תבנית בסיס", עם דף ריק
  await expect(page.locator('#studio .sd-tab.active')).toHaveAttribute('data-tab', 'base');
  await expect(page.locator('#studio .tpl-pick.active')).toHaveAttribute('data-base', '');
  await page.click('[data-tab=shapes]');
  await page.click('[data-shape=circle]');
  await expect(page.locator('.sd-box')).toBeVisible();
  const it0 = await page.evaluate(() => ({ ...sdItem() }));
  // גרירה קרובה לאמצע נצמדת בדיוק לאמצע
  const box = await page.locator('.sd-box').boundingBox();
  const st = await page.locator('#tplCard').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(st.x + st.width / 2 + 2, st.y + st.height * 0.3, { steps: 6 });
  await page.mouse.up();
  const moved = await page.evaluate(() => ({ ...sdItem() }));
  expect(moved.x).toBeCloseTo(0.5, 5);
  expect(moved.y).toBeLessThan(it0.y);
  // שינוי גודל מהפינה
  const se = await page.locator('.sd-h.se').boundingBox();
  await page.mouse.move(se.x + se.width / 2, se.y + se.height / 2);
  await page.mouse.down();
  await page.mouse.move(se.x + 40, se.y + 40, { steps: 4 });
  await page.mouse.up();
  const big = await page.evaluate(() => sdItem().w);
  expect(Math.abs(big - moved.w)).toBeGreaterThan(0.02);
  await page.click('.st-swatch[data-c=orange]');
  expect(await page.evaluate(() => sdItem().c)).toBe('orange');
  await page.click('#studio [data-a=undo]');
  expect(await page.evaluate(() => sdItem().c)).toBe('brown');
  // ציור לקווים, מתמונה שמצוירת כאן
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 300; c.height = 240;
    const x = c.getContext('2d'); x.fillStyle = '#eee'; x.fillRect(0, 0, 300, 240);
    x.strokeStyle = '#223'; x.lineWidth = 4; x.beginPath(); x.arc(110, 120, 60, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.moveTo(190, 60); x.bezierCurveTo(240, 100, 200, 160, 270, 200); x.stroke();
    return c.toDataURL('image/png');
  });
  await page.click('[data-a=deselect]');
  await page.click('[data-tab=image]');
  await page.evaluate(src => startPic({ src, name: 'ציור' }), png);
  await expect(page.locator('[data-a=addPic]')).toBeEnabled({ timeout: 15000 });
  const parts = await page.evaluate(() => studio.pic.item.parts);
  expect(parts.some(p => p.o)).toBe(true); // העיגול זוהה כעיגול מדויק
  expect(parts.some(p => p.p)).toBe(true);
  await page.click('[data-a=addPic]');
  // גזירת אובייקט
  await page.click('[data-a=deselect]');
  await page.click('[data-tab=image]');
  const obj = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 300; c.height = 240;
    const x = c.getContext('2d'); x.fillStyle = '#dde'; x.fillRect(0, 0, 300, 240);
    x.fillStyle = '#d9822b'; x.beginPath(); x.arc(150, 120, 70, 0, Math.PI * 2); x.fill();
    return c.toDataURL('image/png');
  });
  await page.evaluate(src => startPic({ src, name: 'עיגול' }), obj);
  await expect(page.locator('[data-a=addPic]')).toBeEnabled({ timeout: 15000 });
  await page.evaluate(() => { SmartBg.remove = async () => null; }); // בלי המודל האמיתי בבדיקה
  await page.click('[data-group=cut]');
  await page.click('[data-mode=cut]');
  await expect(page.locator('[data-a=addPic]')).toBeEnabled({ timeout: 15000 });
  const cw = await page.evaluate(() => [studio.pic.canvas.width, studio.pic.canvas.height]);
  expect(cw[0]).toBeLessThan(200);
  await page.click('[data-a=addPic]');
  await expect.poll(() => page.evaluate(() => studio.d.items.map(i => i.type))).toEqual(['shape', 'trace', 'cut']);
  await page.fill('#tplName', 'משלי');
  await page.click('#tplSave');
  await page.click('#accountBtn');
  await page.click('.step-tab[data-step=design]');
  await page.click('#layerRow .tpl-mine');
  await expect(page.locator('#card svg image')).toHaveCount(1);
  expect(await page.evaluate(() => Object.values(side().items)[0].length)).toBe(3);
  await page.click('#layerRow .tpl-mine');
  expect(await page.evaluate(() => side().items)).toBeUndefined();
  expect(errors).toEqual([]);
});

test('התבניות שהכי בשימוש יוצאות לשורה', async ({ page }) => {
  const errors = await open(page);
  const ids = await page.evaluate(() => {
    const mk = (layers, age) => { const d = structuredClone(state); d.id = 'x' + Math.random(); d.updated = Date.now() - age; d.cards[0].sides.front.layers = layers; return d; };
    designs.push(mk(['hatch', 'marks'], 0), mk(['hatch'], 0), mk(['rose'], 0));
    return popularLayers();
  });
  expect(ids[0]).toBe('hatch');
  expect(ids.slice(1, 3).sort()).toEqual(['marks', 'rose']);
  expect(ids.length).toBe(6);
  await page.evaluate(() => buildEditor());
  await expect(page.locator('#layerRow .tpl[data-id=hatch]')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('עיצוב חדש נפתח עם עיצוב, אורח רואה "לא נשמר" ותזכורת, וברכה מוכנה נכתבת בכרטיס', async ({ page }) => {
  const errors = await open(page);
  expect(await page.evaluate(() => side().layers.length)).toBeGreaterThan(0);
  await expect(page.locator('#suggest .sg-again')).toBeVisible();
  await expect(page.locator('#adTop')).toBeHidden();
  await page.click('.step-tab[data-step=text]');
  await page.click('#readyTexts .dd-btn');
  await page.click('#readyTexts .ready-opt >> nth=0');
  expect(await page.evaluate(() => side().fields.title.text)).toBe('שנה טובה');
  await expect(page.locator('#savedNote')).toHaveText('אורח: לא נשמר');
  await page.click('#undo');
  expect(await page.evaluate(() => side().fields.title.text)).not.toBe('שנה טובה');
  await expect(page.locator('#undo')).toHaveAttribute('data-label', 'ביטול');
  expect(errors).toEqual([]);
});

test('שמות קבועים לטקסטים, והוספה והסרה של כותרת ואזור טקסט', async ({ page }) => {
  const errors = await open(page);
  await page.click('.step-tab[data-step=text]');
  await expect(page.locator('#fields .field label.title').nth(0)).toContainText('כותרת');
  await expect(page.locator('#fields .field label.title').nth(1)).toContainText('טקסט');
  await expect(page.locator('#fields .field label.title').nth(2)).toContainText('שורה תחתונה');
  await page.click('#addFields [data-t=title]');
  await page.click('#addFields [data-t=body]');
  await expect(page.locator('#fields .field')).toHaveCount(5);
  await expect(page.locator('#fields .field label.title').nth(3)).toContainText('כותרת 2');
  await expect(page.locator('#fields .field label.title').nth(4)).toContainText('טקסט 2');
  await expect(page.locator('#card svg text', { hasText: 'כותרת נוספת' }).first()).toBeVisible();
  await page.locator('#fields .field').nth(4).locator('textarea').fill('שורה משלי');
  await expect(page.locator('#card svg text', { hasText: 'שורה משלי' }).first()).toBeVisible();
  await page.locator('#fields .field').nth(3).locator('.field-del').click();
  await expect(page.locator('#fields .field')).toHaveCount(4);
  await expect(page.locator('#fields .field label.title').nth(3)).toContainText('טקסט 2');
  expect(errors).toEqual([]);
});

test('שדות הטקסט מוצגים בגובה מלא אחרי טעינת הדף ופתיחת שלב הטקסט', async ({ page }) => {
  const errors = await open(page);
  await page.click('.step-tab[data-step=text]');
  for (let i = 0; i < 3; i++) {
    const h = await page.locator('#fields textarea').nth(i).evaluate(el => el.getBoundingClientRect().height);
    expect(h).toBeGreaterThan(30);
  }
  expect(errors).toEqual([]);
});

test('הדפסה: בוחרים מה להדפיס וכמה עותקים, והסיכום והדפים מתעדכנים', async ({ page }) => {
  const errors = await open(page);
  await page.click('.step-tab[data-step=out]');
  // כרטיס יחיד: אין בחירת היקף, והדף מתמלא
  await expect(page.locator('#printScopeBox')).toBeHidden();
  await page.evaluate(() => { state.printMode = 'single'; state.printCopies = 0; buildPrintLayout(); });
  await page.click('.copies-btn[data-d="1"]');
  await page.click('.copies-btn[data-d="1"]');
  await expect(page.locator('#copiesInput')).toHaveValue('3');
  expect(await page.evaluate(() => printPlan().length)).toBe(3);
  // סדרה של 3 כרטיסים
  await page.evaluate(() => { setCardCount(3); state.printMode = 'single'; state.printCopies = 2; state.printScope = 'all'; buildPrintLayout(); });
  await expect(page.locator('#printScopeBox')).toBeVisible();
  expect(await page.evaluate(() => printPlan().length)).toBe(6);
  await expect(page.locator('#printSummary')).toContainText('יודפסו 6 כרטיסים על 6 דפים');
  await page.click('#printScope .dd-btn'); await page.click('.scope-opt[data-v=card]');
  expect(await page.evaluate(() => printPlan().length)).toBe(2);
  // שליחה לא מושפעת
  expect(await page.evaluate(() => printPlan('single', true).length)).toBe(3);
  expect(errors).toEqual([]);
});

test('במחשב: הכרטיס והכלים נראים יחד בלי לגלול את הדף', async ({ page, isMobile }) => {
  test.skip(isMobile, 'רק במחשב');
  const errors = await open(page);
  await page.click('.step-tab[data-step=text]');
  const m = await page.evaluate(() => {
    const r = s => document.querySelector(s).getBoundingClientRect();
    return { doc: document.documentElement.scrollHeight, h: innerHeight, card: r('#stack').bottom, series: r('.series-bar').bottom, panel: r('.panel').bottom, scrolls: (st => st.scrollHeight > st.clientHeight)(document.querySelector('.step[data-step=text]')) };
  });
  expect(m.doc).toBeLessThanOrEqual(m.h + 1);
  expect(m.card).toBeLessThanOrEqual(m.h);
  expect(m.series).toBeLessThanOrEqual(m.h);
  expect(m.panel).toBeLessThanOrEqual(m.h);
  expect(m.scrolls).toBe(true);
  expect(errors).toEqual([]);
});

test('במחשב: פס הגרירה משנה את רוחב לוח הכלים, ולחיצה כפולה מחזירה', async ({ page, isMobile }) => {
  test.skip(isMobile, 'רק במחשב');
  const errors = await open(page);
  await expect(page.locator('#intro')).toHaveCount(0, { timeout: 8000 });
  const w0 = await page.locator('.panel').evaluate(e => e.getBoundingClientRect().width);
  const b = await page.locator('#splitter').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x - 100, b.y + b.height / 2, { steps: 4 });
  await page.mouse.up();
  const w1 = await page.locator('.panel').evaluate(e => e.getBoundingClientRect().width);
  expect(w1).toBeGreaterThan(w0 + 60);
  await page.locator('#splitter').dblclick();
  await expect.poll(() => page.locator('.panel').evaluate(e => Math.round(e.getBoundingClientRect().width))).toBe(Math.round(w0));
  await expect(page.locator('#installBtn')).toBeHidden();
  expect(errors).toEqual([]);
});

test('שמירה: "נשמר" פורח מהכפתור', async ({ page }) => {
  const errors = await open(page);
  await page.click('#saveBtn2');
  await expect(page.locator('.save-bloom')).toBeVisible();
  await expect(page.locator('#toast')).toBeHidden();
  await expect(page.locator('#savedNote')).not.toHaveClass(/\bon\b/);
  expect(errors).toEqual([]);
});

test('החלפת פנים וגב: בכרטיס יחיד מיד, ובסדרה רק בכרטיסים שנבחרו', async ({ page }) => {
  const errors = await open(page);
  await page.click('.step-tab[data-step=design]');
  const front0 = await page.evaluate(() => JSON.stringify(state.cards[0].sides.front));
  await page.click('#swapSides');
  expect(await page.evaluate(() => JSON.stringify(state.cards[0].sides.back))).toBe(front0);
  await page.click('#undo');
  expect(await page.evaluate(() => JSON.stringify(state.cards[0].sides.front))).toBe(front0);
  // סדרה של 3: מחליפים רק בכרטיסים 1 ו-3
  await page.evaluate(() => setCardCount(3));
  await page.evaluate(() => { state.cards[1].sides.back.layers = ['speckle']; render(); });
  const before = await page.evaluate(() => state.cards.map(c => JSON.stringify(c.sides)));
  await page.click('#swapSides');
  await expect(page.locator('#sheet .swap-tile')).toHaveCount(3);
  await page.click('#sheet .swap-tile[data-i="2"]');
  await expect(page.locator('#sheet .swap-go')).toHaveText('החלפה ב-2 כרטיסים');
  await page.click('#sheet .swap-go');
  await expect(page.locator('#sheet')).toBeHidden();
  // משווים את העיצוב והטקסט של כל צד
  const key = s => JSON.stringify([s.layers, s.fields.title.text, s.fields.body.text]);
  const after = await page.evaluate(() => state.cards.map(c => c.sides));
  const b = before.map(x => JSON.parse(x));
  expect(key(after[0].front)).toBe(key(b[0].back));
  expect(key(after[0].back)).toBe(key(b[0].front));
  expect(key(after[1].front)).toBe(key(b[1].front));
  expect(key(after[1].back)).toBe(key(b[1].back));
  expect(key(after[2].front)).toBe(key(b[2].back));
  expect(errors).toEqual([]);
});

test.describe(() => {
// אחרי ריענון ה-service worker מביא את הקבצים, ואז החלפת firebase-config בבדיקה לא עובדת
test.use({ serviceWorkers: 'block' });
test('ריענון חוזר לאותו מקום (אזור ושלב), והאנימציה בכניסה נעלמת', async ({ page }) => {
  const errors = await open(page);
  page.on('dialog', d => d.accept());   // אורח: הדפדפן שואל לפני ריענון
  await expect(page.locator('#intro')).toHaveCount(0, { timeout: 6000 });
  await page.click('.step-tab[data-step=text]');
  await expect.poll(() => page.evaluate(() => location.hash)).toContain('s=text');
  await page.reload();
  await expect(page.locator('.step-tab[data-step=text]')).toHaveClass(/active/);
  await page.click('#accountBtn');
  await page.click('.set-tab[data-s=colors]');
  await expect.poll(() => page.evaluate(() => location.hash)).toContain('set=colors');
  await page.reload();
  await expect(page.locator('#view-settings')).toBeVisible();
  await expect(page.locator('.set-tab[data-s=colors]')).toHaveClass(/active/);
  expect(errors).toEqual([]);
});
});

test('בטלפון: לשוניות השלבים קבועות בתחתית המסך, ויש דרך ברורה להתקין', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'רק בטלפון');
  const errors = await open(page);
  const vh = page.viewportSize().height;
  const tabs = page.locator('#stepTabs');
  const box = await tabs.boundingBox();
  expect(box.y + box.height).toBeGreaterThan(vh - 30);
  await page.evaluate(() => scrollTo(0, 2000));
  const box2 = await tabs.boundingBox();
  expect(Math.abs(box2.y - box.y)).toBeLessThan(2);
  await page.click('.step-tab[data-step=text]');
  await expect(page.locator('.step[data-step=text]')).toBeVisible();
  // בלי חלון התקנה של הדפדפן: נפתח הסבר עם שלבים
  await page.evaluate(() => scrollTo(0, 0));
  await page.click('#installBtn');
  await expect(page.locator('#sheet .install-steps li')).toHaveCount(3);
  await page.click('#ihOk');
  await expect(page.locator('#sheet')).toBeHidden();
  expect(errors).toEqual([]);
});

test('"יצירת תבנית משלכם" מ"עוד עיצובים" פותח את העורך מעל הכרטיס, וסגירה חוזרת לכרטיס', async ({ page }) => {
  const errors = await open(page);
  await page.click('.step-tab[data-step=design]');
  await page.click('#moreLayers');
  await page.click('#layerPanel .lp-make');
  await expect(page.locator('#studio')).toBeVisible();
  await page.click('#studio [data-a=close]');
  await expect(page.locator('#studio')).toBeHidden();
  expect(await page.evaluate(() => currentView)).toBe('edit');
  // גופנים: לשונית משלה בהגדרות
  await page.click('#accountBtn');
  await expect(page.locator('.set-tab[data-s=text]')).toHaveText('גופנים');
  expect(errors).toEqual([]);
});

test('התבניות שלי: רווח מהכפתור, תבנית ריקה לא נשמרת, ותבנית שהתמונה שלה נמחקה מקבלת הסבר', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => {
    state.size = 'dl'; changed();
    saveMyTemplate({ id: 'myA', name: 'לב', base: '', items: [{ id: 'a', type: 'shape', kind: 'heart', c: 'accent', x: .5, y: .5, w: .5, h: .5 }] });
    saveMyTemplate({ id: 'myB', name: 'גזורה', base: '', items: [{ id: 'b', type: 'cut', img: 'אין-כזו', ar: 1, x: .5, y: .5, w: .5, h: .5 }] });
  });
  await page.click('#accountBtn');
  await page.click('.set-tab[data-s=templates]');
  const btn = await page.locator('#tplNew').boundingBox();
  const grid = await page.locator('.my-tpl-grid').boundingBox();
  expect(grid.y).toBeGreaterThanOrEqual(btn.y + btn.height + 8);
  await expect(page.locator('.my-tpl-item').nth(0).locator('.tpl-blank')).toHaveCount(0);
  await expect(page.locator('.my-tpl-item').nth(1).locator('.tpl-blank')).toContainText('נמחקה');
  // תבנית חדשה בלי כלום: השמירה לא יוצרת תבנית ריקה
  await page.click('#tplNew');
  await expect(page.locator('#studio')).toBeVisible();
  await page.click('#tplSave');
  await expect(page.locator('#studio')).toBeVisible();
  expect(await page.evaluate(() => myTemplates.length)).toBe(2);
  expect(errors).toEqual([]);
});

test('כרטיס חדש מתחיל ריק, ושכפול מעתיק את הכרטיס הנוכחי', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { side().fields.title.text = 'מקור'; changed(); });
  await page.click('#addCard');
  await expect.poll(() => page.evaluate(() => state.cards.length)).toBe(2);
  expect(await page.evaluate(() => [cardIdx, state.cards[1].sides.front.fields.title.text, state.cards[1].sides.front.layers.length])).toEqual([1, '', 0]);
  await page.evaluate(() => goCard(0));
  await page.click('#dupCard');
  expect(await page.evaluate(() => [state.cards.length, cardIdx, state.cards[1].sides.front.fields.title.text])).toEqual([3, 1, 'מקור']);
  expect(errors).toEqual([]);
});
