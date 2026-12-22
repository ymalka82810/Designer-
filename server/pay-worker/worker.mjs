// שרת התשלומים (Cloudflare Worker): פותח תשלום ב-Grow, מוודא שהוא שולם, ורק אז רושם ב-Firestore שהסימן הוסר.
// האתר עצמו ציבורי ורץ בדפדפן, ולכן שום דבר שמגיע ממנו (מחיר, "שילמתי") לא נחשב להוכחה.
//
//   POST /checkout        מהאתר, עם הכניסה של המשתמש. מחזיר כתובת של דף תשלום
//   POST /confirm         מהאתר, אחרי חזרה מהתשלום: בדיקה חוזרת אם העדכון של Grow לא הגיע
//   POST /grow/<HOOK_SECRET>   העדכון של Grow אחרי תשלום
//
// העדכון של Grow מגיע בלי חתימה, ולכן לא סומכים על התוכן שלו: שואלים את Grow בחזרה (getPaymentProcessInfo)
// לפי מזהי התהליך ששמרנו בעצמנו. הגדרה ופריסה: README.md

import { PRODUCTS } from './products.mjs';

const YEAR = 365 * 864e5;

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

export default {
  async fetch(req, env) {
    const origin = new URL(env.SITE_URL).origin;
    const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'POST', Vary: 'Origin' };
    const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const { pathname } = new URL(req.url);
    try {
      if (req.method !== 'POST') throw new HttpError(404, 'not found');
      if (pathname === '/checkout') return reply(await checkout(req, env));
      if (pathname === '/confirm') return reply(await confirm(req, env));
      if (env.HOOK_SECRET && pathname === '/grow/' + env.HOOK_SECRET) return reply(await growUpdate(req, env));
      throw new HttpError(404, 'not found');
    } catch (e) {
      if (e instanceof HttpError) return reply({ error: e.message }, e.status);
      console.error(e);
      return reply({ error: 'server error' }, 500); // Grow שולח שוב עדכון שלא התקבל
    }
  },
};

// ---------- פתיחת תשלום ----------
async function checkout(req, env) {
  const user = await verifyUser(req, env);
  const { product, designId, openId, fullName, phone } = await req.json().catch(() => ({}));
  const item = Object.hasOwn(PRODUCTS, String(product)) ? PRODUCTS[product] : null;
  const okId = v => /^[\w-]{1,64}$/.test(String(v || ''));
  if (!item || !okId(designId) || !okId(openId)) throw new HttpError(400, 'bad request');
  if (!/^\S+( \S+)+$/.test(String(fullName || '')) || String(fullName).length > 80 || !/^05\d{8}$/.test(String(phone || ''))) throw new HttpError(400, 'bad name or phone');

  const id = crypto.randomUUID().replace(/-/g, '');
  const back = `${id}.${openId}`;
  const data = await grow(env, 'createPaymentProcess', {
    pageCode: env.GROW_PAGE_CODE, userId: env.GROW_USER_ID, sum: item.sum, chargeType: 1, description: item.description,
    successUrl: `${env.SITE_URL}?paid=${back}`, cancelUrl: `${env.SITE_URL}?unpaid=${back}`,
    notifyUrl: `${new URL(req.url).origin}/grow/${env.HOOK_SECRET}`,
    'pageField[fullName]': fullName, 'pageField[phone]': phone, cField1: id,
  });
  if (!data.url || !data.processId || !data.processToken) throw new Error('Grow: missing payment url');
  // ההזמנה נשמרת לפני שהמשתמש מקבל את הכתובת, כך שלא ייתכן תשלום בלי הזמנה
  await commit(env, [{ path: `orders/${id}`, exists: false, fields: {
    uid: user.uid, product, designId, sum: item.sum, status: 'pending', created: Date.now(),
    processId: String(data.processId), processToken: String(data.processToken) } }]);
  return { url: data.url };
}

async function confirm(req, env) {
  const user = await verifyUser(req, env);
  const { order } = await req.json().catch(() => ({}));
  return { status: await settle(env, order, user.uid) };
}

// ---------- העדכון של Grow ----------
async function growUpdate(req, env) {
  const f = await readFields(req);
  const status = await settle(env, f.cField1);
  if (status === 'paid') {
    // אישור קבלה: Grow מבקשים לקבל בחזרה את כל השדות. אם הוא נכשל התשלום תקף, והם פשוט ישלחו את העדכון שוב
    await grow(env, 'approveTransaction', { ...f, pageCode: env.GROW_PAGE_CODE }).catch(e => console.warn('approveTransaction', e.message));
  }
  return { status };
}

// העדכון מגיע כטופס. השדות יכולים להיות שטוחים, בסוגריים (data[sum]) או JSON, אז לוקחים את השם הפנימי של כל שדה
async function readFields(req) {
  const out = {};
  const walk = (key, v) => {
    if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) walk(k, x); return; }
    if (typeof v === 'string' && /^\s*[{[]/.test(v)) { try { return walk(key, JSON.parse(v)); } catch (e) {} }
    out[key] = v == null ? '' : String(v);
  };
  if ((req.headers.get('content-type') || '').includes('json')) walk('', await req.json().catch(() => ({})));
  else for (const [k, v] of await req.formData()) walk(k.match(/([^[\]]+)\]?$/)?.[1] || k, v);
  return out;
}

// ---------- אימות התשלום ורישום הזכות ----------
// אפשר לקרוא לה כמה פעמים על אותה הזמנה: הזכות נרשמת פעם אחת בלבד
async function settle(env, id, uid = null) {
  if (!/^[a-f0-9]{32}$/.test(String(id || ''))) return 'unknown';
  const first = await read(env, `orders/${id}`);
  if (!first || (uid && first.data.uid !== uid)) return 'unknown';
  if (first.data.status === 'paid') return 'paid';
  const o = first.data;
  const info = await grow(env, 'getPaymentProcessInfo', { pageCode: env.GROW_PAGE_CODE, processId: o.processId, processToken: o.processToken });
  const tx = Object.values(info.transactions || {}).find(t => String(t.statusCode) === '2' && Number(t.sum) >= o.sum);
  if (String(info.processId) !== o.processId || !tx) return 'pending';

  for (let i = 0; i < 5; i++) {
    const [order, ent] = await Promise.all([read(env, `orders/${id}`), read(env, `entitlements/${o.uid}`)]);
    if (order.data.status === 'paid') return 'paid';
    const now = Date.now();
    const right = o.product === 'year'
      ? { fields: { pass: Math.max(now, ent?.data.pass || 0) + YEAR }, mask: ['pass'] }
      : { fields: { designs: { [o.designId]: now } }, mask: [`designs.\`${o.designId}\``] };
    // שתי הכתיבות יחד, ורק אם אף אחד לא שינה בינתיים. אחרת קוראים שוב ומנסים מחדש
    const done = await commit(env, [
      { path: `orders/${id}`, updateTime: order.updateTime, fields: { status: 'paid', paidAt: now, transactionId: String(tx.transactionId || '') }, mask: ['status', 'paidAt', 'transactionId'] },
      { path: `entitlements/${o.uid}`, ...(ent ? { updateTime: ent.updateTime } : { exists: false }), ...right },
    ], true);
    if (done) return 'paid';
  }
  throw new Error('could not save the entitlement of order ' + id);
}

// ---------- Grow (Light API) ----------
// תמיד טופס ולא JSON, ותמיד HTTP 200: הצלחה או כישלון נמצאים בשדה status
async function grow(env, method, fields) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
  const res = await fetch(`${env.GROW_API}/${method}`, { method: 'POST', body: form });
  const out = await res.json();
  if (String(out.status) !== '1') throw new Error(`Grow ${method}: ${JSON.stringify(out.err)}`);
  return out.data || {};
}

// ---------- הכניסה של המשתמש (Firebase ID token) ----------
const b64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const b64url = v => btoa(String.fromCharCode(...(typeof v === 'string' ? new TextEncoder().encode(v) : new Uint8Array(v)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
let googleKeys = { until: 0, keys: [] };
async function verifyUser(req, env) {
  try {
    const [h, p, sig] = (req.headers.get('Authorization') || '').replace(/^Bearer /, '').split('.');
    const head = JSON.parse(new TextDecoder().decode(b64(h))), body = JSON.parse(new TextDecoder().decode(b64(p)));
    if (googleKeys.until < Date.now() || !googleKeys.keys.some(k => k.kid === head.kid)) {
      const res = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
      googleKeys = { until: Date.now() + 36e5, keys: (await res.json()).keys };
    }
    const jwk = googleKeys.keys.find(k => k.kid === head.kid);
    const key = await crypto.subtle.importKey('jwk', jwk, RSA, false, ['verify']);
    const now = Date.now() / 1000;
    const ok = head.alg === 'RS256' && await crypto.subtle.verify(RSA, key, b64(sig), new TextEncoder().encode(`${h}.${p}`))
      && body.aud === env.FIREBASE_PROJECT && body.iss === 'https://securetoken.google.com/' + env.FIREBASE_PROJECT
      && body.exp > now && body.iat <= now + 300 && body.sub;
    if (!ok) throw new Error('bad token');
    return { uid: body.sub };
  } catch (e) {
    throw new HttpError(401, 'sign in required');
  }
}

// ---------- Firestore (REST, עם מפתח השירות) ----------
let access = { until: 0, token: '' };
async function accessToken(env) {
  if (access.until > Date.now()) return access.token;
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT), now = Math.floor(Date.now() / 1000);
  const unsigned = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64url(JSON.stringify({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const key = await crypto.subtle.importKey('pkcs8', b64(sa.private_key.replace(/-----[^-]+-----|\s/g, '')), RSA, false, ['sign']);
  const assertion = unsigned + '.' + b64url(await crypto.subtle.sign(RSA, key, new TextEncoder().encode(unsigned)));
  const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
  const out = await res.json();
  if (!out.access_token) throw new Error('Firebase service account was rejected');
  access = { until: Date.now() + 50 * 6e4, token: out.access_token };
  return access.token;
}
const root = env => `projects/${env.FIREBASE_PROJECT}/databases/(default)/documents`;
const api = env => `${env.FIRESTORE_API || 'https://firestore.googleapis.com'}/v1/${root(env)}`;
const toValue = v => typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'object' ? { mapValue: { fields: toFields(v) } } : { stringValue: v };
const toFields = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toValue(v)]));
const fromValue = v => 'integerValue' in v ? Number(v.integerValue) : 'mapValue' in v ? fromFields(v.mapValue.fields) : v.stringValue;
const fromFields = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, fromValue(v)]));

async function read(env, path) {
  const res = await fetch(`${api(env)}/${path}`, { headers: { Authorization: 'Bearer ' + await accessToken(env) } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore read ${res.status}`);
  const doc = await res.json();
  return { data: fromFields(doc.fields), updateTime: doc.updateTime };
}
// כותב הכל יחד או כלום. עם mayConflict מחזיר false אם המסמך השתנה מאז שקראנו אותו
async function commit(env, writes, mayConflict = false) {
  const body = { writes: writes.map(w => ({
    update: { name: `${root(env)}/${w.path}`, fields: toFields(w.fields) },
    ...(w.mask ? { updateMask: { fieldPaths: w.mask } } : {}),
    currentDocument: w.updateTime ? { updateTime: w.updateTime } : { exists: w.exists },
  })) };
  const res = await fetch(`${api(env)}:commit`, { method: 'POST', headers: { Authorization: 'Bearer ' + await accessToken(env), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (res.ok) return true;
  const err = (await res.json().catch(() => ({}))).error || {};
  if (mayConflict && ['FAILED_PRECONDITION', 'ABORTED', 'ALREADY_EXISTS'].includes(err.status)) return false;
  throw new Error(`Firestore commit ${res.status} ${err.status || ''}`);
}
