// גרסאות קודמות והשוואה: נפתחות מ"העיצובים שלי", לכל עיצוב בנפרד.
// בהשוואה רואים את התוצאה ליד גרסה קודמת, ובוחרים מה לקחת ממנה: לכל כרטיס ולכל צד בנפרד
// (עיצוב ותבניות, טקסטים, תמונות), ולכל העיצוב (צבעים, גודל ופינות, כרטיסים שחסרים).
// אפשר לקחת חלקים מכמה גרסאות. המיזוג לא מוחק כלום: לפניו נשמרת גרסה של המצב הנוכחי, ואפשר גם ↶.

// חלקים של צד בכרטיס. כל תכונה של צד שייכת לחלק אחד בדיוק: מה שאינו טקסט או תמונה הוא "עיצוב ותבניות"
const CMP_PARTS = [
  { id: 'design', name: 'עיצוב ותבניות' },
  { id: 'text', name: 'טקסטים' },
  { id: 'images', name: 'תמונות' },
];
const CMP_TEXT = ['fields', 'align', 'textDy', 'color', 'qr', 'panel'];
const CMP_IMAGES = ['images'];
const cmpPartOf = prop => CMP_TEXT.includes(prop) ? 'text' : CMP_IMAGES.includes(prop) ? 'images' : 'design';
// חלקים של העיצוב כולו
const CMP_GLOBAL = [
  { id: 'palette', name: 'ערכת הצבעים', props: ['palette', 'palColors'] },
  { id: 'format', name: 'סוג, גודל, פינות וקיפול', props: ['kind', 'size', 'mm', 'corners', 'fold', 'oneSided'] },
  { id: 'name', name: 'שם העיצוב', props: ['name'] },
];

function sidePart(s, part) {
  const o = {};
  if (s) for (const k of Object.keys(s).sort()) if (cmpPartOf(k) === part) o[k] = s[k];
  return o;
}
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// צד חדש: הכל מהצד הנוכחי, חוץ מהחלק שנבחר, שמגיע מהגרסה
function mergeSidePart(cur, ver, part) {
  const out = {};
  for (const k of Object.keys(cur)) if (cmpPartOf(k) !== part) out[k] = cur[k];
  for (const k of Object.keys(ver)) if (cmpPartOf(k) === part) out[k] = structuredClone(ver[k]);
  if (!out.fields) out.fields = {};
  return out;
}
function globalPart(d, g) {
  const o = {};
  for (const k of g.props) if (d[k] !== undefined && d[k] !== null && d[k] !== '') o[k] = d[k];
  return o;
}

// העיצוב אחרי המיזוג: העיצוב הנוכחי + כל מה שנבחר מהגרסאות
// picks: מפתח -> מזהה גרסה. מפתחות: 'g:<חלק כללי>', 'cards' (כרטיסים שחסרים), 'c:<כרטיס>:<צד>:<חלק>'
function cmpMerged(d, picks, versions) {
  const m = structuredClone(d);
  const verOf = id => versions.find(v => v.id === id);
  for (const g of CMP_GLOBAL) {
    const v = verOf(picks['g:' + g.id]);
    if (!v) continue;
    for (const k of g.props) {
      if (v.d[k] === undefined) delete m[k]; else m[k] = structuredClone(v.d[k]);
    }
  }
  for (const [key, vid] of Object.entries(picks)) {
    if (!key.startsWith('c:')) continue;
    const [, ci, sk, part] = key.split(':');
    const v = verOf(vid);
    const vs = v && v.d.cards[ci] && v.d.cards[ci].sides[sk];
    const card = m.cards[ci];
    if (!vs || !card) continue;
    card.sides[sk] = mergeSidePart(card.sides[sk] || newSide([], []), vs, part);
  }
  const v = verOf(picks.cards);
  if (v) for (let i = m.cards.length; i < v.d.cards.length; i++) m.cards.push(structuredClone(v.d.cards[i]));
  return m;
}

async function loadVersions(d) {
  const raw = account === 'user' ? await Cloud.listVersions(d.id) : (guestVersions[d.id] || []);
  const list = [];
  for (const v of raw) {
    try { list.push({ ...v, d: upgrade(JSON.parse(v.json)) }); } catch (e) { /* גרסה פגומה: מדלגים */ }
  }
  return list;
}

// המיזוג עצמו: שומרים גרסה של המצב הנוכחי, פותחים את העיצוב ומחליפים אותו בתוצאה (עם ↶)
function applyToDesign(d, result, reason, msg) {
  keepVersion(reason, d);
  const json = JSON.stringify({ ...result, id: d.id });
  closeSheet();
  if (state.id !== d.id || currentView !== 'edit') openDesign(d.id);
  hist.undo.push(snap());
  hist.redo = [];
  restoreSnapshot(json);
  toast(msg, 4500);
}

// ---------- רשימת הגרסאות של עיצוב ----------
async function openVersions(d = state) {
  const body = openSheet('גרסאות קודמות · ' + designName(d), '<p class="hint-small">טוען...</p>');
  let list = [];
  try { list = await loadVersions(d); } catch (e) {
    console.warn(e);
    body.innerHTML = '<p class="empty small">לא הצלחתי לטעון את הגרסאות.</p>';
    return;
  }
  if (!list.length) {
    body.innerHTML = `<p class="empty small">עוד אין גרסאות קודמות לעיצוב הזה. גרסה נשמרת לפני כל שינוי גורף, ופעם בעשר דקות של עבודה${account === 'guest' ? '. באורח הגרסאות נשמרות רק עד סגירת הדף' : ''}.</p>`;
    return;
  }
  await fontsReady([d, ...list.map(v => v.d)]);
  body.innerHTML = `<p class="hint-small">"השוואה" מראה את הגרסה ליד העיצוב של עכשיו, ובוחרים מה לקחת ממנה. שום דבר לא נמחק: לפני כל שינוי נשמרת גרסה של המצב הנוכחי.</p>
    <div class="versions">${list.map((v, i) => {
      const c = v.d.cards[0];
      return `<div class="version" data-i="${i}"><span class="v-thumb" style="aspect-ratio:${sizeOf(v.d).w}/${sizeOf(v.d).h}">${cardSvg(v.d, c.sides.front, { rounded: false })}</span>
        <span class="v-text"><b>${escapeXml(formatDate(v.at))}</b><span>${escapeXml(v.reason || 'שמירה במהלך העבודה')}</span>
        <span>${v.d.cards.length > 1 ? `${v.d.cards.length} כרטיסים` : 'כרטיס אחד'}</span></span>
        <span class="v-btns"><button class="btn btn-small v-cmp">השוואה</button><button class="btn btn-small btn-light v-back">חזרה לגרסה</button></span></div>`;
    }).join('')}</div>`;
  body.querySelectorAll('.version').forEach(row => {
    const i = Number(row.dataset.i);
    row.querySelector('.v-cmp').onclick = () => openCompare(d, list, i);
    row.querySelector('.v-thumb').onclick = () => openCompare(d, list, i);
    row.querySelector('.v-back').onclick = () => {
      const v = list[i];
      closeSheet();
      confirmThen({ title: 'לחזור לגרסה הזו?', text: `כל העיצוב יחזור למצב של ${formatDate(v.at)}. המצב של עכשיו נשמר כגרסה, ואפשר גם ↶.`, ok: 'לחזור לגרסה' },
        () => applyToDesign(d, v.d, 'לפני חזרה לגרסה קודמת', 'חזרתם לגרסה הקודמת. אפשר לחזור אחורה עם ↶'));
    };
  });
}

// ---------- השוואה ובחירה ----------
const cmpState = { d: null, list: [], vi: 0, ci: 0, sk: 'front', picks: {} };
function openCompare(d, list, vi) {
  Object.assign(cmpState, { d, list, vi, ci: 0, sk: 'front', picks: {} });
  const body = openSheet('השוואת גרסאות · ' + designName(d), '', () => { cmpState.d = null; });
  body.closest('.sheet-card').classList.add('cmp-card');
  body.innerHTML = `<div class="cmp-vers"></div><div class="cmp-main"></div>
    <div class="cmp-foot"><span class="cmp-count"></span>
      <button class="btn btn-light btn-small cmp-back">חזרה לרשימה</button>
      <button class="btn btn-main cmp-apply">מיזוג לעיצוב</button></div>`;
  hscroll(body.querySelector('.cmp-vers'));
  body.querySelector('.cmp-back').onclick = () => openVersions(d);
  body.querySelector('.cmp-apply').onclick = () => {
    const n = Object.keys(cmpState.picks).length;
    if (!n) return;
    const result = cmpMerged(d, cmpState.picks, list);
    applyToDesign(d, result, 'לפני מיזוג מגרסה קודמת', 'המיזוג הושלם. המצב הקודם נשמר כגרסה, ואפשר גם ↶');
  };
  drawCompare();
}

function drawCompare() {
  const { d, list } = cmpState;
  if (!d) return;
  const body = document.querySelector('#sheet .sheet-body');
  const v = list[cmpState.vi];
  const merged = cmpMerged(d, cmpState.picks, list);
  const sides = editSides(merged);
  if (!sides.includes(cmpState.sk)) cmpState.sk = 'front';
  cmpState.ci = Math.min(cmpState.ci, merged.cards.length - 1);
  const { ci, sk } = cmpState;
  const pickedFrom = vid => list.findIndex(x => x.id === vid);

  // פס הגרסאות: בוחרים לאיזו גרסה משווים. נקודה מסמנת גרסה שכבר לקחנו ממנה משהו
  const used = new Set(Object.values(cmpState.picks));
  const vers = body.querySelector('.cmp-vers');
  vers.innerHTML = list.map((x, i) => `<button class="cmp-ver${i === cmpState.vi ? ' active' : ''}" data-i="${i}" aria-pressed="${i === cmpState.vi}">
      <span class="v-thumb" style="aspect-ratio:${sizeOf(x.d).w}/${sizeOf(x.d).h}">${cardSvg(x.d, x.d.cards[0].sides.front, { rounded: false })}</span>
      <span class="cmp-ver-date">${escapeXml(formatDate(x.at))}</span>${used.has(x.id) ? '<span class="cmp-dot" title="לקחתם ממנה"></span>' : ''}</button>`).join('');
  vers.querySelectorAll('.cmp-ver').forEach(b => (b.onclick = () => { cmpState.vi = Number(b.dataset.i); drawCompare(); }));

  const curSide = merged.cards[ci].sides[sk];
  const vCard = v.d.cards[ci];
  const vSide = vCard && vCard.sides[sk];
  const sName = s => sideName(merged, s);
  const nav = merged.cards.length > 1 || sides.length > 1 ? `<div class="cmp-nav">
      ${merged.cards.length > 1 ? `<span class="cmp-cards"><button class="chip cmp-prev" aria-label="הכרטיס הקודם" ${ci ? '' : 'disabled'}>›</button>
        <span>כרטיס ${ci + 1} מתוך ${merged.cards.length}</span>
        <button class="chip cmp-next" aria-label="הכרטיס הבא" ${ci < merged.cards.length - 1 ? '' : 'disabled'}>‹</button></span>` : ''}
      ${sides.length > 1 ? `<span class="chips cmp-sides">${sides.map(s => `<button class="chip${s === sk ? ' active' : ''}" data-s="${s}">${escapeXml(sName(s))}</button>`).join('')}</span>` : ''}
    </div>` : '';
  const anyHere = Object.keys(cmpState.picks).some(k => k.startsWith(`c:${ci}:${sk}:`));
  const W = sizeOf(merged), VW = sizeOf(v.d);

  // שורת בחירה: עכשיו / מהגרסה. אם החלק זהה, אין מה לבחור
  const row = (key, name, same, missing) => {
    const pick = cmpState.picks[key];
    const fromHere = pick === v.id;
    const other = pick && !fromHere ? pickedFrom(pick) : -1;
    if (missing) return `<div class="cmp-row muted"><span class="cmp-name">${name}</span><span class="cmp-same">${missing}</span></div>`;
    if (same && !pick) return `<div class="cmp-row muted"><span class="cmp-name">${name}</span><span class="cmp-same">זהה</span></div>`;
    return `<div class="cmp-row${pick ? ' picked' : ''}"><span class="cmp-name">${name}${same ? '' : ' <span class="cmp-diff">שונה</span>'}</span>
      <span class="cmp-seg" role="group" aria-label="${name}">
        <button class="${pick ? '' : 'active'}" data-k="${key}" data-v="" aria-pressed="${!pick}">עכשיו</button>
        <button class="${fromHere ? 'active' : ''}" data-k="${key}" data-v="${v.id}" aria-pressed="${fromHere}">מהגרסה</button>
      </span>${other >= 0 ? `<span class="cmp-other">נבחר מגרסה של ${escapeXml(formatDate(list[other].at))}</span>` : ''}</div>`;
  };
  // משווים לעיצוב המקורי (לא לתוצאה), כדי שחלק שנבחר עדיין יראה "שונה"
  const origSide = d.cards[ci] && d.cards[ci].sides[sk];
  const sideRows = CMP_PARTS.map(p => row(`c:${ci}:${sk}:${p.id}`, p.name,
    sameJson(sidePart(origSide, p.id), sidePart(vSide, p.id)),
    !d.cards[ci] ? 'כרטיס חדש מהגרסה' : !vSide ? 'אין בגרסה' : '')).join('');
  const extra = v.d.cards.length - d.cards.length;
  const globalRows = CMP_GLOBAL.map(g => row('g:' + g.id, g.name, sameJson(globalPart(d, g), globalPart(v.d, g)))).join('')
    + (extra > 0 ? row('cards', extra === 1 ? 'כרטיס אחד שאין עכשיו' : `${extra} כרטיסים שאין עכשיו`, false) : '');
  const canAllHere = vSide && d.cards[ci];

  body.querySelector('.cmp-main').innerHTML = `${nav}
    <div class="cmp-pair">
      <figure class="cmp-fig"><figcaption>${anyHere ? 'התוצאה אחרי המיזוג' : 'עכשיו'}</figcaption>
        <div class="cmp-face" style="aspect-ratio:${W.w}/${W.h}">${cardSvg(merged, curSide)}</div></figure>
      <figure class="cmp-fig cmp-old"><figcaption>הגרסה מ-${escapeXml(formatDate(v.at))}</figcaption>
        ${vSide ? `<div class="cmp-face" style="aspect-ratio:${VW.w}/${VW.h}">${cardSvg(v.d, vSide)}</div>` : '<div class="cmp-face cmp-none">בגרסה הזו אין כרטיס כזה</div>'}</figure>
    </div>
    <div class="label-line">מה לקחת ל${merged.cards.length > 1 ? `כרטיס ${ci + 1}, ` : ''}${escapeXml(sName(sk))}</div>
    <div class="cmp-rows">${sideRows}</div>
    ${canAllHere ? `<div class="chips cmp-quick"><button class="chip" data-q="side">כל ה${escapeXml(sName(sk))} מהגרסה</button>${d.cards.length > 1 || sides.length > 1 ? '<button class="chip" data-q="card">כל הכרטיס מהגרסה</button>' : ''}<button class="chip" data-q="all">הכל מהגרסה</button></div>` : ''}
    <div class="label-line">כל העיצוב</div>
    <div class="cmp-rows">${globalRows}</div>`;

  const main = body.querySelector('.cmp-main');
  main.querySelectorAll('.cmp-seg button').forEach(b => (b.onclick = () => {
    if (b.dataset.v) cmpState.picks[b.dataset.k] = b.dataset.v; else delete cmpState.picks[b.dataset.k];
    drawCompare();
  }));
  const prev = main.querySelector('.cmp-prev'), next = main.querySelector('.cmp-next');
  if (prev) prev.onclick = () => { cmpState.ci--; drawCompare(); };
  if (next) next.onclick = () => { cmpState.ci++; drawCompare(); };
  main.querySelectorAll('.cmp-sides .chip').forEach(b => (b.onclick = () => { cmpState.sk = b.dataset.s; drawCompare(); }));
  main.querySelectorAll('.cmp-quick .chip').forEach(b => (b.onclick = () => cmpTakeAll(b.dataset.q)));

  const n = Object.keys(cmpState.picks).length;
  body.querySelector('.cmp-count').textContent = n === 1 ? 'נבחר חלק אחד' : n ? `נבחרו ${n} חלקים` : 'בחרו מה לקחת מהגרסה';
  body.querySelector('.cmp-apply').disabled = !n;
}

// קיצורים: כל הצד / כל הכרטיס / הכל מהגרסה שמוצגת. לוקחים רק חלקים ששונים
function cmpTakeAll(scope) {
  const { d, list, ci, sk } = cmpState;
  const v = list[cmpState.vi];
  const take = (c, s) => {
    const a = d.cards[c] && d.cards[c].sides[s], b = v.d.cards[c] && v.d.cards[c].sides[s];
    if (!a || !b) return;
    for (const p of CMP_PARTS) if (!sameJson(sidePart(a, p.id), sidePart(b, p.id))) cmpState.picks[`c:${c}:${s}:${p.id}`] = v.id;
  };
  const sidesOf = () => editSides(d);
  if (scope === 'side') take(ci, sk);
  if (scope === 'card') sidesOf().forEach(s => take(ci, s));
  if (scope === 'all') {
    d.cards.forEach((_, c) => sidesOf().forEach(s => take(c, s)));
    for (const g of CMP_GLOBAL) if (!sameJson(globalPart(d, g), globalPart(v.d, g))) cmpState.picks['g:' + g.id] = v.id;
    if (v.d.cards.length > d.cards.length) cmpState.picks.cards = v.id;
  }
  drawCompare();
}
