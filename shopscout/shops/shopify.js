// Shops built on Shopify: Crew, Lyle & Scott, Farah, Ted Baker... and most of the shops outside the UK.
// 1. open the shop's search page in the background browser (they build results in the browser),
//    set to the search's country, as a shopper would pick it in the shop's country menu,
// 2. pick the most likely products,
// 3. read each product's own data file (/products/<name>.js — what the shop's pages use)
//    for the exact name, price, photo and stock in every size.
import { withPage } from '../lib/browser.js';
import { linkScore, judge } from '../lib/match.js';
import { searchQueries } from '../lib/parse.js';
import { validCountry, currencyOf, DEFAULT_COUNTRY } from '../lib/countries.js';

const countryCookies = cc => [{ name: 'localization', value: cc }, { name: 'cart_currency', value: currencyOf(cc) }];

// If the shop still shows another country (many pick one from the visitor's location), use the shop's
// own country menu: Shopify's standard /localization form, then reload the search page.
async function chooseCountry(page, cc, url) {
  const now = await page.evaluate(() => ({ country: window.Shopify?.country || null, currency: window.Shopify?.currency?.active || null })).catch(() => ({}));
  if (!now.country || (now.country === cc && now.currency === currencyOf(cc))) return;
  await page.evaluate(async (cc) => {
    const body = new URLSearchParams({ form_type: 'localization', utf8: '✓', _method: 'put', country_code: cc, return_to: '/' });
    await fetch((window.Shopify?.routes?.root || '/') + 'localization', { method: 'POST', body, headers: { 'content-type': 'application/x-www-form-urlencoded' } }).catch(() => {});
  }, cc);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(800);
}

export function shopifyShop(cfg) {
  const searchUrl = cfg.searchUrl || (q => `https://${cfg.domain}/search?q=${encodeURIComponent(q)}&type=product`);
  return {
    kind: 'shopify',
    ...cfg,
    searchUrl,
    browser: true,
    async search(req, { maxPages = cfg.maxPages || 8 } = {}) {
      const cc = validCountry(req.country) || DEFAULT_COUNTRY;
      const currency = currencyOf(cc);
      // these shops' search boxes work best with just colour + item (men's/women's is filtered afterwards)
      const qs = searchQueries(req, { gender: false }).map(x => x.q);
      // Shopify's standard ?country= setting, on top of the cookie (some shops remember the visitor's location)
      const u = new URL(searchUrl(qs[0]));
      u.searchParams.set('country', cc);
      const url = u.href;
      const data = await withPage(url, async page => {
        await chooseCountry(page, cc, url);
        // the shop's own instant search (what its search box uses) gives the most relevant products;
        // one call per phrase ("ski pants", "salopettes"), taking turns between them
        const suggested = await page.evaluate(async (qs) => {
          const lists = await Promise.all(qs.map(async q => {
            try {
              const root = window.Shopify?.routes?.root || '/';
              const r = await fetch(`${root}search/suggest.json?q=${encodeURIComponent(q)}&resources[type]=product&resources[limit]=10`, { headers: { accept: 'application/json' } });
              if (!r.ok) return [];
              const j = await r.json();
              return (j.resources?.results?.products || []).map(p => new URL(p.url, location.origin)).map(u => u.origin + u.pathname);
            } catch { return []; }
          }));
          const out = [];
          for (let i = 0; i < 10; i++) for (const l of lists) if (l[i] && !out.includes(l[i])) out.push(l[i]);
          return out;
        }, qs);
        const onPage = await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href*="/products/"]')]
          .map(a => { try { const u = new URL(a.href); return u.hostname === location.hostname ? u.origin + u.pathname : null; } catch { return null; } })
          .filter(Boolean))]);
        const links = [...new Set([...suggested, ...onPage])];
        const ranked = links.map((u, i) => ({ u, s: linkScore(u, req) + (i < suggested.length ? 2 : 0) - i * 0.01 }))
          .filter(x => x.s > -3).sort((a, b) => b.s - a.s).slice(0, maxPages).map(x => x.u);
        // fetch the product data files one after another, gently
        return page.evaluate(async (urls) => {
          const out = [];
          for (const u of urls) {
            try {
              let r = await fetch(u.replace(/\/$/, '') + '.js', { headers: { accept: 'application/json' } });
              if (r.status === 429) { // the shop asked us to slow down: wait, then try once more
                await new Promise(res => setTimeout(res, 1500));
                r = await fetch(u.replace(/\/$/, '') + '.js', { headers: { accept: 'application/json' } });
              }
              if (r.ok) out.push({ url: u, json: await r.json() });
              else out.push({ url: u, error: r.status });
            } catch (e) { out.push({ url: u, error: String(e) }); }
            await new Promise(res => setTimeout(res, 100));
          }
          return { out, currency: window.Shopify?.currency?.active || null };
        }, ranked);
      }, { cookies: countryCookies(cc), settleMs: 800, country: cc });

      if (data.currency && data.currency !== currency) throw new Error(`shop showed prices in ${data.currency}, not ${currency}`);
      const cards = [];
      const rejected = {};
      for (const { url: u, json: p, error } of data.out) {
        if (error || !p) { rejected.unreadable = (rejected.unreadable || 0) + 1; continue; }
        const opts = (p.options || []).map(o => (typeof o === 'string' ? o : o.name) || '');
        const sizeIdx = opts.findIndex(n => /size|waist/i.test(n));
        const colourIdx = opts.findIndex(n => /colou?r/i.test(n));
        const pick = (v, i) => (i >= 0 ? v[`option${i + 1}`] : null);
        const product = {
          title: p.title,
          brand: p.vendor || null,
          category: p.type || null,
          url: u,
          image: p.featured_image ? (p.featured_image.startsWith('//') ? 'https:' + p.featured_image : p.featured_image) : null,
          currency,
          price: p.price / 100,
          inStock: p.available,
          variants: (p.variants || []).map(v => ({
            size: pick(v, sizeIdx) || (sizeIdx < 0 && opts.length === 1 && !/title/i.test(opts[0]) ? v.option1 : null),
            colour: pick(v, colourIdx),
            price: v.price / 100,
            inStock: !!v.available,
            image: v.featured_image?.src || null,
          })),
        };
        // the shop's colour is often only in the product name or address ("...-in-black")
        const r = judge(product, req, cfg);
        if (r.card) {
          // style-name-only titles ("CIALDAT | BLACK") -> "Cialdat Trousers – Black"
          if (p.type && (p.title.includes('|') || p.title === p.title.toUpperCase()) && !new RegExp(p.type.replace(/s$/i, ''), 'i').test(p.title)) {
            const [name, colour] = p.title.split(/\s*\|\s*/);
            const tc = s => s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
            r.card.title = `${tc(name)} ${p.type.replace(/^(mens?|womens?)\s+/i, '')}${colour ? ' – ' + tc(colour) : ''}`;
          }
          const was = p.compare_at_price > p.price ? p.compare_at_price / 100 : null;
          r.card.wasPrice = was;
          if (r.card.image) r.card.image = r.card.image.replace(/(\?|$)/, m => (m === '?' ? '?width=600&' : '?width=600'));
          cards.push(r.card);
        } else rejected[r.reject] = (rejected[r.reject] || 0) + 1;
      }
      return { cards, looked: data.out.length, rejected };
    },
  };
}
