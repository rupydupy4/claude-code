// Marks & Spencer: its search page and product pages carry full data,
// including stock for every size, so we read those directly.
import { getPage, mapLimit } from '../lib/http.js';
import { judge, linkScore, colourRegex } from '../lib/match.js';
import { searchQueries } from '../lib/parse.js';

const IMG = id => `https://assets.digitalcontent.marksandspencer.app/image/upload/w_600,q_auto,f_auto/${id}`;

function nextData(html) {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  return m ? JSON.parse(m[1]) : null;
}

function firstNumber(o) {
  if (o == null) return null;
  if (typeof o === 'number') return o;
  if (typeof o === 'object') {
    for (const k of ['amount', 'currentPrice', 'minPrice', 'min', 'value']) if (typeof o[k] === 'number') return o[k];
    for (const v of Object.values(o)) { const n = firstNumber(v); if (n != null) return n; }
  }
  return null;
}

const mainAsset = v => (v?.mediaAssets || []).find(a => a.type === 'Main')?.assetId || v?.mediaAssets?.[0]?.assetId;

export const marks = {
  id: 'mands',
  kind: 'custom',
  name: 'Marks & Spencer',
  domain: 'marksandspencer.com',
  async search(req, { maxPages = 10 } = {}) {
    const queries = searchQueries(req, { shop: marks });
    const lists = await Promise.all(queries.map(async ({ q, gender }) => {
      try {
        const page = await getPage(`https://www.marksandspencer.com/search?searchTerm=${encodeURIComponent(q)}`);
        const data = nextData(page.html);
        return (data?.props?.pageProps?.serverSideGqlResponseFed?.searchResultData?.search?.results?.products || []).map(p => ({ p, gender }));
      } catch { return []; }
    }));
    // take turns between the searches (men's / women's...), one entry per product
    const list = [], seenIds = new Set();
    for (let i = 0; lists.some(l => i < l.length); i++) {
      for (const l of lists) {
        const x = l[i]; if (!x) continue;
        const id = x.p.id || x.p.seoPath || x.p.title;
        if (!seenIds.has(id)) { seenIds.add(id); list.push(x); }
      }
    }
    const wantC = req.colour ? colourRegex(req.colour) : null;

    const candidates = list.map(({ p, gender }, i) => {
      const colourVariant = wantC ? (p.variants || []).find(v => wantC.test(v.colour || '')) : p.variants?.[0];
      const path = (p.seoPath || '').split('?')[0];
      const colourParam = (colourVariant?.colour || '').toUpperCase();
      return {
        p, colourVariant, i, gender,
        url: `https://www.marksandspencer.com${path}${colourParam ? `?color=${encodeURIComponent(colourParam)}` : ''}`,
        price: firstNumber(p.price?.listPrice) ?? firstNumber(p.price) ?? colourVariant?.price,
      };
    // products with no colours listed here are kept: their colour is checked on their own page
    }).filter(c => !wantC || c.colourVariant || !(c.p.variants || []).length)
      .filter(c => req.maxPrice == null || c.price == null || c.price <= req.maxPrice + 0.001)
      .map(c => ({ ...c, s: linkScore(`${c.p.title} ${c.p.productDefinition || ''} ${c.url}`, c.gender && !req.gender ? { ...req, gender: c.gender } : req) - c.i * 0.01 }))
      .filter(c => c.s > -3)
      .sort((a, b) => b.s - a.s)
      .slice(0, maxPages);

    const cards = [];
    const rejected = {};
    await mapLimit(candidates, 5, async (c) => {
      let variants = [];
      // open the product page for per-size stock
      try {
        const pdp = await getPage(c.url);
        const d = nextData(pdp.html)?.props?.pageProps?.productDetails;
        for (const v of d?.variants || []) {
          for (const s of v.skus || []) {
            const size = [s.size?.primarySize, s.size?.secondarySize].filter(Boolean).join(' ');
            variants.push({
              size: size || null,
              colour: v.colour || null,
              price: s.price?.currentPrice ?? null,
              inStock: s.inventory ? (s.inventory.quantity > 0) : null,
              image: v.assets?.[0]?.url || null,
            });
          }
        }
      } catch { /* fall back to search-page data */ }
      if (!variants.length) {
        variants = (c.p.variants || []).map(v => ({ size: null, colour: v.colour, price: v.price, inStock: null, image: null }));
      }
      const product = {
        title: `${c.p.title}`,
        url: c.url,
        image: mainAsset(c.colourVariant) ? IMG(mainAsset(c.colourVariant)) : null,
        currency: 'GBP',
        price: c.price,
        genderHint: c.gender,
        variants: variants.map(v => ({ ...v, image: null })),
      };
      const r = judge(product, req, marks);
      if (r.card) { r.card.image = product.image; cards.push(r.card); }
      else rejected[r.reject] = (rejected[r.reject] || 0) + 1;
    });
    return { cards, looked: candidates.length, rejected };
  },
};
