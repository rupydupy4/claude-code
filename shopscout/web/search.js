// Searching shops straight from the shopper's browser (no server).
// Uses each Shopify shop's public storefront search, which shows prices in the chosen country's currency.
// Request reading and matching are the same code the server version uses (lib/parse.js, lib/match.js).
import { parseRequest, withCountry, searchQueries, searchText, hasSomethingToFind } from './lib/parse.js';
import { judge, linkScore } from './lib/match.js';
import { currencyOf } from './lib/countries.js';
import { brandHome } from './lib/brandsites.js';
import { shopsIn } from './shops.js';

const API = 'api/2025-01/graphql.json';
const PER_TERM = 16;       // products asked for per search phrase
const MAX_CHECK = 14;      // products per shop looked at closely (sizes / colours)
const SHOP_TIMEOUT = 15000;
const AT_ONCE = 10;        // shops searched at the same time

async function gql(host, query, signal) {
  const res = await fetch(`https://${host}/${API}`, {
    method: 'POST', signal,
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`shop answered ${res.status}`);
  const j = await res.json();
  if (!j.data) throw new Error(j.errors?.[0]?.message || 'no data');
  return j.data;
}

const str = s => JSON.stringify(String(s));
const BASIC = `id title handle vendor productType tags onlineStoreUrl availableForSale
  featuredImage { url(transform: {maxWidth: 600}) }
  priceRange { minVariantPrice { amount currencyCode } }
  compareAtPriceRange { maxVariantPrice { amount } }`;
const VARIANTS = `variants(first: 80) { nodes { availableForSale selectedOptions { name value }
  price { amount currencyCode } compareAtPrice { amount } image { url(transform: {maxWidth: 600}) } } }`;

// men's/women's tags ("womens", "Gender: Men") help tell which side a product is
// ...and ski / snow tags ("Ski Jackets", "Snow Outerwear") help ski shops' products count as skiwear
// Shops write these many ways: "all-mens", "div-WOMEN", "gender:Men", "DOUDOUNES_FEMME", "Herrenjacken"
// (Fusalp's "CODE_GENRE_F" / "_H" = femme / homme; "TEEN GIRLS" / "kids" keep children's items out)
const sideTags = tags => (tags || []).map(t => t.replace(/[_:/|-]+/g, ' ').replace(/\bgenre f\b/i, 'women').replace(/\bgenre h\b/i, 'men')).filter(t => t.length < 48
  && /\b(mens?|womens?|woman|ladies|male|female|femmes?|hommes?|herren\w*|damen\w*|ski|snow|snowboard|outerwear|shell|insulated|teens?|girls|boys|kids|youth|juniors?|toddlers?)\b/i.test(t)).join(' ');

function toProduct(p, host) {
  const price = +p.priceRange.minVariantPrice.amount;
  const was = +(p.compareAtPriceRange?.maxVariantPrice?.amount || 0);
  const product = {
    title: p.title,
    brand: p.vendor || null,
    category: [p.productType, sideTags(p.tags)].filter(Boolean).join(' ') || null,
    url: p.onlineStoreUrl || `https://${host}/products/${p.handle}`,
    image: p.featuredImage?.url || null,
    currency: p.priceRange.minVariantPrice.currencyCode,
    price,
    wasPrice: was > price ? was : null,
    inStock: p.availableForSale,
    variants: [],
  };
  if (p.variants) {
    product.variants = p.variants.nodes.map(v => {
      const opt = re => v.selectedOptions.find(o => re.test(o.name))?.value || null;
      const only = v.selectedOptions.length === 1 && !/title/i.test(v.selectedOptions[0].name) ? v.selectedOptions[0].value : null;
      return {
        size: opt(/size|waist/i) || (opt(/colou?r/i) ? null : only),
        colour: opt(/colou?r/i),
        price: +v.price.amount,
        wasPrice: v.compareAtPrice ? +v.compareAtPrice.amount : null,
        inStock: !!v.availableForSale,
        image: v.image?.url || null,
      };
    });
  }
  return product;
}

// Ski specialists often name a ski jacket just "Revent 3L Jacket": at those shops, any jacket or
// trousers counts as skiwear when skiwear is what's wanted.
const SKI_ITEMS = { 'ski jacket': ['jacket', 'jackets'], 'ski trousers': ['pants', 'trousers'] };
function skiTag(product, shop, req) {
  if (!shop.snow || !SKI_ITEMS[req.item]) return product;
  const t = `${product.title} ${product.category || ''}`;
  // fleeces, mid-layers, gilets and hoodies aren't ski jackets, even at a ski shop
  if (/\b(fleece|sherpa|mid ?-?layer|midlayer|gilet|vest|hoodie|hoody|sweater|t-?shirt|tee|base ?layer|overshirt|shirt)\b/i.test(t)) return product;
  // ...and a plain "Roots Jacket" might be casual: it needs a ski sign (the shop's ski/snow/shell labels,
  // or tech words like 2L / 3L / Gore-Tex / insulated / waterproof in the name)
  if (!/\b(ski|snow|snowboard|shell|insulated|insulator|insulation|gore-?tex|gtx|waterproof|anorak|bibs?|salopettes?|puff|puffer|down|\d(\.\d)?\s?l)\b/i.test(t)) return product;
  if (req.item === 'ski jacket' && /\b(jacket|jkt|anorak|shell|parka|coat|smock|insulator|puffer)\b/i.test(t)) product.category = `${product.category || ''} ski jacket`;
  if (req.item === 'ski trousers' && /\b(pants?|bibs?|trousers?|salopettes?|bottoms?)\b/i.test(t)) product.category = `${product.category || ''} ski pant`;
  return product;
}

// "CIALDAT | BLACK" (style name only) -> "Cialdat Trousers – Black"; "BLOCK HOOD" -> "Block Hood"
const tc = s => s.toLowerCase().replace(/(^|[\s(\[/-])(\w)/g, (m, a, b) => a + b.toUpperCase());
function tidyTitle(title, type) {
  if (title.includes('|') && type && !new RegExp(type.replace(/s$/i, ''), 'i').test(title)) {
    const [name, colour] = title.split(/\s*\|\s*/);
    return `${tc(name)} ${type.replace(/^(mens?|womens?)\s+/i, '')}${colour ? ' – ' + tc(colour) : ''}`;
  }
  return /[a-z]/.test(title) ? title : tc(title);
}

export async function searchShop(shop, req, outer) {
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  outer?.addEventListener('abort', stop);
  const timer = setTimeout(stop, SHOP_TIMEOUT);
  try {
    const cc = req.country;
    // these shops' search works best with colour + item; men's/women's is sorted out afterwards
    let terms = [...new Set(searchQueries(req, { gender: false }).map(x => x.q))].slice(0, 3);
    // at a ski specialist, also search the plain word ("jacket"), since their names often leave out "ski"
    if (shop.snow && SKI_ITEMS[req.item]) {
      const plain = searchText({ ...req, item: null, keyword: null, keywordSearch: SKI_ITEMS[req.item][0] }, { gender: false, term: SKI_ITEMS[req.item][0] });
      terms = [...new Set([terms[0], plain, ...terms.slice(1)])].slice(0, 3);
    }
    const prod = p => skiTag(toProduct(p, shop.host), shop, req);
    const data = await gql(shop.host, `query @inContext(country: ${cc}) { ${terms.map((t, i) =>
      `s${i}: search(query: ${str(t)}, first: ${PER_TERM}, types: PRODUCT, unavailableProducts: HIDE) { nodes { ... on Product { ${BASIC} } } }`).join(' ')} }`, ctl.signal);

    // take turns between the phrases ("ski pants", "salopettes"), skipping repeats
    const lists = terms.map((_, i) => data[`s${i}`]?.nodes || []);
    const seen = new Set(), found = [];
    for (let i = 0; i < PER_TERM; i++) for (const l of lists) {
      const p = l[i];
      if (p && !seen.has(p.id)) { seen.add(p.id); found.push(p); }
    }
    if (found.length && found[0].priceRange.minVariantPrice.currencyCode !== currencyOf(cc)) {
      throw new Error(`shop showed prices in ${found[0].priceRange.minVariantPrice.currencyCode}`);
    }

    // first pass on name, type and price alone; colour and size need each product's options
    const loose = { ...req, colour: null, size: null, minPrice: null };
    let keep = found.filter(p => p.availableForSale && judge(prod(p), loose, shop).card)
      .map((p, i) => ({ p, s: linkScore(`${p.title} ${p.handle}`, req) - i * 0.01 }))
      .sort((a, b) => b.s - a.s).slice(0, MAX_CHECK).map(x => x.p);

    if (keep.length && (req.colour || req.size || req.minPrice != null)) {
      const d = await gql(shop.host, `query @inContext(country: ${cc}) { nodes(ids: [${keep.map(p => str(p.id)).join(',')}]) { ... on Product { ${BASIC} ${VARIANTS} } } }`, ctl.signal);
      keep = (d.nodes || []).filter(Boolean);
    }

    const cards = [];
    for (const p of keep) {
      const product = prod(p);
      const r = judge(product, req, shop);
      if (!r.card) continue;
      r.card.title = tidyTitle(r.card.title, p.productType);
      if (!r.card.wasPrice && product.wasPrice) r.card.wasPrice = product.wasPrice;
      cards.push(r.card);
    }
    return { ok: true, cards };
  } catch (e) {
    if (outer?.aborted) throw e;
    return { ok: false, cards: [], error: ctl.signal.aborted ? 'too slow' : String(e.message || e) };
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener('abort', stop);
  }
}

// Runs a whole search, reporting as it goes: {type:'parsed'}, {type:'shop'} per shop, {type:'done'}.
export async function searchAll(text, chosenCountry, emit, signal) {
  const parsed = withCountry(parseRequest(text), chosenCountry);
  emit({ type: 'parsed', parsed });
  if (!hasSomethingToFind(parsed)) {
    emit({ type: 'done', note: 'Tell me what you are looking for, e.g. "black trousers".' });
    return;
  }
  const queue = shopsIn(parsed.country).filter(s => !(parsed.gender && s.sells && s.sells !== parsed.gender));
  for (const s of shopsIn(parsed.country)) {
    if (!queue.includes(s)) emit({ type: 'shop', shop: s.id, skipped: parsed.gender === 'men' ? "women's only" : "men's only", cards: [] });
  }
  let found = 0;
  const worker = async () => {
    while (queue.length) {
      if (signal?.aborted) return;
      const shop = queue.shift();
      const r = await searchShop(shop, parsed, signal);
      if (signal?.aborted) return;
      found += r.cards.length;
      emit({ type: 'shop', shop: shop.id, ...r });
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  if (signal?.aborted) return;
  // a brand none of our shops sell (its own site blocks apps): point to the brand's own site instead
  const home = !found && parsed.brand ? brandHome(parsed.brand, parsed.country, [parsed.colour, parsed.item || parsed.keyword].filter(Boolean).join(' ')) : null;
  emit({ type: 'done', brandHome: home ? { ...home, brand: parsed.brand } : null });
}
