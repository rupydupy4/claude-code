// Affiliate product feeds (Awin and similar): download a shop's product list, keep it in
// data/feeds/<id>.json, and refresh it daily. These shops are then searched like any other.
import { gunzipSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR } from './store.js';
import { parseCsv } from './csv.js';
import { decode } from './jsonld.js';

const FEED_DIR = join(DATA_DIR, 'feeds');
mkdirSync(FEED_DIR, { recursive: true });
const cache = new Map(); // id -> products

// Column names used by Awin and other networks, most specific first.
const COLS = {
  title: ['product_name', 'title', 'name'],
  link: ['aw_deep_link', 'deeplink', 'deep_link', 'affiliate_link', 'link'],
  page: ['merchant_deep_link', 'product_url', 'url', 'link'],
  image: ['aw_image_url', 'large_image', 'merchant_image_url', 'image_link', 'image_url', 'image'],
  price: ['search_price', 'store_price', 'display_price', 'sale_price', 'price'],
  was: ['rrp_price', 'was_price', 'base_price', 'original_price'],
  currency: ['currency'],
  brand: ['brand_name', 'brand'],
  colour: ['colour', 'color', 'fashion:colour', 'fashion:color'],
  sizes: ['fashion:size', 'size', 'sizes', 'size_stock_status'],
  stock: ['in_stock', 'availability', 'stock_status', 'is_for_sale'],
  gender: ['fashion:suitable_for', 'gender', 'suitable_for'],
  category: ['category_name', 'merchant_category', 'product_type', 'fashion:category', 'google_product_category'],
  material: ['fashion:material', 'material'],
  merchant: ['merchant_name', 'brand_name'],
};

const num = v => { const n = parseFloat(String(v ?? '').replace(/[^0-9.]/g, '')); return Number.isFinite(n) ? n : null; };

export async function downloadFeed(url) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error('Feed address must start with https://');
  const res = await fetch(u, { headers: { 'user-agent': 'ShopScout feed importer' }, signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error(`Feed download failed (${res.status}).`);
  let buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 400 * 1024 * 1024) throw new Error('Feed is too big.');
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf);
  return buf.toString('utf8');
}

// Turn feed text into tidy products. Returns { products, domain, affiliateTemplate, merchant }.
export function readFeed(text) {
  const { header, rows } = parseCsv(text);
  const lower = header.map(h => h.toLowerCase());
  const col = key => { for (const c of COLS[key]) { const i = lower.indexOf(c); if (i >= 0) return i; } return -1; };
  const idx = Object.fromEntries(Object.keys(COLS).map(k => [k, col(k)]));
  if (idx.title < 0 || idx.price < 0 || (idx.page < 0 && idx.link < 0)) {
    throw new Error('This doesn\'t look like a product feed (it needs product name, price and link columns).');
  }
  const get = (r, k) => (idx[k] >= 0 ? (r[idx[k]] ?? '').trim() : '');
  const products = [];
  const hosts = new Map();
  let affiliateTemplate = null, merchant = null;
  for (const r of rows) {
    const currency = get(r, 'currency').toUpperCase() || 'GBP';
    if (currency !== 'GBP') continue;
    const price = num(get(r, 'price'));
    const page = get(r, 'page') || get(r, 'link');
    const title = decode(get(r, 'title'));
    if (!title || price == null || !/^https?:\/\//.test(page)) continue;
    let host;
    try { host = new URL(page).hostname.replace(/^www\d?\./, ''); } catch { continue; }
    hosts.set(host, (hosts.get(host) || 0) + 1);
    const stockRaw = get(r, 'stock').toLowerCase();
    const sizes = get(r, 'sizes').split(/[,|;/]+/).map(s => s.replace(/:.*$/, '').trim()).filter(s => s && s.length < 20);
    const link = get(r, 'link');
    if (!affiliateTemplate && /awin1\.com\/(cread|pclick)\.php/.test(link)) {
      try {
        const lu = new URL(link);
        const mid = lu.searchParams.get('awinmid') || lu.searchParams.get('mid');
        const aff = lu.searchParams.get('awinaffid') || lu.searchParams.get('id');
        if (mid && aff) affiliateTemplate = `https://www.awin1.com/cread.php?awinmid=${encodeURIComponent(mid)}&awinaffid=${encodeURIComponent(aff)}&ued={url}`;
      } catch { /* ignore */ }
    }
    merchant ||= get(r, 'merchant') || null;
    products.push({
      t: title,
      b: get(r, 'brand') || undefined,
      u: page,
      i: get(r, 'image') || undefined,
      p: price,
      w: num(get(r, 'was')) || undefined,
      c: get(r, 'colour') || undefined,
      s: sizes.length ? sizes : undefined,
      k: stockRaw ? (/^(1|y|yes|true|in stock|instock|available)/.test(stockRaw) ? 1 : 0) : undefined,
      g: get(r, 'gender').toLowerCase() || undefined,
      cat: [get(r, 'category'), get(r, 'material')].filter(Boolean).join(' ') || undefined,
    });
  }
  if (!products.length) throw new Error('No products in pounds (GBP) with a name, price and link were found in this feed.');
  const domain = [...hosts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  return { products, domain, affiliateTemplate, merchant };
}

export function storeProducts(id, products) {
  const file = join(FEED_DIR, `${id}.json`);
  writeFileSync(file + '.tmp', JSON.stringify(products));
  renameSync(file + '.tmp', file);
  cache.set(id, products);
}

export function loadProducts(id) {
  if (cache.has(id)) return cache.get(id);
  let products = [];
  try { products = JSON.parse(readFileSync(join(FEED_DIR, `${id}.json`), 'utf8')); } catch { /* not imported yet */ }
  cache.set(id, products);
  return products;
}

export function deleteProducts(id) {
  cache.delete(id);
  const file = join(FEED_DIR, `${id}.json`);
  if (existsSync(file)) unlinkSync(file);
}
