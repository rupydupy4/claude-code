// Records what happens: every search (what was asked, how many results, how long)
// and each shop's health (working, failing, how fast, how many matches).
// No personal data is stored: no IP addresses, no device details.
import { appendLine, readLines, readJson, writeJson, replaceLines } from './store.js';

const SEARCH_LOG = 'searches.jsonl';
const HEALTH_FILE = 'shop-health.json';
const KEEP_RUNS = 30; // recent runs kept per shop

let health = readJson(HEALTH_FILE, {});
let dirty = false;
setInterval(() => { if (dirty) { dirty = false; writeJson(HEALTH_FILE, health); } }, 5000).unref();

// One shop's answer to one search (or to an admin "test now").
export function recordShopRun(shopId, { ok, ms, matches = 0, error = null, test = false }) {
  const h = health[shopId] ||= { runs: [] };
  h.runs.push({ t: Date.now(), ok, ms, matches, error: error ? String(error).slice(0, 200) : null, test: test || undefined });
  if (h.runs.length > KEEP_RUNS) h.runs.splice(0, h.runs.length - KEEP_RUNS);
  dirty = true;
}

export function shopHealth(shopId) {
  const runs = health[shopId]?.runs || [];
  if (!runs.length) return { status: 'unknown', runs: 0 };
  const last = runs[runs.length - 1];
  const recent = runs.slice(-10);
  const okRuns = recent.filter(r => r.ok);
  const rate = okRuns.length / recent.length;
  const avg = a => (a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length) : null);
  return {
    status: !last.ok ? 'failing' : rate < 0.7 ? 'unreliable' : 'working',
    runs: runs.length,
    successRate: Math.round(rate * 100),
    avgMs: avg(okRuns.map(r => r.ms)),
    avgMatches: okRuns.length ? Math.round(avg(okRuns.map(r => r.matches)) * 10) / 10 : null,
    lastAt: last.t,
    lastOk: last.ok,
    lastError: [...runs].reverse().find(r => !r.ok)?.error || null,
    lastErrorAt: [...runs].reverse().find(r => !r.ok)?.t || null,
  };
}

export function forgetShop(shopId) { delete health[shopId]; dirty = true; }

// Records older than 24 months are deleted (as the privacy page says): on start and once a day.
const KEEP_MS = 730 * 24 * 3600 * 1000;
export function pruneOld(now = Date.now()) {
  for (const name of ['searches.jsonl', 'clicks.jsonl', 'searches.jsonl.old', 'clicks.jsonl.old']) {
    const all = readLines(name, { limit: Infinity });
    const keep = all.filter(x => now - x.t < KEEP_MS);
    if (keep.length < all.length) replaceLines(name, keep);
  }
}
setTimeout(() => pruneOld(), 30_000).unref();
setInterval(() => pruneOld(), 24 * 3600 * 1000).unref();

// "View at shop" clicks: which shop, the price shown, when. Nothing about the person.
const CLICK_LOG = 'clicks.jsonl';
export function recordClick({ shop, price }) {
  appendLine(CLICK_LOG, { t: Date.now(), shop, price: Number.isFinite(price) ? price : null });
}

export function clickSummary() {
  const all = readLines(CLICK_LOG, { limit: 50000 });
  const now = Date.now(), day = 24 * 3600 * 1000;
  const week = all.filter(c => now - c.t < 7 * day);
  const byShop = {};
  for (const c of all) {
    const s = byShop[c.shop] ||= { week: 0, month: 0, total: 0, value: 0 };
    s.total++;
    if (now - c.t < 30 * day) s.month++;
    if (now - c.t < 7 * day) { s.week++; s.value += c.price || 0; }
  }
  return { total: all.length, week: week.length, weekValue: Math.round(week.reduce((s, c) => s + (c.price || 0), 0)), byShop };
}

export function logSearch(entry) {
  appendLine(SEARCH_LOG, { t: Date.now(), ...entry });
}

export function recentSearches(limit = 50) {
  return readLines(SEARCH_LOG, { limit }).reverse();
}

// Totals for the dashboard.
export function searchSummary() {
  const all = readLines(SEARCH_LOG, { limit: 20000 });
  const now = Date.now();
  const day = 24 * 3600 * 1000;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const inLast = ms => all.filter(s => now - s.t < ms);
  const count = (arr, key) => {
    const m = new Map();
    for (const s of arr) { const k = key(s); if (k) m.set(k, (m.get(k) || 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, n]) => ({ name, n }));
  };
  const week = inLast(7 * day);
  const avg = a => (a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length) : null);
  // searches per day for the last 14 days
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const start = new Date(today.getTime() - i * day);
    const end = start.getTime() + day;
    days.push({ date: start.toISOString().slice(0, 10), n: all.filter(s => s.t >= start.getTime() && s.t < end).length });
  }
  return {
    total: all.length,
    today: all.filter(s => s.t >= today.getTime()).length,
    week: week.length,
    avgMs: avg(week.map(s => s.ms).filter(Boolean)),
    avgResults: avg(week.map(s => s.results)),
    noResults: week.filter(s => s.results === 0).length,
    topItems: count(week, s => s.item),
    topColours: count(week, s => s.colour),
    topSizes: count(week, s => s.size),
    days,
  };
}
