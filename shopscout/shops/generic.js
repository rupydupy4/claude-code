// A reader for any shop that publishes product data in its pages:
// 1. open the shop's own search page (several searches when it helps: men's + women's, "ski pants" + "salopettes"),
// 2. pick the most likely product links, taking turns between those searches,
// 3. open each product page and read name, price, photo and sizes.
import { getPage, mapLimit, abs } from '../lib/http.js';
import { itemListUrls, productFromPage } from '../lib/jsonld.js';
import { sizesFromHtml } from '../lib/sizes.js';
import { judge, pickBalanced } from '../lib/match.js';
import { searchQueries } from '../lib/parse.js';

// which side(s) found each link: a link found only by the "mens ..." search is probably menswear
export function genderHints(buckets) {
  const sides = new Map();
  for (const b of buckets) for (const u of b.links) {
    if (!sides.has(u)) sides.set(u, new Set());
    sides.get(u).add(b.gender);
  }
  const hint = new Map();
  for (const [u, s] of sides) if (s.size === 1 && [...s][0]) hint.set(u, [...s][0]);
  return hint;
}

export function genericShop(cfg) {
  return {
    kind: 'page',
    ...cfg,
    async search(req, { maxPages = cfg.maxPages || 12 } = {}) {
      const queries = searchQueries(req, { shop: cfg });
      const pages = await Promise.all(queries.map(({ q }) => getPage(cfg.searchUrl(q)).catch(e => ({ error: e }))));
      if (pages.every(p => p.error)) throw pages[0].error;

      const buckets = pages.map((page, i) => {
        if (page.error) return { links: [], gender: queries[i].gender };
        let links = itemListUrls(page.html);
        if (!links.length || cfg.ignoreItemList) {
          links = [...page.html.matchAll(/href="([^"]+)"/g)].map(m => m[1]);
        }
        links = [...new Set(links.map(h => abs(h, page.url)).filter(Boolean).map(u => u.split(/[?#]/)[0]))]
          .filter(u => {
            const x = new URL(u);
            return x.hostname.endsWith(cfg.domain) && (!cfg.productLink || cfg.productLink.test(x.pathname));
          });
        return { links, gender: queries[i].gender };
      });
      // a few more product pages when the results are split between searches
      const ranked = pickBalanced(buckets, req, queries.length > 1 ? Math.round(maxPages * 4 / 3) : maxPages);
      const hints = genderHints(buckets);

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
        if (p) p.genderHint = hints.get(u) || null;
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
