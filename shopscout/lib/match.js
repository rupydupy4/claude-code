// Checks a product against the shopper's request and builds the result card.
import { ITEMS } from './parse.js';
import { evaluateSize, matchSize } from './sizes.js';

const OPPOSITE = {
  men: /\b(women|womens|women's|ladies|maternity|girls?)\b|\/womens?\//i,
  women: /\b(men|mens|men's|boys?)\b|\/mens?\//i,
};

export function itemWords(item) {
  return item ? (ITEMS[item] || [item.replace(/s$/, '')]) : [];
}

const KIDS = /\b(kids?|boys?|girls?|baby|babies|toddlers?|infants?|juniors?|children|childrens|child's|youth|\d{1,2}-\d{1,2} ?(?:yrs|years))\b/i;
const LEGWEAR_SPECIALS = ['pyjama', 'pj', 'lounge', 'sleep', 'ski', 'yoga', 'track', 'jogger', 'jogging', 'legging', 'swim', 'fleece', 'thermal', 'waterproof', 'over trouser', 'maternity'];
const EXCLUDE = { trousers: LEGWEAR_SPECIALS, chinos: LEGWEAR_SPECIALS, jeans: ['pyjama', 'maternity'] };

const has = (text, word) => new RegExp(`\\b${word.replace(/[-]/g, '[- ]?')}`, 'i').test(text);

// Score a link/slug before we spend time opening the product page.
export function linkScore(url, req) {
  const s = decodeURIComponent(url).toLowerCase().replace(/[-_/]+/g, ' ');
  let score = 0;
  if (req.colour && has(s, req.colour)) score += 2;
  if (itemWords(req.item).some(w => has(s, w))) score += 3;
  if (req.gender && OPPOSITE[req.gender].test(' ' + s + ' ')) score -= 6;
  if (KIDS.test(s) && !KIDS.test(req.raw || '')) score -= 4;
  return score;
}

const RANK = { in_stock: 0, any: 0, listed: 1, unknown: 2 };

// Returns a result card or null (with a reason) when it doesn't fit the request.
export function judge(p, req, shop) {
  if (!p || !p.title) return { reject: 'unreadable' };
  const text = `${p.title} ${p.url} ${p.category || ''}`;
  if (req.item && !itemWords(req.item).some(w => has(text, w))) return { reject: 'item' };
  // specialist versions only when asked for ("pyjama trousers", "ski trousers"...)
  const special = EXCLUDE[req.item];
  if (special) {
    const hit = special.find(w => has(p.title, w));
    if (hit && !has(req.raw || '', hit)) return { reject: 'item' };
  }
  if (req.gender && OPPOSITE[req.gender].test(' ' + p.title + ' ' + p.url + ' ')) return { reject: 'gender' };
  if (KIDS.test(p.title) && !KIDS.test(req.raw || '')) return { reject: 'kids' };

  // colour: prefer variant colours, else the title / product colour
  let variants = p.variants || [];
  let image = p.image;
  let url = p.url;
  if (req.colour) {
    const wantC = new RegExp(`\\b${req.colour}\\b`, 'i');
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
  if (p.currency && p.currency !== 'GBP') return { reject: 'currency' };
  if (req.maxPrice != null && price > req.maxPrice + 0.001) return { reject: 'price' };
  if (req.minPrice != null && price < req.minPrice - 0.001) return { reject: 'price' };

  return {
    card: {
      shop: shop.name,
      shopId: shop.id,
      title: p.title,
      url,
      image,
      price,
      wasPrice: p.wasPrice || null,
      size: { status: size.status, match: size.match || null, labels: size.labels || [] },
      rank: (RANK[size.status] ?? 3) + (size.match === 'approx' ? 0.5 : 0),
    },
  };
}
