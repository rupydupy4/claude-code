// Checks a product against the shopper's request and builds the result card.
import { ITEMS, STYLES, SOFT_STYLES, COLOUR_FAMILY, brandRegex } from './parse.js';
import { currencyOf } from './countries.js';
import { brandLink } from './brandsites.js';

// "beige" also matches stone / sand / natural... as shops name them
export function colourRegex(colour) {
  const words = COLOUR_FAMILY[colour] || [colour];
  return new RegExp(`\\b(${words.map(w => w.replace(/[- ]/g, '[- ]?')).join('|')})\\b`, 'i');
}
import { evaluateSize, matchSize } from './sizes.js';

// Words a product must contain for the request's item (or the unknown-item keyword).
function wantedWords(req) {
  if (req.item) return itemWords(req.item);
  if (req.keyword) return [req.keyword];
  return [];
}
const styleWords = s => STYLES[s] || [s];

const OPPOSITE = {
  men: /\b(women|womens|women's|ladies|maternity|girls?)\b|\/womens?\//i,
  women: /\b(men|mens|men's|boys?)\b|\/mens?\//i,
};

// (also the French / German words some European ski brands use in their categories)
const MENS = /\b(men|mens|men's|male|gents|gent's|homme|hommes|herren\w*)\b|\/mens?\//i;
const WOMENS = /\b(women|womens|women's|woman|woman's|ladies|ladies'|female|maternity|femme|femmes|damen\w*)\b|\/womens?\//i;

// Ski brands mark sides with a capital letter: "W Revent 2L Jacket", "Revent 3L Jacket M", "Wmns ..."
const SHORT_W = /(^|\s)(W|Wmns|Wms|WMNS)(\s|$)/;
const SHORT_M = /(^|\s)(M|Mns)(\s|$)/;
const shortSide = title => (SHORT_W.test(title || '') ? 'women' : SHORT_M.test(title || '') ? 'men' : null);

// 'men' | 'women' | null (unisex / can't tell) from a product's name, address and category
export function genderOf(text, shop = {}, title = '') {
  const s = ' ' + text + ' ';
  const short = shortSide(title);
  const m = MENS.test(s) || short === 'men', w = WOMENS.test(s) || short === 'women';
  if (m && !w) return 'men';
  if (w && !m) return 'women';
  if (!m && !w && shop.sells) return shop.sells;
  return null;
}

// Several searches at one shop (e.g. "mens ski pants", "womens ski pants", "mens salopettes"...):
// rank each list, then take turns between them so no single search fills every slot.
// buckets: [{ links: [url], gender }]
export function pickBalanced(buckets, req, max, bonus = () => 0) {
  const lists = buckets.map(b => {
    const r = b.gender && !req.gender ? { ...req, gender: b.gender } : req;
    return b.links.map((u, i) => ({ u, s: linkScore(u, r) + bonus(u, i) - i * 0.01 }))
      .filter(x => x.s > -3).sort((a, b) => b.s - a.s);
  });
  const out = [], seen = new Set();
  while (out.length < max && lists.some(l => l.length)) {
    for (const l of lists) {
      while (l.length && seen.has(l[0].u)) l.shift();
      if (l.length && out.length < max) { const x = l.shift(); seen.add(x.u); out.push(x.u); }
    }
  }
  return out;
}

export function itemWords(item) {
  return item ? (ITEMS[item] || [item.replace(/s$/, '')]) : [];
}

const KIDS = /\b(kids?|boys?|girls?|teens?|baby|babies|toddlers?|infants?|juniors?|children|childrens|child's|youth|\d{1,2}-\d{1,2} ?(?:yrs|years))\b/i;
const LEGWEAR_SPECIALS = ['pyjama', 'pj', 'lounge', 'sleep', 'ski', 'yoga', 'track', 'jogger', 'jogging', 'legging', 'swim', 'fleece', 'thermal', 'waterproof', 'over trouser', 'maternity'];
// "trainer socks" / "trainer liners" aren't trainers
const SHOE_EXTRAS = ['sock', 'socks', 'liner', 'liners', 'laces', 'cleaner', 'insole', 'insoles'];
const EXCLUDE = { trousers: LEGWEAR_SPECIALS, chinos: LEGWEAR_SPECIALS, jeans: ['pyjama', 'maternity'], trainers: SHOE_EXTRAS,
  // "Polo Bear T-Shirt", "Polo Sport Hoodie" aren't polo shirts
  polo: ['t-shirt', 'tee', 'sweatshirt', 'hoodie', 'jumper', 'sweater', 'jacket', 'cap', 'hat', 'rugby', 'socks'] };

const has = (text, word) => new RegExp(`\\b${word.replace(/[-]/g, '[- ]?')}`, 'i').test(text);

// Score a link/slug before we spend time opening the product page.
export function linkScore(url, req) {
  const s = decodeURIComponent(url).toLowerCase().replace(/[-_/]+/g, ' ');
  let score = 0;
  if (req.colour && colourRegex(req.colour).test(s)) score += 2;
  if (req.brand && brandRegex(req.brand).test(s)) score += 2;
  if (wantedWords(req).some(w => has(s, w))) score += 3;
  for (const st of req.styles || []) if (styleWords(st).some(w => has(s, w))) score += 1.5;
  for (const w of req.modifiers || []) if (has(s, w.replace(/s$/, ''))) score += 1;
  if (req.gender && OPPOSITE[req.gender].test(' ' + s + ' ')) score -= 6;
  if (KIDS.test(s) && !KIDS.test(req.raw || '')) score -= 4;
  return score;
}

const RANK = { in_stock: 0, any: 0, listed: 1, unknown: 2 };

// Returns a result card or null (with a reason) when it doesn't fit the request.
export function judge(p, req, shop) {
  if (!p || !p.title) return { reject: 'unreadable' };
  const text = `${p.title} ${p.url} ${p.category || ''}`;
  // a named brand must be the product's brand (shop's brand field, or in the name / address)
  if (req.brand) {
    const named = brandRegex(req.brand);
    // (a brand's own shop counts too: Goldbergh's brand field is a stock code, not "Goldbergh")
    const ownShop = named.test(shop.name || '');
    // when the shop names another maker, the brand only counts in the product name as the maker
    // ("Dope Snow ..." or a collaboration "Carhartt WIP x Nike Hoodie"), not as a word in it ("Dope Graphic Tee")
    const src = named.source.replace(/^\(\^\|\[\^a-z\]\)/, '').replace(/\(\$\|\[\^a-z\]\)$/, '');
    // the shop's own label ("Fashion Nova" at Fashion Nova): only a collaboration counts
    const shopWord = String(shop.name || '').toLowerCase().split(/[\s.:]+/)[0];
    const house = !!(p.brand && shopWord && p.brand.toLowerCase().includes(shopWord));
    const collab = `(^|[^a-z])x\\s+(${src})(?![a-z])|(^|[^a-z])(${src})\\s+x(?![a-z])`;
    const asMaker = new RegExp(house ? collab : `^\\s*(${src})(?![a-z])|${collab}`, 'i');
    if (!ownShop && !(p.brand ? named.test(p.brand) || asMaker.test(p.title) : named.test(`${p.title} ${decodeURIComponent(p.url).replace(/[-_/]+/g, ' ')}`))) return { reject: 'brand' };
  }
  if (req.model && !new RegExp(`(^|[^0-9])${req.model.replace(/\s+/g, '[- ]?')}($|[^0-9])`, 'i').test(`${p.title} ${p.url}`)) return { reject: 'model' };
  const wanted = wantedWords(req);
  // the brand's own name doesn't count as the item ("Polo Ralph Lauren Flannel Shirt" isn't a polo)
  const itemText = req.brand ? text.replace(new RegExp(brandRegex(req.brand).source, 'gi'), ' ') : text;
  if (wanted.length && !wanted.some(w => has(itemText, w))) return { reject: 'item' };
  // specialist versions only when asked for ("pyjama trousers", "ski trousers"...)
  const special = EXCLUDE[req.item];
  if (special) {
    const hit = special.find(w => has(p.title, w));
    if (hit && !has(req.raw || '', hit)) return { reject: 'item' };
  }
  // style words asked for ("linen", "wide leg", "sequin") must be there; looser ones ("smart", "slim") only rank
  let styleBonus = 0;
  for (const st of req.styles || []) {
    const ok = styleWords(st).some(w => has(text, w));
    if (SOFT_STYLES.has(st)) { if (ok) styleBonus += 0.2; }
    else if (!ok) return { reject: 'style' };
  }
  for (const w of req.modifiers || []) if (has(text, w.replace(/s$/, ''))) styleBonus += 0.2;
  if (req.gender && OPPOSITE[req.gender].test(' ' + p.title + ' ' + p.url + ' ')) return { reject: 'gender' };
  const short = shortSide(p.title);
  if (req.gender && short && short !== req.gender) return { reject: 'gender' };
  // the shop's own category / tags ("Womens Snow Jackets") when they clearly say one side
  if (req.gender && p.category) {
    const c = ' ' + p.category + ' ', m = MENS.test(c), w = WOMENS.test(c);
    if ((req.gender === 'men' && w && !m) || (req.gender === 'women' && m && !w)) return { reject: 'gender' };
  }
  if (KIDS.test(`${p.title} ${p.category || ''}`) && !KIDS.test(req.raw || '')) return { reject: 'kids' };

  // colour: prefer variant colours, else the title / product colour
  let variants = p.variants || [];
  let image = p.image;
  let url = p.url;
  if (req.colour) {
    const wantC = colourRegex(req.colour);
    const coloured = variants.filter(v => v.colour);
    if (coloured.length) {
      const hits = coloured.filter(v => wantC.test(v.colour));
      if (!hits.length && !wantC.test(p.title)) return { reject: 'colour' };
      if (hits.length) {
        variants = variants.filter(v => !v.colour || wantC.test(v.colour));
        image = hits.find(v => v.image)?.image || image;
        // link straight to the matching colour when the shop gives a colour link on the same page
        const vu = hits.find(v => v.url)?.url;
        if (vu && vu.split('#')[0].split('?')[0] === p.url.split('#')[0].split('?')[0]) url = vu;
      }
    } else if (!wantC.test(`${p.title} ${p.colour || ''} ${p.url}`)) {
      // last resort: shops often name the photo after the colour (".../chinos-black.jpg")
      const file = (p.image || '').split('?')[0].split('/').pop().replace(/[-_.]/g, ' ');
      if (p.colour || !wantC.test(file)) return { reject: 'colour' };
    }
  }

  let size = evaluateSize(variants, req.size);
  if (size.status === 'unknown' && req.size) {
    // some shops list each size as its own product: "Black Twill Trousers W38 L29", "Chinos 38L"
    const t = p.title.match(/\bW\s?\d{2}(?:\s*L\s?\d{2})?\b|\b\d{2}\s?(?:S|R|L|Short|Regular|Long)\b/i)
      || (req.size.kind === 'number' ? p.title.match(/(?<=\s)\d{1,2}$/) : null);
    if (t) {
      const m = matchSize(t[0], req.size);
      if (!m) return { reject: 'size' };
      size = { status: p.inStock ? 'in_stock' : 'listed', match: m, labels: [t[0]] };
    }
  }
  if (size.status === 'not_made' || size.status === 'out_of_stock') return { reject: 'size' };

  // price of the matching variant when we know it
  const pool = (size.variants || variants).map(v => v.price).filter(x => x != null);
  const price = pool.length ? Math.min(...pool) : p.price;
  if (price == null) return { reject: 'price unknown' };
  // prices must be in the search country's currency (a UK search never shows euro prices, and so on)
  const currency = currencyOf(req.country);
  if (p.currency && p.currency !== currency) return { reject: 'currency' };
  if (req.maxPrice != null && price > req.maxPrice + 0.001) return { reject: 'price' };
  if (req.minPrice != null && price < req.minPrice - 0.001) return { reject: 'price' };

  // searched for a big brand: the card opens the brand's own website (searched for this product),
  // unless this shop is the brand's own store
  const own = req.brand && brandRegex(req.brand).test(shop.name || '');
  const official = req.brand && !own ? brandLink(req.brand, p.title, req.country, new RegExp(brandRegex(req.brand).source, 'gi')) : null;

  return {
    card: {
      shop: shop.name,
      brandUrl: official?.url || null,
      brandSite: official?.site || null,
      shopId: shop.id,
      title: p.title,
      // the maker, when it isn't the shop itself (shown on the card: "Goodhood · Nike")
      brand: p.brand && p.brand.toLowerCase() !== String(shop.name || '').toLowerCase() ? p.brand : null,
      // a product only found by the "mens ..." (or "womens ...") search is taken to be that side
      gender: req.gender || genderOf(text, shop, p.title) || p.genderHint || null,
      url,
      image,
      price,
      currency,
      wasPrice: p.wasPrice || null,
      size: { status: size.status, match: size.match || null, labels: size.labels || [] },
      rank: (RANK[size.status] ?? 3) + (size.match === 'approx' ? 0.5 : 0) - Math.min(styleBonus, 0.4),
    },
  };
}
