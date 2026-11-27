// A reader for any shop that publishes product data in its pages:
// 1. open the shop's own search page, 2. pick the most likely product links,
// 3. open each product page and read name, price, photo and sizes.
import { getPage, mapLimit, abs } from '../lib/http.js';
import { itemListUrls, productFromPage } from '../lib/jsonld.js';
import { sizesFromHtml } from '../lib/sizes.js';
import { linkScore, judge } from '../lib/match.js';

export function genericShop(cfg) {
  return {
    kind: 'page',
    ...cfg,
    async search(req, { maxPages = cfg.maxPages || 12 } = {}) {
      const q = [req.gender === 'men' ? 'mens' : req.gender === 'women' ? 'womens' : '', req.colour, req.item || req.raw]
        .filter(Boolean).join(' ');
      const page = await getPage(cfg.searchUrl(q));
      let links = itemListUrls(page.html);
      if (!links.length || cfg.ignoreItemList) {
        links = [...page.html.matchAll(/href="([^"]+)"/g)].map(m => m[1]);
      }
      links = [...new Set(links.map(h => abs(h, page.url)).filter(Boolean).map(u => u.split(/[?#]/)[0]))]
        .filter(u => {
          const x = new URL(u);
          return x.hostname.endsWith(cfg.domain) && (!cfg.productLink || cfg.productLink.test(x.pathname));
        });
      // most promising first, but keep the shop's own order as a tie-break
      const ranked = links.map((u, i) => ({ u, s: linkScore(u, req) - i * 0.01 }))
        .filter(x => x.s > -3).sort((a, b) => b.s - a.s).slice(0, maxPages).map(x => x.u);

      const cards = [];
      const rejected = {};
      await mapLimit(ranked, cfg.concurrency || 5, async (u) => {
        const pdp = await getPage(u);
        const p = productFromPage(pdp.html, pdp.url.split('#')[0]);
        if (p && !p.variants.some(v => v.size)) {
          // no sizes in the structured data: read the size buttons on the page
          const sizes = sizesFromHtml(pdp.html);
          if (sizes.length) p.variants = sizes.map(s => ({ ...s, colour: null, price: p.price, image: null }));
        }
        if (p && !p.colour) {
          // many shops show the chosen colour on the page ("Colour - (Black)")
          const m = pdp.html.match(/class="selected-colou?r[^"]*">\s*([^<]{2,40}?)\s*</i);
          if (m) p.colour = m[1].replace(/^[\s\-–(]+|[\s)]+$/g, '');
        }
        if (p && cfg.fixProduct) cfg.fixProduct(p, pdp.html);
        const r = judge(p, req, cfg);
        if (r.card) {
          // some shops list each size as its own product: show each look once
          if (!cards.some(c => c.image && c.image === r.card.image)) cards.push(r.card);
        } else rejected[r.reject] = (rejected[r.reject] || 0) + 1;
      });
      return { cards, looked: ranked.length, rejected };
    },
  };
}
