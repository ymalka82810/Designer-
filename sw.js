// עבודה בלי אינטרנט: קודם מנסים להביא מהרשת (כך תמיד מקבלים את הגרסה החדשה),
// ואם אין רשת, משתמשים בעותק השמור.
const CACHE = 'card-studio';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', 'index.html', 'manifest.webmanifest', 'icons/icon.svg'])).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  // כלי הסרת הרקע (44MB) נשמר כבר בזיכרון של הספרייה עצמה. לא שומרים עותק שני
  if (url.pathname.includes('/models/')) return;
  // no-cache: תמיד בודקים מול השרת אם הקובץ השתנה, כדי שלא יתערבבו קבצים ישנים וחדשים
  const fresh = req.mode === 'navigate'
    ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
    : fetch(req, { cache: 'no-cache' });
  e.respondWith(
    fresh
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => keep(c, req, copy)); }
        return res;
      })
      .catch(() => caches.match(req).then(r => r || caches.match(req, { ignoreSearch: true })).then(r => r || caches.match('./')))
  );
});

// כל עדכון של האתר מקבל ?v= חדש. שומרים רק את העותק האחרון של כל קובץ, כדי שהעותקים הישנים לא יצטברו בטלפון
async function keep(cache, req, res) {
  const url = new URL(req.url);
  if (url.search) {
    for (const k of await cache.keys()) {
      const u = new URL(k.url);
      if (u.pathname === url.pathname && u.search !== url.search) await cache.delete(k);
    }
  }
  await cache.put(req, res);
}
