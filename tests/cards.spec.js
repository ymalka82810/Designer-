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

// קיפול וצדדים הם תפריטים נפתחים, כמו הגודל
async function pickDd(page, box, value) {
  await page.click(`${box} .dd-btn`);
  await page.click(`${box} .dd-item[data-v="${value}"]`);
}

test('כרטיס חד צדדי: אין גב, לא בהדפסה ולא בהורדה', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => showStep('kind'));
  await pickDd(page, '#faces', '1');
  await expect(page.locator('.side-switch')).toBeHidden();
  expect(await page.evaluate(() => { curCard().sides.back.fields.title.text = 'גב'; return facesOf(state); })).toBe(1);
  await pickDd(page, '#faces', '2');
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

test('גרסאות קודמות: נשמרת גרסה לפני שינוי גורף, ואפשר לחזור אליה מ"העיצובים שלי"', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { touch(); swapSides([0]); });
  expect(await page.evaluate(() => (guestVersions[state.id] || []).some(v => v.reason === 'לפני החלפת פנים וגב'))).toBe(true);
  // הכפתור כבר לא בשלב ההדפסה
  await expect(page.locator('#versionsBtn')).toHaveCount(0);
  await page.evaluate(() => showView('mine'));
  await page.locator('.gitem.current .btn-versions').click();
  await page.locator('.version .v-back').first().click();
  await page.click('.dlg-ok');
  expect(await page.evaluate(() => curCard().sides.front.fields.title.text)).not.toBe('');
  expect(errors).toEqual([]);
});

test('השוואת גרסאות: לוקחים רק את הטקסטים מגרסה קודמת, והעיצוב של עכשיו נשאר', async ({ page }) => {
  const errors = await open(page);
  const before = await page.evaluate(() => {
    const s = side();
    s.fields.title.text = 'כותרת ישנה';
    s.layers = ['ripples'];
    changed();
    keepVersion('גרסה לבדיקה');
    s.fields.title.text = 'כותרת חדשה';
    s.layers = ['grid'];
    s.fields.title.dx = 40;   // מיקום שגררו ביד
    changed();
    return { layers: [...s.layers] };
  });
  await page.evaluate(() => showView('mine'));
  await page.locator('.gitem.current .btn-versions').click();
  await page.locator('.version', { hasText: 'גרסה לבדיקה' }).locator('.v-cmp').click();
  await expect(page.locator('.cmp-pair .cmp-face svg')).toHaveCount(2);
  // העיצוב והטקסט שונים, התמונות זהות
  await expect(page.locator('.cmp-row', { hasText: 'תמונות' })).toContainText('זהה');
  await expect(page.locator('.cmp-apply')).toBeDisabled();
  await page.locator('.cmp-row', { hasText: 'טקסטים' }).locator('button', { hasText: 'מהגרסה' }).click();
  await expect(page.locator('.cmp-pair figcaption').first()).toHaveText('התוצאה אחרי המיזוג');
  await page.click('.cmp-apply');
  const r = await page.evaluate(() => ({ view: currentView, title: side().fields.title.text, dx: side().fields.title.dx, layers: side().layers,
    undo: hist.undo.length, kept: (guestVersions[state.id] || [])[0].reason }));
  expect(r.view).toBe('edit');
  expect(r.title).toBe('כותרת ישנה');
  expect(r.dx).toBeUndefined();
  expect(r.layers).toEqual(before.layers);
  expect(r.kept).toBe('לפני מיזוג מגרסה קודמת');
  // ↶ מחזיר את המצב שלפני המיזוג
  await page.evaluate(() => undo());
  expect(await page.evaluate(() => [side().fields.title.text, side().fields.title.dx])).toEqual(['כותרת חדשה', 40]);
  expect(errors).toEqual([]);
});

test('השוואת גרסאות: בסדרה בוחרים לכל כרטיס, ומחזירים כרטיסים שנמחקו', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    touch();
    state.cards.push(structuredClone(state.cards[0]), structuredClone(state.cards[0]));
    state.cards.forEach((c, i) => (c.sides.front.fields.title.text = 'ישן ' + (i + 1)));
    changed();
    const old = JSON.parse(JSON.stringify(state));
    state.cards.forEach((c, i) => (c.sides.front.fields.title.text = 'חדש ' + (i + 1)));
    state.cards.splice(2);
    const v = { id: 'v1', at: Date.now(), d: old };
    const m = cmpMerged(state, { 'c:1:front:text': 'v1', cards: 'v1' }, [v]);
    return m.cards.map(c => c.sides.front.fields.title.text);
  });
  expect(r).toEqual(['חדש 1', 'ישן 2', 'ישן 3']);
  expect(errors).toEqual([]);
});

test('סדרה מרשימת שמות, עם {שם} בתוך משפט', async ({ page }) => {
  const errors = await open(page);
  // בברכה רגילה אין "כרטיס לכל שם". בהזמנה יש
  await page.evaluate(() => showStep('text'));
  await expect(page.locator('#fromList')).toBeHidden();
  await page.evaluate(() => { setKind('invite'); side().fields.title.text = 'לכבוד {שם}'; changed(); });
  await page.click('#fromList');
  await page.fill('#nlText', 'משפחת כהן\n\nמשפחת לוי\n');
  await page.click('#nlOk');
  expect(await page.evaluate(() => state.cards.map(c => c.sides.front.fields.title.text))).toEqual(['לכבוד משפחת כהן', 'לכבוד משפחת לוי']);
  expect(errors).toEqual([]);
});

test('כרטיס מתקפל כמו ספר: שער, בפנים וגב, והדף הפתוח כפול ברוחבו', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => showStep('kind'));
  await pickDd(page, '#folds', 'book');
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

test('מתקפל לשלוש: דף פתוח ברוחב שלושה חלקים, טקסט בתוך חלק אחד, קווי קיפול רק במסך', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => showStep('kind'));
  await pickDd(page, '#folds', 'tri');
  const r = await page.evaluate(async () => {
    const D = out();
    const { w: W } = sizeOf(state);
    const st = fieldStyle(state, side(), 'title');
    const c = await sideCanvas(D, D.cards[0].sides.front, 1, 0, false, 0);
    return { mm: sizeOf(D).mm, tri: D.fold, x: st.x / W, w: st.w / W, canvas: [c.width, c.height],
      screen: document.querySelectorAll('#card svg .fold-guide line').length,
      print: (cardSvg(D, D.cards[0].sides.front, {}).match(/fold-guide/g) || []).length,
      names: [...document.querySelectorAll('.side-btn:not([hidden])')].map(b => b.textContent) };
  });
  // 10×15 לא נכנס ב-A4 כשהוא פי שלוש, ולכן עובר לשליש A4: הדף הפתוח הוא A4 לרוחב
  expect(r.mm).toEqual([297, 210]);
  expect(r.tri).toBe('tri');
  expect(r.x).toBeLessThan(1 / 3); // בחוץ הטקסט על השער (החלק השמאלי)
  expect(r.w).toBeLessThan(1 / 3);
  expect(r.canvas).toEqual([2970, 2100]);
  expect(r.screen).toBe(2);
  expect(r.print).toBe(0);
  expect(r.names).toEqual(['בחוץ', 'בפנים']);
  // אקורדיון: אותו דף, שמות אחרים לחלקים
  await pickDd(page, '#folds', 'zig');
  expect(await page.evaluate(() => [state.fold, sizeOf(out()).mm, [...document.querySelectorAll('#card svg .fold-guide text')].map(t => t.textContent)]))
    .toEqual(['zig', [297, 210], ['שער', 'אמצע', 'קצה']]);
  // בחירת החלק האמצעי מזיזה את הטקסט למרכז
  await page.evaluate(() => showStep('text'));
  await page.click('#panelBtns .dd-btn'); await page.click('.panel-btn[data-p="1"]');
  const mid = await page.evaluate(() => fieldStyle(state, side(), 'title').x / sizeOf(state).w);
  expect(mid).toBeGreaterThan(1 / 3);
  expect(mid).toBeLessThan(2 / 3);
  expect(errors).toEqual([]);
});

test('קיפול: טקסט שנגרר אל הקיפול זז הצידה, ובדיקת ההדפסה מזהירה', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => showStep('kind'));
  await pickDd(page, '#folds', 'book');
  const r = await page.evaluate(async () => {
    const s = side();
    s.fields.title.text = 'שלום';
    const { w: W } = sizeOf(state);
    // מזיזים את הכותרת עד שהיא נוגעת בקיפול (הקצה הימני של השער)
    const e = textExtent(state, s, 'title');
    s.fields.title.dx = (s.fields.title.dx || 0) + (W - 20 - e.x2);
    const before = textOnFold(state, 'front', s, 'title');
    const warn = (await printChecks()).some(i => !i.ok && i.text.includes('קיפול'));
    const moved = nudgeOffFold(state, 'front', s, 'title');
    return { before, warn, moved, after: textOnFold(state, 'front', s, 'title'),
      guide: document.querySelectorAll('#card svg .fold-guide').length };
  });
  expect(r).toEqual({ before: true, warn: true, moved: true, after: false, guide: 1 });
  expect(errors).toEqual([]);
});

test('תצוגה בתלת ממד: חלק לכל צד של הקיפול, עם העיצוב של המשתמש, פתיחה וקיפול', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { showStep('kind'); setFold('zig'); side().fields.title.text = 'שלום תלת ממד'; changed(); });
  await page.click('#moreBtn');
  await page.click('#view3dBtn');
  await expect(page.locator('.p3d-stage')).toBeVisible();
  expect(await page.locator('.p3d-panel').count()).toBe(3);
  expect(await page.locator('.p3d-out text', { hasText: 'שלום תלת ממד' }).count()).toBeGreaterThan(0);
  await page.click('.p3d-controls .chip[data-a=close]');
  await page.waitForTimeout(1100);
  const [t, tr] = await page.evaluate(() => [Math.round(view3d.t * 100), document.querySelector('.p3d-hinge').style.transform]);
  expect(t).toBe(100);
  expect(tr).toContain('rotateY(174deg)');
  // לנייר יש עובי: ארבעה קצוות לכל חלק
  expect(await page.locator('.p3d-edge').count()).toBe(12);
  await page.click('.sheet-x');
  await page.evaluate(() => { setFold(''); });
  await page.click('#moreBtn');
  await page.click('#view3dBtn');
  expect(await page.locator('.p3d-panel').count()).toBe(1);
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

test('תלת ממד: כרטיס עם פינות מעוגלות מעוגל גם בתצוגה, כולל העובי', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { state.corners = Object.keys(CORNERS).length - 1; delete state.fold; changed(); });
  await page.click('#moreBtn');
  await page.click('#view3dBtn');
  await expect(page.locator('.p3d-out')).toHaveCount(1);
  const r = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.p3d-out')).borderTopLeftRadius));
  expect(r).toBeGreaterThan(2);
  await expect(page.locator('.p3d-edge')).toHaveCount(0);
  expect(await page.locator('.p3d-layer').count()).toBeGreaterThan(2);
  // כרטיס מקופל: רק פינות הדף מעוגלות, לא קו הקיפול
  await page.evaluate(() => { closeSheet(); state.fold = 'book'; changed(); });
  await page.click('#moreBtn');
  await page.click('#view3dBtn');
  const rr = await page.evaluate(() => [...document.querySelectorAll('.p3d-out')].map(e => getComputedStyle(e).borderRadius));
  expect(rr.length).toBe(2);
  expect(rr.every(x => /0px/.test(x))).toBe(true);
  expect(errors).toEqual([]);
});

test('מצב מיקוד: הכותרת נעלמת, הכלים נשארים, ואותו כפתור יוצא', async ({ page }) => {
  const errors = await open(page);
  await page.click('#moreBtn');
  await page.click('#focusBtn');
  await expect(page.locator('body')).toHaveClass(/focus-mode/);
  await expect(page.locator('header.top')).toBeHidden();
  await expect(page.locator('#view-edit .panel')).toBeVisible();
  await page.click('#moreBtn');
  await page.click('#focusBtn');
  await expect(page.locator('body')).not.toHaveClass(/focus-mode/);
  await expect(page.locator('#view-edit .panel')).toBeVisible();
  expect(errors).toEqual([]);
});

test('גודל הטקסט: מספר מ-1 (הכי קטן) ומעלה, ותפריט שמשווה בין כל הגדלים', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => showStep('text'));
  const field = page.locator('.field[data-key=title]');
  await field.locator('.aa-btn').click();
  await expect(field.locator('.tsize-dd .dd-btn')).toContainText('גודל 7');
  await field.locator('.size-btn[data-d="1"]').click();
  await expect(field.locator('.tsize-dd .dd-btn')).toContainText('גודל 8');
  await field.locator('.tsize-dd .dd-btn').click();
  await expect(field.locator('.tsize-dd .dd-item')).toHaveCount(22);
  await field.locator('.tsize-dd .dd-item[data-v="1"]').click();
  expect(await page.evaluate(() => side().fields.title.scale)).toBe(0.4);
  await expect(field.locator('.tsize-dd .dd-btn')).toContainText('גודל 1');
  expect(errors).toEqual([]);
});

test('תיבת טקסט: רוחב שנקבע שובר את השורות, ויישור לשדה אחד', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const s = side(), f = s.fields.body;
    f.text = 'שורה ארוכה מאוד של טקסט שצריכה להישבר לכמה שורות בתיבה צרה';
    const before = layoutText(f.text, fieldStyle(state, s, 'body')).length;
    const fr = fieldFrame(state, s, 'body');
    f.box = { cx: fr.cx, w: fr.w * 0.4 }; f.align = 'right';
    const st = fieldStyle(state, s, 'body');
    return { before, after: layoutText(f.text, st).length, align: st.align };
  });
  expect(r.after).toBeGreaterThan(r.before);
  expect(r.align).toBe('right');
  expect(errors).toEqual([]);
});

test('יישור של כל תיבה בנפרד, ויישור כל הטקסט חל על כולן', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => showStep('text'));
  await page.click('.field[data-key=body] .fa-btn[data-fa=right]');
  const anchors = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#card svg text')].map(t => [t.dataset.f, t.getAttribute('text-anchor')])));
  await expect.poll(anchors).toMatchObject({ title: 'middle', body: 'start' });
  await expect(page.locator('.field[data-key=body] .fa-btn[data-fa=right]')).toHaveClass(/active/);
  await page.click('#alignPicker .dd-btn');
  await page.click('#alignPicker .align-btn[data-a=left]');
  await expect.poll(anchors).toMatchObject({ title: 'end', body: 'end' });
  expect(await page.evaluate(() => side().fields.body.align)).toBeUndefined();
  expect(errors).toEqual([]);
});

test('מסך הפתיחה של עיצוב חדש מכין את הכרטיס לפי התשובות', async ({ page }) => {
  const errors = await open(page);
  await page.click('.tab[data-view=mine]');
  await page.click('#newDesign2');
  await expect(page.locator('#wizard')).toBeVisible();
  await page.click('#wizard [data-kind=invite]');
  await page.click('#wizard [data-occ="0"]');
  await page.click('#wizard [data-people=one]');
  await page.click('#wizard [data-out=shop]');
  await page.click('#wizard [data-pal=navy]');
  await expect(page.locator('#wizard')).toBeHidden();
  const r = await page.evaluate(() => ({ kind: state.kind, bleed: state.bleed, pal: state.palette, ok: side().fields.title.text === READY_TEXTS.invite[0][1] }));
  expect(r).toEqual({ kind: 'invite', bleed: 3, pal: 'navy', ok: true });
  await page.click('.step-tab[data-step=text]');
  await expect(page.locator('#fromList')).toBeVisible();
  expect(errors).toEqual([]);
});

test('מסך הפתיחה: דילוג משאיר עיצוב רגיל', async ({ page }) => {
  const errors = await open(page);
  await page.click('.tab[data-view=mine]');
  await page.click('#newDesign2');
  await page.click('#wizard [data-w=skip]');
  await expect(page.locator('#wizard')).toBeHidden();
  expect(await page.evaluate(() => state.kind)).toBe('greeting');
  expect(errors).toEqual([]);
});
