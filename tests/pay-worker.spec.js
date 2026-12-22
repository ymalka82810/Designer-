// שרת התשלומים (server/pay-worker) מול Google, Firestore ו-Grow מדומים, בלי דפדפן ובלי רשת.
const { test, expect } = require('@playwright/test');
const path = require('path');
const { pathToFileURL } = require('url');
const { webcrypto: { subtle } } = require('crypto');

test.beforeEach(({ isMobile }) => test.skip(isMobile, 'אין כאן דפדפן, מספיק פעם אחת'));
const load = f => import(pathToFileURL(path.join(__dirname, '../server/pay-worker', f)).href);
const RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) };
const enc = v => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const realFetch = globalThis.fetch;
let keys, kid;
test.beforeAll(async () => { keys = await subtle.generateKey(RSA, true, ['sign', 'verify']); kid = 'k' + Math.random(); });
test.afterEach(() => { globalThis.fetch = realFetch; });

// עולם מדומה: מסמכי Firestore עם updateTime ותנאים, ותהליכי תשלום ב-Grow
async function world() {
  const docs = new Map(), calls = [], processes = {};
  let clock = 0;
  const pem = `-----BEGIN PRIVATE KEY-----\n${Buffer.from(await subtle.exportKey('pkcs8', keys.privateKey)).toString('base64')}\n-----END PRIVATE KEY-----\n`;
  const env = { SITE_URL: 'https://site.example/app/', FIREBASE_PROJECT: 'demo', GROW_API: 'https://grow.example/api', GROW_USER_ID: 'u', GROW_PAGE_CODE: 'p',
    HOOK_SECRET: 'hook', FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'a@b', private_key: pem }) };
  globalThis.fetch = async (url, opt = {}) => {
    url = String(url);
    if (url.includes('/jwk/')) return json({ keys: [{ ...(await subtle.exportKey('jwk', keys.publicKey)), kid }] });
    if (url.includes('oauth2')) return json({ access_token: 't' });
    if (url.startsWith(env.GROW_API)) {
      const method = url.split('/').pop(), f = Object.fromEntries(opt.body);
      calls.push({ method, f });
      if (method === 'createPaymentProcess') {
        const id = String(100 + Object.keys(processes).length);
        processes[id] = { sum: f.sum, paid: false };
        return json({ status: 1, err: '', data: { processId: id, processToken: 'tok' + id, url: 'https://pay.example/' + id } });
      }
      if (method === 'getPaymentProcessInfo') {
        const p = processes[f.processId];
        return json({ status: '1', err: '', data: { processId: f.processId, transactions: p.paid ? [{ statusCode: '2', sum: p.sum, transactionId: '7' }] : [] } });
      }
      return json({ status: 1, err: '', data: '' });
    }
    const docPath = url.split('/documents')[1];
    if (docPath !== ':commit') { const d = docs.get(docPath.slice(1)); return d ? json(d) : json({}, 404); }
    const { writes } = JSON.parse(opt.body);
    const name = w => w.update.name.split('/documents/')[1];
    for (const w of writes) {
      const cur = docs.get(name(w)), c = w.currentDocument;
      if (c.updateTime ? !cur || cur.updateTime !== c.updateTime : !!cur !== c.exists) return json({ error: { status: 'FAILED_PRECONDITION' } }, 400);
    }
    for (const w of writes) {
      const fields = structuredClone(docs.get(name(w))?.fields || {});
      for (const [k, v] of Object.entries(w.update.fields)) {
        if (v.mapValue && fields[k]) Object.assign(fields[k].mapValue.fields, v.mapValue.fields); else fields[k] = v;
      }
      docs.set(name(w), { fields, updateTime: 't' + ++clock });
    }
    return json({});
  };
  const token = async (over = {}) => {
    const now = Math.floor(Date.now() / 1000);
    const body = enc({ alg: 'RS256', kid }) + '.' + enc({ sub: 'uid1', aud: 'demo', iss: 'https://securetoken.google.com/demo', iat: now, exp: now + 3600, ...over });
    return body + '.' + Buffer.from(await subtle.sign(RSA, keys.privateKey, Buffer.from(body))).toString('base64url');
  };
  const worker = (await load('worker.mjs')).default;
  const send = async (p, body, auth) => {
    const res = await worker.fetch(new Request('https://w.example' + p, { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body), headers: auth ? { Authorization: 'Bearer ' + auth } : {} }), env);
    return { code: res.status, ...(await res.json()) };
  };
  return { docs, calls, processes, token, send };
}
const buyer = { designId: 'd1', openId: 'd1', fullName: 'רות כהן', phone: '0501234567' };
const callback = (order, extra = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ status: '1', 'data[statusCode]': '2', 'data[transactionId]': '7', 'data[transactionToken]': 'tt', 'data[customFields][cField1]': order, ...extra })) f.append(k, v);
  return f;
};

test('תשלום על עיצוב: נרשם רק אחרי ש-Grow מאשרים, ופעם אחת בלבד', async () => {
  const w = await world(), t = await w.token();
  const { url, code } = await w.send('/checkout', { ...buyer, product: 'design', sum: 1 }, t);
  expect([code, url]).toEqual([200, 'https://pay.example/100']);
  const made = w.calls[0].f;
  expect(made.sum).toBe('29'); // המחיר מהשרת, לא מהדפדפן
  const order = made.cField1;
  expect(made.successUrl).toBe(`https://site.example/app/?paid=${order}.d1`);
  // עדכון מזויף: כתוב בו "שולם", אבל Grow לא מכירים תשלום כזה
  expect((await w.send('/grow/hook', callback(order))).status).toBe('pending');
  expect(w.docs.has('entitlements/uid1')).toBe(false);
  w.processes['100'].paid = true;
  // כמה עדכונים במקביל
  const all = await Promise.all([1, 2, 3].map(() => w.send('/grow/hook', callback(order))));
  expect(all.map(r => r.status)).toEqual(['paid', 'paid', 'paid']);
  expect(Object.keys(w.docs.get('entitlements/uid1').fields.designs.mapValue.fields)).toEqual(['d1']);
  const ok = w.calls.find(c => c.method === 'approveTransaction').f;
  expect(ok).toMatchObject({ pageCode: 'p', transactionId: '7', transactionToken: 'tt', statusCode: '2' });
});

test('מנוי שנתי מתארך, ולא מוחק עיצובים ששולמו', async () => {
  const w = await world(), t = await w.token();
  for (const [i, product] of ['design', 'year', 'year'].entries()) {
    await w.send('/checkout', { ...buyer, product }, t);
    w.processes[100 + i].paid = true;
    const order = w.calls.filter(c => c.method === 'createPaymentProcess')[i].f.cField1;
    expect((await w.send('/confirm', { order }, t)).status).toBe('paid');
    expect((await w.send('/confirm', { order }, t)).status).toBe('paid');
  }
  const f = w.docs.get('entitlements/uid1').fields;
  expect(Object.keys(f.designs.mapValue.fields)).toEqual(['d1']);
  expect(Math.round((Number(f.pass.integerValue) - Date.now()) / 864e5)).toBe(730);
});

test('סכום נמוך מהמחיר, הזמנה של מישהו אחר וכניסה לא תקינה נדחים', async () => {
  const w = await world(), t = await w.token();
  await w.send('/checkout', { ...buyer, product: 'design' }, t);
  const order = w.calls[0].f.cField1;
  w.processes['100'] = { sum: '1', paid: true };
  expect((await w.send('/confirm', { order }, t)).status).toBe('pending');
  w.processes['100'].sum = '29';
  expect((await w.send('/confirm', { order }, await w.token({ sub: 'uid2' }))).status).toBe('unknown');
  expect((await w.send('/checkout', { ...buyer, product: 'design' })).code).toBe(401);
  for (const bad of [{ aud: 'other' }, { iss: 'x' }, { exp: 1 }]) expect((await w.send('/checkout', { ...buyer, product: 'design' }, await w.token(bad))).code).toBe(401);
  const forged = t.split('.'); forged[1] = enc({ ...JSON.parse(Buffer.from(forged[1], 'base64url')), sub: 'uid2' });
  expect((await w.send('/confirm', { order }, forged.join('.'))).code).toBe(401);
  for (const bad of [{ product: 'free' }, { product: 'toString' }, { designId: 'a/b' }, { fullName: 'רות' }, { phone: '123' }])
    expect((await w.send('/checkout', { ...buyer, product: 'design', ...bad }, t)).code).toBe(400);
  expect((await w.send('/grow/wrong', callback(order))).code).toBe(404);
  expect(w.docs.has('entitlements/uid1')).toBe(false);
});

test('המחירים באתר זהים למחירים שהשרת גובה', async () => {
  const { PRODUCTS } = await load('products.mjs');
  const src = require('fs').readFileSync(path.join(__dirname, '../js/pay-config.js'), 'utf8');
  const window = {};
  new Function('window', src)(window);
  expect(window.PAY_CONFIG.prices).toEqual(Object.fromEntries(Object.entries(PRODUCTS).map(([k, v]) => [k, v.sum])));
});
