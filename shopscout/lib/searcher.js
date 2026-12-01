// Runs one request across the shops. Used by live searches, background alert checks and health checks.
import { activeShops } from '../shops/registry.js';
import { recordShopRun } from './stats.js';
import { shopSells } from './countries.js';

const CACHE_MS = 15 * 60 * 1000;
const SHOP_TIMEOUT_MS = +process.env.SHOP_TIMEOUT_MS || 20000;
const cache = new Map();

const cacheKey = (shop, parsed) => `${shop.id}|${JSON.stringify({ ...parsed, raw: undefined, extras: undefined })}`;

// One shop for one request, with the 15-minute memory, a time limit, and health recording.
export async function runShop(shop, parsed, { test = false, useCache = true } = {}) {
  const key = cacheKey(shop, parsed);
  const hit = useCache && cache.get(key);
  if (hit && Date.now() - hit.t < CACHE_MS) return { ...hit.r, cached: true, ms: 0 };
  const s = Date.now();
  try {
    let timer;
    const tooSlow = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`too slow (over ${SHOP_TIMEOUT_MS / 1000} s)`)), SHOP_TIMEOUT_MS); });
    const r = await Promise.race([shop.search(parsed), tooSlow]).finally(() => clearTimeout(timer));
    const ms = Date.now() - s;
    cache.set(key, { t: Date.now(), r });
    if (cache.size > 2000) cache.delete(cache.keys().next().value);
    recordShopRun(shop.id, { ok: true, ms, matches: r.cards.length, test });
    return { ...r, ms };
  } catch (e) {
    const ms = Date.now() - s;
    recordShopRun(shop.id, { ok: false, ms, error: e.message, test });
    throw Object.assign(e, { ms });
  }
}

// All active shops for one request. onShop(event) is called as each shop answers.
export async function searchAll(parsed, { onShop = () => {}, useCache = true } = {}) {
  const all = [];
  let failed = 0, shopsWithResults = 0;
  // only the shops that sell to the search's country (parsed.country is set by the caller; UK if not)
  await Promise.all(activeShops().filter(shop => shopSells(shop, parsed.country)).map(async shop => {
    if (shop.sells && parsed.gender && shop.sells !== parsed.gender) {
      onShop({ shop: shop.id, name: shop.name, ok: true, skipped: shop.sells === 'men' ? 'menswear only' : 'womenswear only', ms: 0, cards: [] });
      return;
    }
    try {
      const r = await runShop(shop, parsed, { useCache });
      all.push(...r.cards);
      if (r.cards.length) shopsWithResults++;
      onShop({ shop: shop.id, name: shop.name, ok: true, ms: r.ms, looked: r.looked, rejected: r.rejected, cards: r.cards });
    } catch (e) {
      failed++;
      onShop({ shop: shop.id, name: shop.name, ok: false, ms: e.ms, error: e.message, cards: [] });
    }
  }));
  return { cards: all, failed, shopsWithResults };
}
