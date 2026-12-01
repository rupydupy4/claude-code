// Daily automatic check of every switched-on shop with a standard search, so broken shops
// show up in the dashboard even when nobody has searched recently.
import { activeShops } from '../shops/registry.js';
import { parseRequest, withCountry } from './parse.js';
import { shopCountries } from './countries.js';
import { runShop } from './searcher.js';
import { readJson, writeJson } from './store.js';

const EVERY_MS = 24 * 3600 * 1000;
let state = readJson('healthcheck.json', { lastRun: null, lastResult: null });
let running = false;

export const healthState = () => ({ ...state, running });

export async function checkAllShops() {
  if (running) return state.lastResult;
  running = true;
  const started = Date.now();
  const shops = activeShops();
  const failing = [];
  let ok = 0;
  try {
    const queue = [...shops];
    const worker = async () => {
      while (queue.length) {
        const shop = queue.shift();
        // each shop is checked in the first country it sells to (UK shops in the UK, US shops in the US...)
        const parsed = withCountry(parseRequest('black trousers'), shopCountries(shop)[0]);
        try { await runShop(shop, parsed, { test: true, useCache: false }); ok++; }
        catch (e) { failing.push({ id: shop.id, name: shop.name, error: e.message }); }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  } finally {
    running = false;
  }
  state = { lastRun: Date.now(), lastResult: { ok, failing, total: shops.length, ms: Date.now() - started } };
  writeJson('healthcheck.json', state);
  return state.lastResult;
}

export function startHealthChecks() {
  const due = () => !state.lastRun || Date.now() - state.lastRun >= EVERY_MS;
  // check 5 minutes after start if a check is due, then look every hour
  setTimeout(() => { if (due()) checkAllShops().catch(() => {}); }, 5 * 60 * 1000).unref();
  setInterval(() => { if (due()) checkAllShops().catch(() => {}); }, 3600 * 1000).unref();
}
