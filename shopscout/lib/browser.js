// A real background browser (the Microsoft Edge already installed on Windows), for shops
// that only build their product lists inside the browser. It visits pages like a normal shopper:
// no tricks to hide that it is automated, and shops that refuse are left alone.
import { chromium } from 'playwright';
import { COUNTRIES, DEFAULT_COUNTRY, validCountry } from './countries.js';

let browserPromise = null;
// One browser session per country, each with its own cookies, language and time zone, so a shop's
// "United States / $" choice never leaks into a UK search at the same shop.
const contexts = new Map();

async function getContext(country) {
  const cc = validCountry(country) || DEFAULT_COUNTRY;
  if (!browserPromise) {
    // Windows: the Edge that comes with it. Linux servers / Docker: SHOPSCOUT_BROWSER=chromium (Playwright's own).
    const choice = process.env.SHOPSCOUT_BROWSER || (process.platform === 'win32' ? 'msedge' : 'chromium');
    browserPromise = chromium.launch(choice === 'chromium' ? {} : { channel: choice })
      .catch(e => { browserPromise = null; throw e; });
  }
  const browser = await browserPromise;
  if (!contexts.has(cc)) {
    contexts.set(cc, (async () => {
      const c = COUNTRIES[cc];
      const context = await browser.newContext({ locale: c.locale, timezoneId: c.timezone, viewport: { width: 1366, height: 900 } });
      // Skip what we don't need (pictures, fonts, adverts, tracking, chat widgets):
      // only the shop's own files and its shop platform's files are loaded.
      await context.route('**/*', route => {
        const req = route.request();
        const t = req.resourceType();
        if (['image', 'media', 'font'].includes(t)) return route.abort();
        if (t === 'document') return route.continue();
        let host = '', pageHost = '';
        try { host = new URL(req.url()).hostname; pageHost = new URL(req.frame().url()).hostname; } catch { /* ignore */ }
        // the "site" part of a host name, allowing for two-part endings (.co.uk, .com.au, .co.nz)
        const site = h => { const p = h.split('.'); return p.slice(/^(co|com|org|net)$/.test(p[p.length - 2]) ? -3 : -2).join('.'); };
        const own = !pageHost || site(host) === site(pageHost) || /(^|\.)shopify(cdn)?\.com$|(^|\.)shopifycdn\.net$/.test(host);
        return own ? route.continue() : route.abort();
      });
      return context;
    })().catch(e => { contexts.delete(cc); throw e; }));
  }
  return contexts.get(cc);
}

// Open a page and run `fn` inside it. waitFor: CSS selector to wait for (optional).
// country: which country's browser session to use (cookies, language, time zone).
export async function withPage(url, fn, { waitFor, settleMs = 2500, timeout = 30000, cookies, country } = {}) {
  const ctx = await getContext(country);
  // e.g. the shop's own "UK / £" country choice, as a shopper would pick it
  if (cookies?.length) {
    const host = new URL(url).hostname;
    await ctx.addCookies(cookies.map(c => ({ domain: host, path: '/', ...c })));
  }
  const page = await ctx.newPage();
  try {
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
    const status = resp?.status() ?? 0;
    if (status >= 400) throw new Error(`shop replied ${status}`);
    if (waitFor) await page.waitForSelector(waitFor, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(settleMs);
    try {
      return await fn(page);
    } catch (e) {
      // the shop redirected (e.g. to its UK store) while we were reading: wait for the new page, try once more
      if (!/context was destroyed|navigat/i.test(e.message)) throw e;
      await page.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(settleMs);
      return await fn(page);
    }
  } finally {
    await page.close().catch(() => {});
  }
}

// Read product cards from a rendered search page: for each product link, find the card
// around it with a price and a picture.
export async function readTiles(page, linkPattern) {
  return page.evaluate((src) => {
    const re = new RegExp(src);
    const out = new Map();
    const priceRe = /£\s?(\d{1,4}(?:,\d{3})*(?:\.\d{2})?)/g;
    for (const a of document.querySelectorAll('a[href]')) {
      let u;
      try { u = new URL(a.href); } catch { continue; }
      if (u.hostname !== location.hostname || !re.test(u.pathname)) continue;
      const key = u.origin + u.pathname;
      if (out.has(key)) continue;
      // climb to the smallest ancestor that contains a price
      let el = a, card = null;
      for (let i = 0; i < 8 && el; i++, el = el.parentElement) {
        if (/£\s?\d/.test(el.innerText || '')) { card = el; break; }
      }
      if (!card) continue;
      const prices = [...(card.innerText || '').matchAll(priceRe)].map(m => parseFloat(m[1].replace(/,/g, '')));
      if (!prices.length) continue;
      const img = card.querySelector('img');
      const imgSrc = img && (img.currentSrc || img.src || img.getAttribute('data-src') || (img.getAttribute('srcset') || '').split(' ')[0]);
      const title = (a.getAttribute('aria-label') || a.title || '').trim()
        || [...card.querySelectorAll('h2,h3,h4,[class*="title" i],[class*="name" i]')].map(e => e.innerText.trim()).find(Boolean)
        || (a.innerText || '').trim().split('\n')[0];
      out.set(key, {
        url: key,
        title: (title || '').replace(/\s+/g, ' ').slice(0, 140),
        price: Math.min(...prices),
        wasPrice: prices.length > 1 ? Math.max(...prices) : null,
        image: imgSrc ? new URL(imgSrc, location.href).href : null,
      });
    }
    return [...out.values()];
  }, linkPattern.source);
}

export async function closeBrowser() {
  if (browserPromise) { const b = await browserPromise.catch(() => null); await b?.close(); browserPromise = null; }
  contexts.clear();
}
