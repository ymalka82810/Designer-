// רשימת הגופנים באתר.
// כדי להוסיף גופן קבוע (למשל גופן שעיצבתם): שמים את הקובץ בתיקייה fonts/
// ומוסיפים שורה לרשימה MY_FONTS למטה. סוגי קבצים: woff2, woff, ttf, otf.
//
// אפשר גם לטעון גופן ישירות מהאתר (כפתור "הוספת גופן"). גופן כזה נשמר רק בדפדפן הזה.

const BUILTIN_FONTS = [
  { name: 'Heebo', label: 'היבו (פשוט ונקי)' },
  { name: 'Frank Ruhl Libre', label: 'פרנק רוהל (קלאסי)' },
  { name: 'Suez One', label: 'סואץ (כותרות)' },
  { name: 'Amatic SC', label: 'אמטיק (כתב יד)' },
  { name: 'Bellefair', label: 'בלפייר (חגיגי ודק)' },
  { name: 'David Libre', label: 'דוד (מכובד)' },
];

// גופנים מקוריים שעוצבו במיוחד לאתר (עברית, אנגלית ומספרים).
// נוצרים מהסקריפט tools/fontgen.py; כדי לשנות אות עורכים את tools/glyphs.py ומריצים שוב.
const SITE_FONTS = [
  { name: 'Silsul Site', label: 'סלסול (מסולסל)', file: 'fonts/site-silsul.woff2' },
  { name: 'Chod Site', label: 'חוד (מחודד)', file: 'fonts/site-chod.woff2' },
  { name: 'Kulmus Site', label: 'קולמוס (כתב סופר)', file: 'fonts/site-kulmus.woff2' },
  { name: 'Igul Site', label: 'עיגול (עגול ורך)', file: 'fonts/site-igul.woff2' },
];
for (const f of SITE_FONTS) {
  BUILTIN_FONTS.push({ name: f.name, label: f.label });
  // נטען רק כשמשתמשים בגופן (document.fonts.load)
  try { document.fonts.add(new FontFace(f.name, `url("${f.file}")`)); } catch (e) {}
}

const MY_FONTS = [
  // { name: 'הגופן שלנו', file: 'fonts/our-font.woff2' },
];
