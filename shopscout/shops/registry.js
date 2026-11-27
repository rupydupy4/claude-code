// The live shop list: built-in shops + shops added in the admin dashboard,
// minus any switched off there. Saved in data/settings.json.
import { SHOPS as BUILTIN } from './index.js';
import { genericShop } from './generic.js';
import { shopifyShop } from './shopify.js';
import { readJson, writeJson } from '../lib/store.js';

const SETTINGS = 'settings.json';
let settings = readJson(SETTINGS, { disabled: [], custom: [] });
settings.disabled ||= []; settings.custom ||= [];

const save = () => writeJson(SETTINGS, settings);

export const KINDS = {
  page: 'Reads product pages',
  shopify: 'Shopify (background browser)',
  cards: 'Result cards (background browser)',
  custom: 'Own reader',
};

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
  return [...BUILTIN, ...customShops].map(s => ({ shop: s, enabled: !settings.disabled.includes(s.id) }));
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

export function customConfig(id) { return settings.custom.find(c => c.id === id) || null; }
