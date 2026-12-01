// ShopScout server: the shopper app, accounts and alerts, the admin dashboard (/admin) and their APIs.
// Start with:  node server.js   then open http://localhost:8797
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseRequest, describeSize, hasSomethingToFind, withCountry } from './lib/parse.js';
import { COUNTRIES, validCountry, shopSells, shopCountries } from './lib/countries.js';
import { BLOCKED } from './shops/index.js';
import {
  activeShops, allShops, findShop, setEnabled, addCustomShop, removeCustomShop, cleanShopConfig, buildShop, customConfig,
  affiliateFor, setAffiliate, KINDS, addFeed, refreshFeed, removeFeed, feedInfo, startFeedRefresh,
} from './shops/registry.js';
import { shopHealth, forgetShop, logSearch, recentSearches, searchSummary, recordClick, clickSummary } from './lib/stats.js';
import { runShop, searchAll } from './lib/searcher.js';
import * as auth from './lib/auth.js';
import * as sessions from './lib/sessions.js';
import * as users from './lib/users.js';
import { pushPublicKey, sendPush, startAlerts, alertState, checkSaved } from './lib/alerts.js';
import { startHealthChecks, checkAllShops, healthState } from './lib/healthcheck.js';
import { DATA_DIR } from './lib/store.js';
import * as google from './lib/google.js';

const PORT = +process.env.PORT || 8797;
const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
const PAGES = { '': 'index.html', admin: 'admin.html', account: 'account.html', privacy: 'privacy.html', terms: 'terms.html' };
const USER_COOKIE = 'ss_user';
const USER_SESSION_MS = 30 * 24 * 3600 * 1000;
const SEARCH_LIMIT = +process.env.SEARCH_LIMIT || 30;   // searches per person per 10 minutes

auth.ensureAdmin();

/* ---------- helpers ---------- */
const json = (res, code, obj, headers = {}) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(obj));
};
const fail = (code, message) => Object.assign(new Error(message), { code });

async function readBody(req, limit = 20_000) {
  if (!/application\/json/.test(req.headers['content-type'] || '')) throw fail(415, 'Send JSON.');
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > limit) throw fail(413, 'Too large.'); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw fail(400, 'Bad JSON.'); }
}

// Behind a hosting provider's proxy, the real address is in x-forwarded-for (only trusted when told to).
function clientIp(req) {
  if (process.env.TRUST_PROXY === '1') {
    const f = (req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (f) return f;
  }
  return req.socket.remoteAddress || '';
}

// Simple per-person rate limit: `limit` actions per `windowMs`.
const buckets = new Map();
function allowed(key, limit, windowMs) {
  const now = Date.now();
  const b = buckets.get(key) || { n: 0, reset: now + windowMs };
  if (now > b.reset) { b.n = 0; b.reset = now + windowMs; }
  b.n++;
  buckets.set(key, b);
  if (buckets.size > 20000) buckets.delete(buckets.keys().next().value);
  return b.n <= limit;
}

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  'content-security-policy': "default-src 'self'; img-src 'self' https: data:; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

function userFrom(req) {
  const t = sessions.cookieValue(req, USER_COOKIE);
  const s = sessions.get('user', t);
  const u = s && users.getUser(s.uid);
  return u ? { user: u, token: t } : null;
}

function shopRow({ shop, enabled }, clicks = clickSummary()) {
  return {
    clicks: clicks.byShop[shop.id] || { week: 0, month: 0, total: 0, value: 0 },
    affiliate: affiliateFor(shop.id),
    id: shop.id, name: shop.name, domain: shop.domain, enabled,
    kind: shop.kind, kindLabel: KINDS[shop.kind] || shop.kind,
    sells: shop.sells || 'all', countries: shopCountries(shop), added: !!shop.added, browser: !!shop.browser, feed: shop.feed ? feedInfo(shop.id) : null,
    searchUrl: shop.searchUrlTemplate || null,
    config: shop.added && !shop.feed ? customConfig(shop.id) : null,
    health: shopHealth(shop.id),
  };
}

// Admin-only: refuse local/private addresses so the "test a new shop" tool can't be pointed inside the network.
function publicAddress(u) {
  const h = new URL(u).hostname.toLowerCase();
  return !(h === 'localhost' || h.endsWith('.local') || h.endsWith('.localhost') || h.endsWith('.internal') || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(':'));
}

/* ---------- admin API ---------- */
async function handleAdmin(req, res, url) {
  const ip = clientIp(req);
  const path = url.pathname.replace(/^\/api\/admin/, '');

  if (path === '/login' && req.method === 'POST') {
    if (!auth.loginAllowed('admin|' + ip)) return json(res, 429, { error: 'Too many wrong passwords. Try again in 5 minutes.' });
    const { password } = await readBody(req);
    if (!auth.checkPassword(password)) { auth.loginFailed('admin|' + ip); return json(res, 401, { error: 'Wrong password.' }); }
    auth.loginSucceeded('admin|' + ip);
    return json(res, 200, { ok: true }, { 'set-cookie': auth.sessionCookie(req, auth.newSession()) });
  }
  if (path === '/me') {
    return json(res, 200, { loggedIn: !!auth.sessionFrom(req), firstPasswordFile: existsSync(join(DATA_DIR, 'ADMIN-PASSWORD.txt')) });
  }

  const session = auth.sessionFrom(req);
  if (!session) return json(res, 401, { error: 'Please sign in.' });

  if (path === '/logout' && req.method === 'POST') {
    auth.endSession(session);
    return json(res, 200, { ok: true }, { 'set-cookie': auth.sessionCookie(req, '0'.repeat(64), 0) });
  }
  if (path === '/password' && req.method === 'POST') {
    const { current, next } = await readBody(req);
    if (!auth.checkPassword(current)) return json(res, 400, { error: 'Your current password is wrong.' });
    if (typeof next !== 'string' || next.length < 10) return json(res, 400, { error: 'Use at least 10 characters for the new password.' });
    auth.setPassword(next);
    return json(res, 200, { ok: true, note: 'Password changed. Please sign in again.' });
  }
  // Sign in with Google settings. The secret is never sent back to the browser.
  if (path === '/google' && req.method === 'GET') {
    const c = google.googleConfig();
    return json(res, 200, { enabled: c.enabled, clientId: c.clientId, hasSecret: !!c.clientSecret, fromEnv: c.fromEnv, redirectUri: google.redirectUri(req), usableHere: google.googleUsableHere(req), users: users.googleCount() });
  }
  if (path === '/google' && req.method === 'POST') {
    if (google.googleConfig().fromEnv) return json(res, 400, { error: 'Google sign-in is set by the server\'s settings (GOOGLE_CLIENT_ID), so it can\'t be changed here.' });
    try { google.saveGoogleConfig(await readBody(req)); } catch (e) { return json(res, 400, { error: e.message }); }
    return json(res, 200, { ok: true, enabled: google.googleConfig().enabled });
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
      failingShops: rows.filter(r => r.enabled && r.health.status === 'failing').map(r => ({ name: r.name, error: r.health.lastError })),
      accounts: { users: users.userCount(), savedSearches: users.savedCount() },
      alerts: alertState(),
      healthcheck: healthState(),
      blocked: BLOCKED,
    });
  }
  if (path === '/healthcheck' && req.method === 'POST') {
    checkAllShops().catch(() => {});
    return json(res, 200, { ok: true, note: 'Checking every shop now; this takes a minute or two.' });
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
    const parsed = withCountry(parseRequest(body.q || 'black trousers'), 'GB');
    const s = Date.now();
    try {
      const r = await buildShop(config).search(parsed);
      return json(res, 200, { ms: Date.now() - s, looked: r.looked, rejected: r.rejected, cards: r.cards.slice(0, 8) });
    } catch (e) { return json(res, 200, { ms: Date.now() - s, error: e.message, cards: [] }); }
  }

  // affiliate product feeds
  if (path === '/feeds' && req.method === 'POST') {
    const body = await readBody(req, 50_000);
    if (body.url) { try { if (!publicAddress(body.url)) throw 0; } catch { return json(res, 400, { error: 'That is not a public feed address.' }); } }
    try {
      const f = await addFeed({ name: body.name, url: body.url, sells: body.sells });
      return json(res, 200, { ok: true, id: f.id, name: f.name, count: f.count, domain: f.domain, affiliate: !!affiliateFor(f.id) });
    } catch (e) { return json(res, 400, { error: e.message }); }
  }
  const fm = path.match(/^\/feeds\/([a-z0-9-]+)\/refresh$/);
  if (fm && req.method === 'POST') {
    const f = await refreshFeed(fm[1]);
    return f ? json(res, 200, { ok: !f.error, error: f.error || null, count: f.count }) : json(res, 404, { error: 'No such feed.' });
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
      const parsed = withCountry(parseRequest(body.q || 'black trousers'), validCountry(body.country) && shopSells(shop, body.country) ? body.country : shopCountries(shop)[0]);
      try {
        const r = await runShop(shop, parsed, { test: true, useCache: false });
        return json(res, 200, { ok: true, ms: r.ms, looked: r.looked, rejected: r.rejected, cards: r.cards.slice(0, 8), health: shopHealth(shop.id) });
      } catch (e) {
        return json(res, 200, { ok: false, ms: e.ms, error: e.message, cards: [], health: shopHealth(shop.id) });
      }
    }
    if (!m[2] && req.method === 'DELETE') {
      if (!shop.added) return json(res, 400, { error: 'Built-in shops can be switched off, not deleted.' });
      if (shop.feed) removeFeed(shop.id); else removeCustomShop(shop.id);
      forgetShop(shop.id);
      return json(res, 200, { ok: true });
    }
  }
  return json(res, 404, { error: 'Not found.' });
}

/* ---------- shopper accounts, saved searches, alerts ---------- */
async function handleAccount(req, res, url) {
  const ip = clientIp(req);
  const path = url.pathname.replace(/^\/api\/account/, '') || '/';
  const signIn = u => json(res, 200, { ok: true, user: users.publicUser(u) }, { 'set-cookie': sessions.cookie(req, USER_COOKIE, sessions.create('user', u.id, USER_SESSION_MS), USER_SESSION_MS) });

  if (path === '/signup' && req.method === 'POST') {
    if (!allowed('signup|' + ip, 10, 3600 * 1000)) return json(res, 429, { error: 'Too many new accounts from here. Try again later.' });
    const { email, password } = await readBody(req);
    try { return signIn(users.createUser(email, password)); } catch (e) { return json(res, 400, { error: e.message }); }
  }
  if (path === '/login' && req.method === 'POST') {
    if (!auth.loginAllowed('user|' + ip)) return json(res, 429, { error: 'Too many wrong passwords. Try again in 5 minutes.' });
    const { email, password } = await readBody(req);
    const u = users.checkLogin(email, password);
    if (!u) { auth.loginFailed('user|' + ip); return json(res, 401, { error: 'That email and password don\'t match an account.' }); }
    auth.loginSucceeded('user|' + ip);
    return signIn(u);
  }
  const me = userFrom(req);
  if (path === '/me') {
    return json(res, 200, {
      signedIn: !!me, user: me ? users.publicUser(me.user) : null, pushKey: pushPublicKey(), alertHours: alertState().everyHours,
      // the Google button only shows when it's set up and Google will accept this address
      google: google.googleConfig().enabled && google.googleUsableHere(req),
    });
  }
  if (!me) return json(res, 401, { error: 'Please sign in.' });
  const uid = me.user.id;

  if (path === '/logout' && req.method === 'POST') {
    sessions.end(me.token);
    return json(res, 200, { ok: true }, { 'set-cookie': sessions.cookie(req, USER_COOKIE, '0'.repeat(64), 0) });
  }
  if (path === '/password' && req.method === 'POST') {
    const { current, next } = await readBody(req);
    const had = users.hasPassword(me.user);
    try { users.changePassword(uid, current, next); } catch (e) { return json(res, 400, { error: e.message }); }
    // adding a first password (Google accounts) keeps you signed in; changing one signs out everywhere
    if (!had) return json(res, 200, { ok: true, added: true });
    sessions.endAll('user', uid);
    return json(res, 200, { ok: true }, { 'set-cookie': sessions.cookie(req, USER_COOKIE, '0'.repeat(64), 0) });
  }
  if (path === '/export') {
    return json(res, 200, users.exportUser(uid), { 'content-disposition': 'attachment; filename="shopscout-my-data.json"' });
  }
  if (path === '/' && req.method === 'DELETE') {
    const { password, confirm } = await readBody(req);
    if (users.hasPassword(me.user)) {
      if (!users.checkLogin(me.user.email, password)) return json(res, 400, { error: 'Your password is wrong.' });
    } else if (String(confirm || '').trim().toLowerCase() !== me.user.email) {
      // Google-only accounts confirm by typing their email
      return json(res, 400, { error: 'Type your email address exactly to confirm.' });
    }
    users.deleteUser(uid); sessions.endAll('user', uid);
    return json(res, 200, { ok: true }, { 'set-cookie': sessions.cookie(req, USER_COOKIE, '0'.repeat(64), 0) });
  }

  if (path === '/saved' && req.method === 'GET') return json(res, 200, { saved: users.listSaved(uid) });
  if (path === '/saved' && req.method === 'POST') {
    const { q, seen, country } = await readBody(req, 200_000);
    try { const s = users.addSaved(uid, q, Array.isArray(seen) ? seen : [], country); return json(res, 200, { ok: true, id: s.id }); }
    catch (e) { return json(res, 400, { error: e.message }); }
  }
  if (path === '/saved/import' && req.method === 'POST') {
    const { items } = await readBody(req, 1_000_000);
    let added = 0;
    for (const it of (Array.isArray(items) ? items : []).slice(0, 20)) {
      try { users.addSaved(uid, it.q, Array.isArray(it.seen) ? it.seen : [], it.country); added++; } catch { /* full or empty */ }
    }
    return json(res, 200, { ok: true, added });
  }
  const sm = path.match(/^\/saved\/([A-Za-z0-9_-]+)(\/(alerts|check))?$/);
  if (sm) {
    if (!sm[2] && req.method === 'DELETE') return json(res, 200, { ok: users.removeSaved(uid, sm[1]) });
    if (sm[3] === 'alerts' && req.method === 'POST') {
      const { on } = await readBody(req);
      return json(res, 200, { ok: users.setSavedAlerts(uid, sm[1], on) });
    }
    if (sm[3] === 'check' && req.method === 'POST') {
      if (!allowed('check|' + uid, 10, 3600 * 1000)) return json(res, 429, { error: 'Checked a lot just now. Try again later.' });
      const s = users.listSaved(uid).find(x => x.id === sm[1]);
      if (!s) return json(res, 404, { error: 'No such saved search.' });
      const fresh = await checkSaved({ uid, sid: s.id, q: s.q, country: s.country });
      return json(res, 200, { ok: true, newCount: fresh.length });
    }
  }

  if (path === '/alerts' && req.method === 'GET') return json(res, 200, { alerts: users.listAlerts(uid) });
  if (path === '/alerts/read' && req.method === 'POST') { users.markAlertsRead(uid); return json(res, 200, { ok: true }); }

  if (path === '/push' && req.method === 'POST') {
    const { subscription } = await readBody(req);
    try { users.addPush(uid, subscription); } catch (e) { return json(res, 400, { error: e.message }); }
    return json(res, 200, { ok: true });
  }
  if (path === '/push' && req.method === 'DELETE') {
    const { endpoint } = await readBody(req);
    users.removePush(uid, endpoint);
    return json(res, 200, { ok: true });
  }
  if (path === '/push/test' && req.method === 'POST') {
    const sent = await sendPush(uid, { title: 'ShopScout notifications are on', body: "We'll tell you here when your saved searches have something new.", url: '/account' });
    return json(res, 200, { ok: sent > 0, sent });
  }
  return json(res, 404, { error: 'Not found.' });
}

/* ---------- search (streams results shop by shop) ---------- */
async function handleSearch(req, res, url) {
  const ip = clientIp(req);
  if (!allowed('search|' + ip, SEARCH_LIMIT, 10 * 60 * 1000)) return json(res, 429, { error: 'You\'ve searched a lot in the last few minutes. Please wait a little and try again.' });
  const q = (url.searchParams.get('q') || '').slice(0, 300);
  // the country named in the request, else the one picked in the app, else the UK
  const parsed = withCountry(parseRequest(q), url.searchParams.get('country'));
  res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' });
  const send = o => res.write(JSON.stringify(o) + '\n');
  send({ type: 'parsed', parsed });
  if (!hasSomethingToFind(parsed)) {
    send({ type: 'done', note: 'Tell me what you are looking for, e.g. "black trousers".' });
    return res.end();
  }
  // a signed-in person re-running one of their saved searches: tag products they haven't seen
  const me = userFrom(req);
  const saved = me ? users.seenFor(me.user.id, q, parsed.country) : null;
  const seen = saved?.seen?.length ? new Set(saved.seen) : null;

  const t0 = Date.now();
  const { cards, failed, shopsWithResults } = await searchAll(parsed, {
    onShop: ev => {
      if (seen) for (const c of ev.cards) c.isNew = !seen.has(c.url);
      send({ type: 'shop', ...ev });
    },
  });
  const ms = Date.now() - t0;
  send({ type: 'done', ms });
  res.end();
  if (saved) users.recordRun(me.user.id, saved.id, cards);
  logSearch({
    q, item: parsed.item || parsed.keyword, styles: parsed.styles, colour: parsed.colour, size: describeSize(parsed.size), gender: parsed.gender,
    maxPrice: parsed.maxPrice, results: cards.length, shopsWithResults, failed, ms,
  });
  console.log(`[search] "${q}" ${ms}ms, ${cards.length} results`);
}

/* ---------- server ---------- */
const server = http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/healthz') return json(res, 200, { ok: true, shops: activeShops().length });
    if (url.pathname.startsWith('/api/admin/')) return await handleAdmin(req, res, url);
    if (url.pathname.startsWith('/api/account')) return await handleAccount(req, res, url);
    if (url.pathname === '/api/search') return await handleSearch(req, res, url);

    // Sign in with Google: /auth/google sends the browser to Google, Google sends it back to the callback.
    if (url.pathname === '/auth/google') {
      const back = m => { res.writeHead(302, { location: '/account?google=' + m, 'cache-control': 'no-store' }); res.end(); };
      if (!google.googleConfig().enabled) return back('off');
      if (!google.googleUsableHere(req)) return back('here');
      if (!allowed('google|' + clientIp(req), 30, 600 * 1000)) return back('busy');
      const { url: to, cookie } = google.startUrl(req, url.searchParams.get('next'));
      res.writeHead(302, { location: to, 'set-cookie': cookie, 'cache-control': 'no-store' });
      return res.end();
    }
    if (url.pathname === '/auth/google/callback') {
      try {
        const { profile, next, clearCookie } = await google.finish(req, url);
        const { user, linked } = users.googleUser(profile);
        if (linked) sessions.endAll('user', user.id); // see users.googleUser: an old password was removed
        const token = sessions.create('user', user.id, USER_SESSION_MS);
        res.writeHead(302, {
          location: next,
          'set-cookie': [clearCookie, sessions.cookie(req, USER_COOKIE, token, USER_SESSION_MS)],
          'cache-control': 'no-store',
        });
        return res.end();
      } catch (e) {
        if (!e.clearCookie) console.error('[google]', e);
        res.writeHead(302, { location: '/account?google=fail&msg=' + encodeURIComponent(e.clearCookie ? e.message : 'Google sign-in didn\'t work. Please try again.'), ...(e.clearCookie ? { 'set-cookie': e.clearCookie } : {}), 'cache-control': 'no-store' });
        return res.end();
      }
    }
    if (url.pathname === '/api/shops') {
      // ?country=US -> only the shops that sell there; always the list of countries for the picker
      const cc = validCountry(url.searchParams.get('country'));
      const shops = activeShops().filter(s => !cc || shopSells(s, cc));
      const counts = Object.fromEntries(Object.keys(COUNTRIES).map(c => [c, activeShops().filter(s => shopSells(s, c)).length]));
      return json(res, 200, {
        shops: shops.map(s => ({ id: s.id, name: s.name, domain: s.domain, countries: shopCountries(s) })),
        countries: Object.entries(COUNTRIES).map(([code, c]) => ({ code, name: c.name, short: c.short, currency: c.currency, locale: c.locale, shops: counts[code] })),
        blocked: BLOCKED,
      });
    }

    // "View at shop" goes through here: count the click, then forward to the shop
    // (through the shop's affiliate link if one is set). Only forwards to that shop's own website.
    if (url.pathname === '/go') {
      const shop = findShop(url.searchParams.get('s') || '');
      let dest = null;
      try { dest = new URL(url.searchParams.get('u') || ''); } catch { /* bad link */ }
      const okHost = shop && dest && /^https?:$/.test(dest.protocol)
        && (dest.hostname === shop.domain || dest.hostname.endsWith('.' + shop.domain));
      if (!okHost) { res.writeHead(400, { 'content-type': 'text/plain' }); return res.end('That link is not for a ShopScout shop.'); }
      if (allowed('click|' + clientIp(req), 120, 3600 * 1000)) recordClick({ shop: shop.id, price: parseFloat(url.searchParams.get('p')) });
      const aff = affiliateFor(shop.id);
      res.writeHead(302, { location: aff ? aff.replace('{url}', encodeURIComponent(dest.href)) : dest.href, 'cache-control': 'no-store' });
      return res.end();
    }

    // pages and files
    let p = normalize(decodeURIComponent(url.pathname)).replace(/^([\\/])+/, '').replace(/[\\/]+$/, '');
    if (Object.hasOwn(PAGES, p)) p = PAGES[p];
    const file = join(ROOT, p);
    const rel = relative(ROOT, file);
    if (!rel || rel.startsWith('..') || isAbsolute(rel)) { res.writeHead(403); return res.end(); }
    try {
      const body = await readFile(file);
      const headers = { 'content-type': TYPES[extname(file)] || 'application/octet-stream' };
      if (p === 'sw.js') headers['cache-control'] = 'no-cache';
      res.writeHead(200, headers);
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Not found');
    }
  } catch (e) {
    if (!res.headersSent) json(res, e.code && e.code >= 400 && e.code < 600 ? e.code : 500, { error: e.code ? e.message : 'Something went wrong.' });
    else res.end();
    if (!e.code) console.error(e);
  }
});

if (!process.env.SHOPSCOUT_NO_BACKGROUND) { startAlerts(); startHealthChecks(); startFeedRefresh(); }

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { users.flushNow(); process.exit(0); });

server.listen(PORT, () => console.log(`ShopScout running at http://localhost:${PORT}  (admin: /admin)`));
