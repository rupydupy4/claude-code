// For shops whose search results only appear in a browser and whose product pages don't
// publish data (e.g. Charles Tyrwhitt): read name, price and photo from the result cards.
// Sizes can't be checked this way, so cards say "check size on shop's site".
import { withPage, readTiles } from '../lib/browser.js';
import { linkScore, judge } from '../lib/match.js';
import { searchText } from '../lib/parse.js';

export function browserTilesShop(cfg) {
  return {
    kind: 'cards',
    ...cfg,
    browser: true,
    async search(req) {
      const q = searchText(req, { gender: false });
      // reads £ prices from the cards, so these shops are UK-only (no `countries` set)
      const tiles = await withPage(cfg.searchUrl(q), page => readTiles(page, cfg.productLink), { settleMs: cfg.settleMs || 2500, country: 'GB' });
      const cards = [];
      const rejected = {};
      for (const t of tiles.slice(0, 40)) {
        let title = (t.title || '').replace(/\.\s*(Price|Product info|Colou?r)\b.*$/i, '').trim();
        // colour-swatch links carry only the colour name: use the product address instead
        if (title.length < 15 || !/[a-z]{3,}\s+[a-z]{3,}/i.test(title)) {
          const slug = new URL(t.url).pathname.split('/').filter(Boolean).slice(-2, -1)[0] || '';
          title = slug.replace(/-+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        }
        const product = { title, url: t.url, image: t.image, currency: 'GBP', price: t.price, inStock: null, variants: [] };
        const r = judge(product, req, cfg);
        if (r.card) {
          r.card.wasPrice = t.wasPrice && t.wasPrice > t.price ? t.wasPrice : null;
          if (!cards.some(c => c.url === r.card.url)) cards.push(r.card);
        } else rejected[r.reject] = (rejected[r.reject] || 0) + 1;
      }
      // keep the shop's own order, but don't flood the results
      cards.sort((a, b) => linkScore(b.url, req) - linkScore(a.url, req));
      return { cards: cards.slice(0, 12), looked: tiles.length, rejected };
    },
  };
}
