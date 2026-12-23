// הפעלה: מחברת את כל הכפתורים ומתחילה את האתר.
// חלק מקוד האתר (לפני כן app.js אחד). כל הקבצים חולקים את אותם משתנים גלובליים, ונטענים לפי הסדר ב-index.html.

// ---------- הפעלה ----------
async function init() {
  runIntro();
  for (const d of designs) if (!knownSize(d)) d.size = 'a6';
  applySettings(false);
  setupScrollRows();
  setupSettings();
  buildSelects();
  buildLayers();
  buildPalettes();
  buildTextPos();
  if (!state.saved) dressNew();
  buildEditor();
  resetHistory();
  showStep(state.saved ? 'design' : 'kind');
  updateCounts();
  setupInstall();
  setupScrollPadding();
  setupBgMotion();
  setupWorkspace();
  setupTips();

  document.querySelectorAll('.step-tab').forEach(b => (b.onclick = () => showStep(b.dataset.step)));
  document.getElementById('undo').onclick = undo;
  document.getElementById('redo').onclick = redo;
  document.addEventListener('keydown', e => {
    if (currentView !== 'edit' || !(e.ctrlKey || e.metaKey) || e.target.closest('textarea, input')) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
  });
  document.getElementById('share').onclick = () => share();
  document.getElementById('modeBtn').onclick = () => setEditMode(!editMode);
  // בטלפון: כשהמקלדת פתוחה הכרטיס קטן יותר, כדי שיישאר מקום לכתוב
  document.addEventListener('focusin', e => { if (e.target.matches('textarea, input[type=text]')) document.body.classList.add('typing'); });
  document.addEventListener('focusout', () => setTimeout(() => {
    if (!document.activeElement || !document.activeElement.matches('textarea, input[type=text]')) document.body.classList.remove('typing');
  }, 100));

  // בטלפון: גוללים למטה בכלי העריכה (באצבע), והכרטיס למעלה קטן כדי שיהיה יותר מקום לכלים.
  // חוזרים לראש הדף, והוא חוזר לגודל הרגיל. רק גלילה של המשתמש מקטינה, ולא גלילה אוטומטית
  // (למשל כשכפתור נגלל לתוך המסך), אחרת הכרטיס היה גדל וקטן שוב ושוב
  const phoneMQ = matchMedia('(max-width: 900px)');
  const setMini = on => {
    if (document.body.classList.contains('card-mini') === on) return;
    document.body.classList.toggle('card-mini', on);
    fitSoon();
  };
  const userScroll = () => { if (phoneMQ.matches && currentView === 'edit' && scrollY > 140) setMini(true); };
  addEventListener('touchmove', userScroll, { passive: true });
  addEventListener('wheel', e => { if (e.deltaY > 0) userScroll(); }, { passive: true });
  addEventListener('scroll', () => { if (scrollY < 24 || !phoneMQ.matches || currentView !== 'edit') setMini(false); }, { passive: true });
  phoneMQ.addEventListener('change', () => { if (!phoneMQ.matches) setMini(false); });

  for (const t of document.querySelectorAll('.tab')) t.onclick = () => {
    const from = VIEW_ORDER.indexOf(currentView), to = VIEW_ORDER.indexOf(t.dataset.view);
    showView(t.dataset.view, to > from ? 'from-left' : to < from ? 'from-right' : null);
  };
  setupSwipe();
  setupStackSwipe();
  setupFlatDrag(document.getElementById('cardRow'), '.row-card.current');
  setupFlatDrag(document.getElementById('cardGrid'), '.grid-card.current');
  document.getElementById('download').onclick = () => runJob('מכין להורדה', downloadAll);
  document.getElementById('print').onclick = () => startPrint();
  document.getElementById('pdfBtn').onclick = () => runJob('מכין קובץ PDF', () => downloadCardsPdf());
  document.getElementById('shopPdf').onclick = async () => { if (await Plan.beforeShop()) runJob('מכין קובץ לבית דפוס', () => downloadShopPdf()); };
  document.getElementById('designName').oninput = e => { state.name = e.target.value; touch(); };
  document.getElementById('addCard').onclick = addCard;
  document.getElementById('dupCard').onclick = duplicateCard;
  document.getElementById('orderCards').onclick = document.getElementById('orderCards2').onclick = openOrderCards;
  document.getElementById('fewerCards').onclick = () => setCardCount(state.cards.length - 1);
  const cnt = document.getElementById('cardCount');
  cnt.onchange = () => setCardCount(cnt.value);
  // Enter מאשר את המספר. מונעים ממנו "ללחוץ" גם על כפתור בחלון השאלה שנפתח מיד אחריו
  cnt.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); setTimeout(() => cnt.blur(), 0); } };
  cnt.onfocus = () => cnt.select();
  document.getElementById('applySeries').onclick = applyToSeries;
  document.getElementById('fromList').onclick = openNameList;
  document.getElementById('eventSetBtn').onclick = openEventSet;
  document.getElementById('swapSides').onclick = openSwapSides;
  document.getElementById('shareDesign').onclick = () => openShareSheet(state);
  document.getElementById('commentsBtn').onclick = openComments;
  document.getElementById('layerPanelClose').onclick = closeLayerPanel;
  setupLayout();
  // החיצים עושים את אותה תנועה כמו ההחלקה
  const arrowMove = dir => {
    if (settings.view !== 'stack') return goCard(cardIdx + dir);
    const wide = isWide(state);
    moveCard(dir, wide ? 'y' : 'x', wide ? -dir : dir);
  };
  document.getElementById('prevCard').onclick = () => arrowMove(-1);
  document.getElementById('nextCard').onclick = () => arrowMove(1);
  document.getElementById('removeCard').onclick = () => confirmThen({
    title: 'להסיר את הכרטיס מהסדרה?', text: `כרטיס ${cardIdx + 1}, פנים וגב, יוסר מהסדרה. אפשר לחזור אחורה עם ↶.`, ok: 'להסיר את הכרטיס', danger: true,
  }, removeCard);
  document.getElementById('suggestBtn').onclick = () => suggestDesign();
  document.getElementById('clearSide').onclick = clearSide;
  // עיצוב חדש מתחיל במסך הפתיחה (wizard.js): כמה שאלות, והעיצוב נפתח מוכן. "דילוג" משאיר עיצוב רגיל
  const startNew = () => {
    startFresh();
    openWizard();
  };
  document.getElementById('newDesign2').onclick = startNew;
  document.getElementById('emptyTrash').onclick = () => confirmThen({
    title: 'לרוקן את הפח?', text: 'כל העיצובים שבפח יימחקו לגמרי, ולא יהיה אפשר להחזיר אותם.', ok: 'לרוקן את הפח', danger: true,
  }, () => {
    removeFromCloud(designs.filter(d => d.deleted).map(d => d.id));
    designs = designs.filter(d => !d.deleted);
    refreshGallery('trash');
    toast('הפח רוקן');
  });
  document.getElementById('imageFile').onchange = e => {
    const files = [...e.target.files];
    e.target.value = '';
    const place = uploadPlace && currentView === 'edit';
    uploadPlace = false;
    if (files.length) addImageFiles(files, place);
  };
  document.getElementById('fontFile').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    const name = file.name.replace(/\.[^.]+$/, '');
    try {
      const data = await file.arrayBuffer();
      await addFontFace(name, data);
      await saveUploadedFont(name, data).catch(() => toast('הגופן נוסף, אבל השמירה שלו בענן לא הצליחה'));
      buildFields();
      if (currentView === 'settings') buildSettingsPage();
      toast(`הגופן "${name}" נוסף. אפשר לבחור אותו ברשימת הגופנים`);
    } catch (err) {
      toast('לא הצלחתי לקרוא את קובץ הגופן');
    }
    e.target.value = '';
  };

  setupAccount();
  await loadMyFonts();
  buildFields();
  render();
}

init();
