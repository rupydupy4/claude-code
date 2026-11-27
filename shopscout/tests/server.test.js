// Starts a real ShopScout server on a spare port with its own empty data folder
// (no background browser, no shop searches) and checks the admin and click-link behaviour.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DATA = mkdtempSync(join(tmpdir(), 'shopscout-test-'));
const PORT = 18000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
let proc;

before(async () => {
  proc = spawn(process.execPath, [join(ROOT, 'server.js')], {
    env: { ...process.env, PORT: String(PORT), SHOPSCOUT_DATA: DATA, SHOPSCOUT_NO_BROWSER: '1', SHOPSCOUT_NO_BACKGROUND: '1' }, stdio: 'pipe',
  });
  for (let i = 0; i < 50; i++) {
    try { await fetch(BASE + '/api/shops'); return; } catch { await new Promise(r => setTimeout(r, 100)); }
  }
  throw new Error('server did not start');
});
after(() => { proc?.kill(); rmSync(DATA, { recursive: true, force: true }); });

const post = (path, body, cookie) => fetch(BASE + path, {
  method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body),
});
const firstPassword = () => readFileSync(join(DATA, 'ADMIN-PASSWORD.txt'), 'utf8').trim().split('\n').pop().trim();

test('pages are served', async () => {
  assert.equal((await fetch(BASE + '/')).status, 200);
  assert.equal((await fetch(BASE + '/admin')).status, 200);
  assert.equal((await fetch(BASE + '/../server.js')).status !== 200, true);
});

test('admin data needs signing in', async () => {
  assert.equal((await fetch(BASE + '/api/admin/overview')).status, 401);
  assert.equal((await post('/api/admin/shops/mands/enable', { enabled: false })).status, 401);
  assert.equal((await post('/api/admin/login', { password: 'wrong' })).status, 401);
});

test('sign in, switch a shop off and on, set an affiliate link', async () => {
  const res = await post('/api/admin/login', { password: firstPassword() });
  assert.equal(res.status, 200);
  const cookie = res.headers.get('set-cookie').split(';')[0];
  assert.match(res.headers.get('set-cookie'), /HttpOnly/);

  const ov = await (await fetch(BASE + '/api/admin/overview', { headers: { cookie } })).json();
  assert.ok(ov.shops.total > 10);

  await post('/api/admin/shops/mands/enable', { enabled: false }, cookie);
  let shops = (await (await fetch(BASE + '/api/shops')).json()).shops.map(s => s.id);
  assert.ok(!shops.includes('mands'));
  await post('/api/admin/shops/mands/enable', { enabled: true }, cookie);
  shops = (await (await fetch(BASE + '/api/shops')).json()).shops.map(s => s.id);
  assert.ok(shops.includes('mands'));

  assert.equal((await post('/api/admin/shops/mands/affiliate', { template: 'http://bad.example/?u={url}' }, cookie)).status, 400);
  assert.equal((await post('/api/admin/shops/mands/affiliate', { template: 'https://aff.example/c?ued={url}' }, cookie)).status, 200);
  const r = await fetch(`${BASE}/go?s=mands&p=28&u=${encodeURIComponent('https://www.marksandspencer.com/p/abc')}`, { redirect: 'manual' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), 'https://aff.example/c?ued=' + encodeURIComponent('https://www.marksandspencer.com/p/abc'));
  await post('/api/admin/shops/mands/affiliate', { template: '' }, cookie);

  const ov2 = await (await fetch(BASE + '/api/admin/overview', { headers: { cookie } })).json();
  assert.equal(ov2.clicks.week, 1);
});

test('click links only forward to the shop they belong to', async () => {
  const ok = await fetch(`${BASE}/go?s=mands&u=${encodeURIComponent('https://www.marksandspencer.com/p/x')}`, { redirect: 'manual' });
  assert.equal(ok.status, 302);
  assert.equal(ok.headers.get('location'), 'https://www.marksandspencer.com/p/x');
  const evil = await fetch(`${BASE}/go?s=mands&u=${encodeURIComponent('https://evil.example/phish')}`, { redirect: 'manual' });
  assert.equal(evil.status, 400);
  const sneaky = await fetch(`${BASE}/go?s=mands&u=${encodeURIComponent('https://marksandspencer.com.evil.example/')}`, { redirect: 'manual' });
  assert.equal(sneaky.status, 400);
  const js = await fetch(`${BASE}/go?s=mands&u=${encodeURIComponent('javascript:alert(1)')}`, { redirect: 'manual' });
  assert.equal(js.status, 400);
});

test('security headers and health check', async () => {
  const r = await fetch(BASE + '/');
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  const h = await (await fetch(BASE + '/healthz')).json();
  assert.equal(h.ok, true);
  for (const page of ['/account', '/privacy', '/terms', '/sw.js']) assert.equal((await fetch(BASE + page)).status, 200, page);
  assert.equal((await fetch(BASE + '/toString')).status, 404);
});

test('shopper accounts over the API', async () => {
  assert.equal((await fetch(BASE + '/api/account/saved')).status, 401);
  const bad = await post('/api/account/signup', { email: 'x', password: 'longenough' });
  assert.equal(bad.status, 400);
  const res = await post('/api/account/signup', { email: 'test@example.com', password: 'longenough' });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('set-cookie'), /ss_user=[a-f0-9]{64}; HttpOnly/);
  const cookie = res.headers.get('set-cookie').split(';')[0];
  const me = await (await fetch(BASE + '/api/account/me', { headers: { cookie } })).json();
  assert.equal(me.signedIn, true);
  assert.ok(me.pushKey.length > 40);

  assert.equal((await post('/api/account/saved', { q: 'black trousers 38 waist', seen: ['https://a.example/1'] }, cookie)).status, 200);
  await post('/api/account/saved/import', { items: [{ q: 'navy chinos' }, { q: 'black trousers 38 waist' }] }, cookie);
  const { saved } = await (await fetch(BASE + '/api/account/saved', { headers: { cookie } })).json();
  assert.deepEqual(saved.map(s => s.q).sort(), ['black trousers 38 waist', 'navy chinos']);

  const exp = await fetch(BASE + '/api/account/export', { headers: { cookie } });
  assert.match(exp.headers.get('content-disposition'), /attachment/);
  const data = await exp.json();
  assert.equal(data.email, 'test@example.com');
  assert.ok(!JSON.stringify(data).includes('salt'));

  // wrong password can't delete; right one can, and signs out
  const delBad = await fetch(BASE + '/api/account', { method: 'DELETE', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ password: 'nope' }) });
  assert.equal(delBad.status, 400);
  const del = await fetch(BASE + '/api/account', { method: 'DELETE', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ password: 'longenough' }) });
  assert.equal(del.status, 200);
  assert.equal((await fetch(BASE + '/api/account/saved', { headers: { cookie } })).status, 401);
});

test('sign-ins survive a restart (sessions are saved)', async () => {
  const cookie = (await post('/api/admin/login', { password: firstPassword() })).headers.get('set-cookie').split(';')[0];
  proc.kill();
  await new Promise(r => setTimeout(r, 300));
  proc = spawn(process.execPath, [join(ROOT, 'server.js')], {
    env: { ...process.env, PORT: String(PORT), SHOPSCOUT_DATA: DATA, SHOPSCOUT_NO_BROWSER: '1', SHOPSCOUT_NO_BACKGROUND: '1' }, stdio: 'pipe',
  });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/healthz'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
  assert.equal((await fetch(BASE + '/api/admin/overview', { headers: { cookie } })).status, 200);
});

test('adding a shop is checked', async () => {
  const cookie = (await post('/api/admin/login', { password: firstPassword() })).headers.get('set-cookie').split(';')[0];
  const bad = await post('/api/admin/shops', { name: 'X', kind: 'page', searchUrl: 'https://shop.example/search', productLink: '/p/' }, cookie);
  assert.equal(bad.status, 400); // no {q}
  const local = await post('/api/admin/shops', { name: 'X', kind: 'page', searchUrl: 'http://localhost/search?q={q}', productLink: '/p/' }, cookie);
  assert.equal(local.status, 400); // not a public address
  const good = await post('/api/admin/shops', { name: 'Example', kind: 'page', searchUrl: 'https://www.example-shop.co.uk/search?q={q}', productLink: '^/p/' }, cookie);
  assert.equal(good.status, 200);
  const { id } = await good.json();
  const list = (await (await fetch(BASE + '/api/shops')).json()).shops.map(s => s.id);
  assert.ok(list.includes(id));
  assert.equal((await fetch(`${BASE}/api/admin/shops/${id}`, { method: 'DELETE', headers: { cookie } })).status, 200);
});
