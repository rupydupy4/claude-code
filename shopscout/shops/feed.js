// A shop whose products come from an affiliate product feed (searched in memory: fast, no page reading).
import { loadProducts } from '../lib/feeds.js';
import { judge, itemWords, colourRegex } from '../lib/match.js';

const has = (text, w) => new RegExp(`\\b${w.replace(/[-]/g, '[- ]?')}`, 'i').test(text);

export function feedShop(cfg) {
  return {
    kind: 'feed',
    ...cfg,
    async search(req) {
      const products = loadProducts(cfg.id);
      const words = req.item ? itemWords(req.item) : req.keyword ? [req.keyword] : [];
      const colour = req.colour ? colourRegex(req.colour) : null;
      const cards = [];
      const rejected = {};
      let looked = 0;
      for (const x of products) {
        const text = `${x.t} ${x.cat || ''}`;
        // quick pre-checks before the full check
        if (words.length && !words.some(w => has(text, w))) continue;
        if (colour && !colour.test(`${x.t} ${x.c || ''}`)) continue;
        if (req.maxPrice != null && x.p > req.maxPrice) continue;
        if (req.gender && x.g && !new RegExp(req.gender === 'men' ? '\\b(men|male|mens|unisex)' : '\\b(women|female|womens|ladies|unisex)').test(x.g)) continue;
        looked++;
        const product = {
          title: x.b && !x.t.toLowerCase().includes(x.b.toLowerCase()) ? `${x.b} ${x.t}` : x.t,
          url: x.u, image: x.i || null, currency: 'GBP', price: x.p, wasPrice: x.w || null,
          colour: x.c || null, category: x.cat || null, inStock: x.k === undefined ? null : !!x.k,
          variants: (x.s || []).map(s => ({ size: s, colour: null, price: x.p, inStock: x.k === undefined ? null : !!x.k })),
        };
        const r = judge(product, req, cfg);
        if (r.card) { r.card.wasPrice = x.w && x.w > x.p ? x.w : null; cards.push(r.card); }
        else rejected[r.reject] = (rejected[r.reject] || 0) + 1;
        if (cards.length >= 200) break;
      }
      cards.sort((a, b) => a.rank - b.rank || a.price - b.price);
      return { cards: cards.slice(0, 24), looked, rejected };
    },
  };
}
