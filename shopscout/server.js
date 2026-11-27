// ShopScout server: serves the web page, runs searches across the shops,
// and runs the admin dashboard (/admin) and its API (/api/admin/...).
// Start with:  node server.js   then open http://localhost:8797
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseRequest, describeSize, hasSomethingToFind } from './lib/parse.js';
import { BLOCKED } from './shops/index.js';
import { activeShops, allShops, findShop, setEnabled, addCustomShop, removeCustomShop, cleanShopConfig, buildShop, customConfig, affiliateFor, setAffiliate, KINDS } from './shops/registry.js';
import { recordShopRun, shopHealth, forgetShop, logSearch, recentSearches, searchSummary, recordClick, clickSummary } from './lib/stats.js';
import * as auth from './lib/auth.js';
import { DATA_DIR } from './lib/store.js';

const PORT = +process.env.PORT || 8797;
const resultCache = new Map();
const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const CACHE_MS = 15 * 60 * 1000;
const SHOP_TIMEOUT_MS = +process.env.SHOP_TIMEOUT_MS || 20000;

auth.ensureAdmin();

const json = (res, code, obj, headers = {}) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(obj));
};

async function readBody(req, limit = 20_000) {
  if (!/application\/json/.test(req.headers['content-type'] || '')) throw Object.assign(new Error('Send JSON.'), { code: 415 });
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > limit) throw Object.assign(new Error('Too large.'), { code: 413 }); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw Object.assign(new Error('Bad JSON.'), { code: 400 }); }
}

// Run one shop for a request, using the 15-minute memory and recording its health.
async function runShop(shop, parsed, { test = false, useCache = true } = {}) {
  const key = `${shop.id}|${JSON.stringify({ ...parsed, raw: undefined, extras: undefined })}`;
  const hit = useCache && resultCache.get(key);
  if (hit && Date.now() - hit.t < CACHE_MS) return { ...hit.r, cached: true, ms: 0 };
  const s = Date.now();
  try {
    // a slow shop is skipped for this search rather than holding everyone up
    let timer;
    const tooSlow = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`too slow (over ${SHOP_TIMEOUT_MS / 1000} s)`)), SHOP_TIMEOUT_MS); });
    const r = await Promise.race([shop.search(parsed), tooSlow]).finally(() => clearTimeout(timer));
    const ms = Date.now() - s;
    resultCache.set(key, { t: Date.now(), r });
    recordShopRun(shop.id, { ok: true, ms, matches: r.cards.length, test });
    return { ...r, ms };
  } catch (e) {
    const ms = Date.now() - s;
    recordShopRun(shop.id, { ok: false, ms, error: e.message, test });
    throw Object.assign(e, { ms });
  }
}

function shopRow({ shop, enabled }, clicks = clickSummary()) {
  return {
    clicks: clicks.byShop[shop.id] || { week: 0, month: 0, total: 0, value: 0 },
    affiliate: affiliateFor(shop.id),
    id: shop.id, name: shop.name, domain: shop.domain, enabled,
    kind: shop.kind, kindLabel: KINDS[shop.kind] || shop.kind,
    sells: shop.sells || 'all', added: !!shop.added, browser: !!shop.browser,
    searchUrl: shop.searchUrlTemplate || null,
    config: shop.added ? customConfig(shop.id) : null,
    health: shopHealth(shop.id),
  };
}

// Admin-only: refuse local/private addresses so the "test a new shop" tool can't be pointed inside the network.
function publicAddress(u) {
  const h = new URL(u).hostname.toLowerCase();
  return !(h === 'localhost' || h.endsWith('.local') || h.endsWith('.localhost') || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(':'));
}

async function handleAdmin(req, res, url) {
  const ip = req.socket.remoteAddress || '';
  const path = url.pathname.replace(/^\/api\/admin/, '');

  if (path === '/login' && req.method === 'POST') {
    if (!auth.loginAllowed(ip)) return json(res, 429, { error: 'Too many wrong passwords. Try again in 5 minutes.' });
    const { password } = await readBody(req);
    if (!auth.checkPassword(password)) { auth.loginFailed(ip); return json(res, 401, { error: 'Wrong password.' }); }
    auth.loginSucceeded(ip);
    return json(res, 200, { ok: true }, { 'set-cookie': auth.sessionCookie(auth.newSession()) });
  }
  if (path === '/me') {
    return json(res, 200, { loggedIn: !!auth.sessionFrom(req), firstPasswordFile: existsSync(join(DATA_DIR, 'ADMIN-PASSWORD.txt')) });
  }

  const session = auth.sessionFrom(req);
  if (!session) return json(res, 401, { error: 'Please sign in.' });

  if (path === '/logout' && req.method === 'POST') {
    auth.endSession(session);
    return json(res, 200, { ok: true }, { 'set-cookie': auth.sessionCookie('0'.repeat(64), 0) });
  }
  if (path === '/password' && req.method === 'POST') {
    const { current, next } = await readBody(req);
    if (!auth.checkPassword(current)) return json(res, 400, { error: 'Your current password is wrong.' });
    if (typeof next !== 'string' || next.length < 10) return json(res, 400, { error: 'Use at least 10 characters for the new password.' });
    auth.setPassword(next);
    return json(res, 200, { ok: true, note: 'Password changed. Please sign in again.' });
  }
  if (path === '/overview') {
    const clicks = clickSummary();
    const rows = allShops().map(r => shopRow(r, clicks));
    const count = st => rows.filter(r => r.enabled && r.health.status === st).length;
    const topShops = rows.filter(r => r.clicks.week).sort((a, b) => b.clicks.week - a.clicks.week).slice(0, 8)
      .map(r => ({ name: r.name, n: r.clicks.week }));
    return json(res, 200, {
      clicks: { week: clicks.week, total: clicks.total, weekValue: clicks.weekValue, topShops },
      searches: searchSummary(),
      shops: { total: rows.length, enabled: rows.filter(r => r.enabled).length, working: count('working'), unreliable: count('unreliable'), failing: count('failing'), untested: count('unknown') },
      blocked: BLOCKED,
    });
  }
  if (path === '/shops' && req.method === 'GET') {
    const clicks = clickSummary();
    return json(res, 200, { shops: allShops().map(r => shopRow(r, clicks)), kinds: KINDS });
  }
  if (path === '/searches') return json(res, 200, { searches: recentSearches(Math.min(+url.searchParams.get('limit') || 50, 500)) });

  if (path === '/shops' && req.method === 'POST') {
    const body = await readBody(req);
    const { errors, config } = cleanShopConfig(body);
    if (!errors.length && !publicAddress(config.searchUrl)) errors.push('That address is not a public shop website.');
    if (errors.length) return json(res, 400, { error: errors.join(' ') });
    try { addCustomShop(config); } catch (e) { return json(res, 400, { error: e.message }); }
    return json(res, 200, { ok: true, id: config.id });
  }
  if (path === '/shops/test-new' && req.method === 'POST') {
    const body = await readBody(req);
    const { errors, config } = cleanShopConfig(body);
    if (!errors.length && !publicAddress(config.searchUrl)) errors.push('That address is not a public shop website.');
    if (errors.length) return json(res, 400, { error: errors.join(' ') });
    const parsed = parseRequest(body.q || 'black trousers');
    const s = Date.now();
    try {
      const r = await buildShop(config).search(parsed);
      return json(res, 200, { ms: Date.now() - s, looked: r.looked, rejected: r.rejected, cards: r.cards.slice(0, 8) });
    } catch (e) { return json(res, 200, { ms: Date.now() - s, error: e.message, cards: [] }); }
  }

  const m = path.match(/^\/shops\/([a-z0-9-]+)(\/(enable|test|affiliate))?$/);
  if (m) {
    const shop = findShop(m[1]);
    if (!shop) return json(res, 404, { error: 'No such shop.' });
    if (m[3] === 'affiliate' && req.method === 'POST') {
      const { template } = await readBody(req);
      try { return json(res, 200, { ok: true, affiliate: setAffiliate(shop.id, template) }); } catch (e) { return json(res, 400, { error: e.message }); }
    }
    if (m[3] === 'enable' && req.method === 'POST') {
      const { enabled } = await readBody(req);
      setEnabled(shop.id, !!enabled);
      return json(res, 200, { ok: true });
    }
    if (m[3] === 'test' && req.method === 'POST') {
      const body = await readBody(req);
      const parsed = parseRequest(body.q || 'black trousers');
      try {
        const r = await runShop(shop, parsed, { test: true, useCache: false });
        return json(res, 200, { ok: true, ms: r.ms, looked: r.looked, rejected: r.rejected, cards: r.cards.slice(0, 8), health: shopHealth(shop.id) });
      } catch (e) {
        return json(res, 200, { ok: false, ms: e.ms, error: e.message, cards: [], health: shopHealth(shop.id) });
      }
    }
    if (!m[2] && req.method === 'DELETE') {
      if (!shop.added) return json(res, 400, { error: 'Built-in shops can be switched off, not deleted.' });
      removeCustomShop(shop.id); forgetShop(shop.id);
      return json(res, 200, { ok: true });
    }
  }
  return json(res, 404, { error: 'Not found.' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname.startsWith('/api/admin/')) return await handleAdmin(req, res, url);

    // "View at shop" goes through here: count the click, then forward to the shop
    // (through the shop's affiliate link if one is set). Only forwards to that shop's own website.
    if (url.pathname === '/go') {
      const shop = findShop(url.searchParams.get('s') || '');
      let dest = null;
      try { dest = new URL(url.searchParams.get('u') || ''); } catch { /* bad link */ }
      const okHost = shop && dest && /^https?:$/.test(dest.protocol)
        && (dest.hostname === shop.domain || dest.hostname.endsWith('.' + shop.domain));
      if (!okHost) { res.writeHead(400, { 'content-type': 'text/plain' }); return res.end('That link is not for a ShopScout shop.'); }
      recordClick({ shop: shop.id, price: parseFloat(url.searchParams.get('p')) });
      const aff = affiliateFor(shop.id);
      res.writeHead(302, { location: aff ? aff.replace('{url}', encodeURIComponent(dest.href)) : dest.href, 'cache-control': 'no-store' });
      return res.end();
    }

    if (url.pathname === '/api/shops') {
      return json(res, 200, { shops: activeShops().map(s => ({ id: s.id, name: s.name, domain: s.domain })), blocked: BLOCKED });
    }

    if (url.pathname === '/api/search') {
      // Streams one line of JSON per event so results appear shop by shop.
      const q = (url.searchParams.get('q') || '').slice(0, 300);
      const parsed = parseRequest(q);
      res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' });
      const send = o => res.write(JSON.stringify(o) + '\n');
      send({ type: 'parsed', parsed });
      if (!hasSomethingToFind(parsed)) {
        send({ type: 'done', note: 'Tell me what you are looking for, e.g. "black trousers".' });
        return res.end();
      }
      const t0 = Date.now();
      let results = 0, shopsWithResults = 0, failed = 0;
      await Promise.all(activeShops().map(async shop => {
        if (shop.sells && parsed.gender && shop.sells !== parsed.gender) {
          send({ type: 'shop', shop: shop.id, name: shop.name, ok: true, skipped: shop.sells === 'men' ? 'menswear only' : 'womenswear only', ms: 0, cards: [] });
          return;
        }
        try {
          const r = await runShop(shop, parsed);
          results += r.cards.length; if (r.cards.length) shopsWithResults++;
          send({ type: 'shop', shop: shop.id, name: shop.name, ok: true, ms: r.ms, looked: r.looked, rejected: r.rejected, cards: r.cards });
        } catch (e) {
          failed++;
          send({ type: 'shop', shop: shop.id, name: shop.name, ok: false, ms: e.ms, error: e.message, cards: [] });
        }
      }));
      const ms = Date.now() - t0;
      send({ type: 'done', ms });
      res.end();
      logSearch({
        q, item: parsed.item || parsed.keyword, styles: parsed.styles, colour: parsed.colour, size: describeSize(parsed.size), gender: parsed.gender,
        maxPrice: parsed.maxPrice, results, shopsWithResults, failed, ms,
      });
      console.log(`[search] "${q}" ${ms}ms, ${results} results`);
      return;
    }

    // pages and files
    let p = normalize(decodeURIComponent(url.pathname)).replace(/^([\\/])+/, '');
    if (!p) p = 'index.html';
    if (p === 'admin' || p === 'admin\\' || p === 'admin/') p = 'admin.html';
    const file = join(ROOT, p);
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404); res.end('Not found');
    }
  } catch (e) {
    if (!res.headersSent) json(res, e.code && e.code >= 400 && e.code < 600 ? e.code : 500, { error: e.code ? e.message : 'Something went wrong.' });
    else res.end();
    if (!e.code) console.error(e);
  }
});

server.listen(PORT, () => console.log(`ShopScout running at http://localhost:${PORT}  (admin: /admin)`));
