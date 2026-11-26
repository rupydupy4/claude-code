// Reads the product details that shops publish inside their pages
// (schema.org "JSON-LD" — the same data Google uses for shopping results).

export function jsonLd(html) {
  const out = [];
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { flatten(JSON.parse(m[1].trim()), out); } catch { /* skip broken blocks */ }
  }
  return out;
}

function flatten(j, out) {
  if (Array.isArray(j)) j.forEach(x => flatten(x, out));
  else if (j && typeof j === 'object') {
    if (j['@graph']) flatten(j['@graph'], out);
    else out.push(j);
  }
}

const isType = (o, t) => [].concat(o?.['@type'] || []).includes(t);

export function imageOf(x) {
  if (!x) return null;
  if (Array.isArray(x)) return imageOf(x[0]);
  if (typeof x === 'string') return x;
  return x.url || x.contentUrl || null;
}

export function availability(a) {
  if (!a) return null;
  if (/OutOfStock|SoldOut|Discontinued/i.test(a)) return false;
  if (/InStock|LimitedAvailability|PreOrder|OnlineOnly|BackOrder/i.test(a)) return true;
  return null;
}

function offersOf(o) {
  return [].concat(o?.offers || []).flatMap(x =>
    isType(x, 'AggregateOffer')
      ? (x.offers ? [].concat(x.offers) : [{ price: x.lowPrice, availability: x.availability, priceCurrency: x.priceCurrency }])
      : [x]);
}

const num = v => { const n = parseFloat(String(v ?? '').replace(/[^0-9.]/g, '')); return Number.isFinite(n) ? n : null; };

// Item-list links on a search page (some shops publish these).
export function itemListUrls(html) {
  const urls = [];
  for (const o of jsonLd(html)) {
    if (!isType(o, 'ItemList')) continue;
    for (const el of [].concat(o.itemListElement || [])) {
      const u = el.url || el.item?.url || (typeof el.item === 'string' ? el.item : null);
      if (u) urls.push(u);
    }
  }
  return urls;
}

// Turn one product page into a tidy product record.
export function productFromPage(html, pageUrl) {
  const objs = jsonLd(html);
  const path = safePath(pageUrl);
  const group = objs.find(o => isType(o, 'ProductGroup'));
  const products = objs.filter(o => isType(o, 'Product'));
  const main = group
    || products.find(p => p.url && safePath(p.url) === path)
    || products.find(p => !p.url)
    || products[0];
  if (!main) return productFromMeta(html, pageUrl);

  const variants = [];
  for (const v of [].concat(main.hasVariant || [])) {
    const off = offersOf(v)[0] || {};
    variants.push({
      size: v.size ? String(v.size?.name || v.size) : null,
      colour: v.color || null,
      price: num(off.price),
      inStock: availability(off.availability),
      image: imageOf(v.image),
      url: off.url || v.url || null,
    });
  }
  const offers = offersOf(main);
  const prices = [...variants.map(v => v.price), ...offers.map(o => num(o.price))].filter(p => p != null);
  const currency = offers[0]?.priceCurrency || offersOf(main.hasVariant?.[0])[0]?.priceCurrency || 'GBP';
  const brand = typeof main.brand === 'string' ? main.brand : main.brand?.name;

  return {
    title: decode(main.name || ''),
    url: pageUrl,
    image: imageOf(main.image) || variants.find(v => v.image)?.image || null,
    brand: brand || null,
    colour: main.color || null,
    currency: currency || 'GBP',
    price: prices.length ? Math.min(...prices) : null,
    inStock: variants.length ? variants.some(v => v.inStock) : offers.some(o => availability(o.availability)),
    variants,
  };
}

// Backup: the share tags shops add for social media (og:title, og:image, product:price:amount).
function productFromMeta(html, pageUrl) {
  const meta = {};
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    const key = (tag.match(/(?:property|name)="([^"]+)"/i) || [])[1];
    const val = (tag.match(/content="([^"]*)"/i) || [])[1];
    if (key && val != null) {
      const k = key.toLowerCase().replace(/^og:(product:)/, '$1'); // "og:product:price:amount" -> "product:price:amount"
      if (!(k in meta)) meta[k] = decode(val);
    }
  }
  const price = num(meta['product:price:amount'] || meta['og:price:amount']);
  const title = meta['og:title'];
  if (!title || price == null) return null;
  return {
    title: decode(title.split(' | ')[0]),
    url: pageUrl,
    image: meta['og:image'] || null,
    brand: null,
    colour: meta['product:color'] || null,
    currency: meta['product:price:currency'] || meta['og:price:currency'] || 'GBP',
    price,
    inStock: meta['product:availability'] ? availability(meta['product:availability']) ?? /in ?stock/i.test(meta['product:availability']) : null,
    variants: [],
  };
}

function safePath(u) { try { return new URL(u, 'https://x.invalid').pathname.replace(/\/$/, ''); } catch { return u; } }

export function decode(s) {
  return String(s)
    .replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').trim();
}
