// The live shop list: built-in shops + shops added in the admin dashboard,
// minus any switched off there. Saved in data/settings.json.
import { SHOPS as BUILTIN } from './index.js';
import { genericShop } from './generic.js';
import { shopifyShop } from './shopify.js';
import { feedShop } from './feed.js';
import { readJson, writeJson } from '../lib/store.js';
import { downloadFeed, readFeed, storeProducts, loadProducts, deleteProducts } from '../lib/feeds.js';

const SETTINGS = 'settings.json';
let settings = readJson(SETTINGS, { disabled: [], custom: [], affiliate: {}, feeds: [] });
settings.disabled ||= []; settings.custom ||= []; settings.affiliate ||= {}; settings.feeds ||= [];

const save = () => writeJson(SETTINGS, settings);

export const KINDS = {
  page: 'Reads product pages',
  shopify: 'Shopify (background browser)',
  cards: 'Result cards (background browser)',
  custom: 'Own reader',
  feed: 'Affiliate product feed',
};

/* ---------- affiliate product feeds ---------- */
const buildFeedShop = f => feedShop({ id: f.id, name: f.name, domain: f.domain, sells: f.sells || undefined, added: true, feed: true });
let feedShops = settings.feeds.filter(f => f.domain).map(buildFeedShop);

// Feed links contain a private key, so the dashboard only ever shows the start of it.
export const maskUrl = u => { try { const x = new URL(u); return `${x.origin}${x.pathname.slice(0, 24)}…`; } catch { return '…'; } };

export function feedInfo(id) {
  const f = settings.feeds.find(x => x.id === id);
  return f ? { name: f.name, url: maskUrl(f.url), lastImport: f.lastImport, count: f.count, error: f.error || null, products: loadProducts(id).length } : null;
}

async function importInto(f, text) {
  const r = readFeed(text ?? await downloadFeed(f.url));
  storeProducts(f.id, r.products);
  f.domain = r.domain; f.count = r.products.length; f.lastImport = Date.now(); f.error = null;
  if (!f.name || f.name === '(from feed)') f.name = r.merchant || r.domain;
  if (r.affiliateTemplate && !settings.affiliate[f.id]) settings.affiliate[f.id] = r.affiliateTemplate;
  return r;
}

// Add a feed from its download address (or, for testing, from feed text). Imports it straight away.
export async function addFeed({ name, url, sells, text }) {
  if (!text) { try { const u = new URL(String(url)); if (u.protocol !== 'https:' && u.protocol !== 'http:') throw 0; } catch { throw new Error('Paste the full feed download address (starting https://).'); } }
  const f = { id: `f-${Date.now().toString(36)}`, name: String(name || '').trim().slice(0, 60) || '(from feed)', url: text ? 'local' : String(url).trim(), sells: ['men', 'women'].includes(sells) ? sells : null };
  await importInto(f, text);
  if (allShops().some(x => x.shop.domain === f.domain && !x.shop.feed)) {
    // a live-read version of the same shop exists: keep both, the feed one is labelled
    f.name = `${f.name} (feed)`;
  }
  settings.feeds.push(f);
  feedShops.push(buildFeedShop(f));
  save();
  return f;
}

export async function refreshFeed(id) {
  const f = settings.feeds.find(x => x.id === id);
  if (!f || f.url === 'local') return null;
  try { await importInto(f); }
  catch (e) { f.error = e.message; f.lastImport = Date.now(); }
  feedShops = settings.feeds.filter(x => x.domain).map(buildFeedShop);
  save();
  return f;
}

export function removeFeed(id) {
  settings.feeds = settings.feeds.filter(f => f.id !== id);
  feedShops = feedShops.filter(s => s.id !== id);
  settings.disabled = settings.disabled.filter(x => x !== id);
  delete settings.affiliate[id];
  deleteProducts(id);
  save();
}

export function startFeedRefresh() {
  const DAY = 24 * 3600 * 1000;
  setInterval(async () => {
    for (const f of settings.feeds) if (f.url !== 'local' && (!f.lastImport || Date.now() - f.lastImport > DAY)) await refreshFeed(f.id).catch(() => {});
  }, 3600 * 1000).unref();
}

// Validate and normalise a shop definition coming from the dashboard.
export function cleanShopConfig(input) {
  const errors = [];
  const name = String(input.name || '').trim().slice(0, 60);
  if (!name) errors.push('Give the shop a name.');
  let host = '';
  try {
    const u = new URL(String(input.searchUrl || '').trim());
    if (!/^https?:$/.test(u.protocol)) throw new Error();
    host = u.hostname;
  } catch { errors.push('Search address must be a full web address, e.g. https://www.shop.co.uk/search?q={q}'); }
  const searchUrl = String(input.searchUrl || '').trim();
  if (host && !searchUrl.includes('{q}')) errors.push('Put {q} in the search address where the search words go.');
  const kind = input.kind === 'shopify' ? 'shopify' : 'page';
  let productLink = String(input.productLink || '').trim();
  if (kind === 'page') {
    if (!productLink) errors.push('Give the product link pattern (what product page addresses look like).');
    else { try { new RegExp(productLink); } catch { errors.push('The product link pattern is not a valid pattern.'); } }
    if (productLink.length > 200) errors.push('The product link pattern is too long.');
  }
  const sells = ['men', 'women'].includes(input.sells) ? input.sells : null;
  const domain = host.replace(/^www\d?\./, '');
  const id = String(input.id || `c-${domain.replace(/[^a-z0-9]+/gi, '-')}`).toLowerCase().slice(0, 60);
  return { errors, config: { id, name, domain, kind, searchUrl, productLink: kind === 'page' ? productLink : '', sells } };
}

// Turn a saved definition into a working shop.
export function buildShop(c) {
  const base = {
    id: c.id, name: c.name, domain: c.domain, sells: c.sells || undefined, added: true,
    searchUrl: q => c.searchUrl.replaceAll('{q}', encodeURIComponent(q)),
    searchUrlTemplate: c.searchUrl,
  };
  if (c.kind === 'shopify') return shopifyShop(base);
  return genericShop({ ...base, productLink: new RegExp(c.productLink) });
}

let customShops = settings.custom.map(c => { try { return buildShop(c); } catch { return null; } }).filter(Boolean);

export function allShops() {
  return [...BUILTIN, ...customShops, ...feedShops].map(s => ({ shop: s, enabled: !settings.disabled.includes(s.id) }));
}

export function activeShops() {
  return allShops().filter(x => x.enabled).map(x => x.shop);
}

export function findShop(id) { return allShops().find(x => x.shop.id === id)?.shop || null; }

export function setEnabled(id, enabled) {
  if (!findShop(id)) return false;
  settings.disabled = settings.disabled.filter(x => x !== id);
  if (!enabled) settings.disabled.push(id);
  save();
  return true;
}

export function addCustomShop(config) {
  if (findShop(config.id)) throw new Error('A shop with that address is already in the list.');
  const shop = buildShop(config);
  settings.custom.push(config);
  customShops.push(shop);
  save();
  return shop;
}

export function removeCustomShop(id) {
  const before = settings.custom.length;
  settings.custom = settings.custom.filter(c => c.id !== id);
  customShops = customShops.filter(s => s.id !== id);
  settings.disabled = settings.disabled.filter(x => x !== id);
  save();
  return settings.custom.length < before;
}

// Affiliate link per shop, e.g. https://www.awin1.com/cread.php?awinmid=123&awinaffid=456&ued={url}
// ({url} = the product address). Empty = link straight to the shop.
export function affiliateFor(id) { return settings.affiliate[id] || null; }
export function setAffiliate(id, template) {
  const t = String(template || '').trim();
  if (!t) { delete settings.affiliate[id]; save(); return null; }
  let u;
  try { u = new URL(t.replace('{url}', 'https%3A%2F%2Fexample.com')); } catch { throw new Error('That is not a full web address.'); }
  if (u.protocol !== 'https:') throw new Error('Affiliate links must start with https://');
  if (!t.includes('{url}')) throw new Error('Put {url} in the affiliate link where the product address goes.');
  settings.affiliate[id] = t.slice(0, 500);
  save();
  return settings.affiliate[id];
}

export function customConfig(id) { return settings.custom.find(c => c.id === id) || null; }
