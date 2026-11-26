// Opens each shop's search page in a real (headless) browser, exactly as a visitor would,
// and reports whether product links and prices appear. No tricks to hide that it's automated.
// node tools/browser-survey.js [id,id]
import { chromium } from 'playwright';

const q = encodeURIComponent('black trousers');
const SHOPS = {
  asos: `https://www.asos.com/search/?q=${q}`,
  next: `https://www.next.co.uk/search?w=${q}`,
  johnlewis: `https://www.johnlewis.com/search?search-term=${q}`,
  very: `https://www.very.co.uk/search/${q}`,
  hm: `https://www2.hm.com/en_gb/search-results.html?q=${q}`,
  zara: `https://www.zara.com/uk/en/search?searchTerm=${q}`,
  uniqlo: `https://www.uniqlo.com/uk/en/search?q=${q}`,
  reiss: `https://www.reiss.com/search?q=${q}`,
  gap: `https://www.gap.co.uk/search?q=${q}`,
  levis: `https://www.levi.com/GB/en_GB/search/${q}`,
  boohooman: `https://www.boohooman.com/search?q=${q}`,
  debenhams: `https://www.debenhams.com/search?q=${q}`,
  newlook: `https://www.newlook.com/uk/search?text=${q}`,
  boden: `https://www.boden.co.uk/en-gb/search?q=${q}`,
  landsend: `https://www.landsend.co.uk/search?q=${q}`,
  mountainwarehouse: `https://www.mountainwarehouse.com/search/?q=${q}`,
  farah: `https://www.farah.co.uk/search?q=${q}`,
  riverisland: `https://www.riverisland.com/search?keyword=${q}`,
  tedbaker: `https://www.tedbaker.com/uk/search?q=${q}`,
  tmlewin: `https://www.tmlewin.co.uk/search?q=${q}`,
  crew: `https://www.crewclothing.co.uk/search?q=${q}`,
  charlestyrwhitt: `https://www.charlestyrwhitt.com/uk/search?q=${q}`,
  lyleandscott: `https://www.lyleandscott.com/search?q=${q}`,
  regatta: `https://www.regatta.com/search?q=${q}`,
  burton: `https://www.burton.co.uk/search?q=${q}`,
  hackett: `https://www.hackett.com/gb/search?q=${q}`,
  jigsaw: `https://www.jigsaw-online.com/search?q=${q}`,
};
const only = process.argv[2] ? process.argv[2].split(',') : null;

const browser = await chromium.launch({ channel: 'msedge' }); // uses the Edge already on Windows
const context = await browser.newContext({ locale: 'en-GB', viewport: { width: 1366, height: 900 } });
const results = [];
const entries = Object.entries(SHOPS).filter(([id]) => !only || only.includes(id));
let next = 0;
async function worker() {
  while (next < entries.length) {
    const [id, url] = entries[next++];
    const page = await context.newPage();
    const t = Date.now();
    try {
      const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(6000);
      const info = await page.evaluate(() => {
        const host = location.hostname;
        const links = [...document.querySelectorAll('a[href]')].map(a => a.href)
          .filter(h => { try { const u = new URL(h); return u.hostname === host; } catch { return false; } });
        const prod = [...new Set(links.filter(h => /\/p\/|\/prd\/|\/product|\/products\/|\/style\/|\.html|[-/]\d{6,}/i.test(new URL(h).pathname)
          && !/\/(c|l|categories|category|help|customer|account|stores?)\//i.test(new URL(h).pathname)))];
        const text = document.body?.innerText || '';
        return { title: document.title.slice(0, 60), prod: prod.length, sample: prod.slice(0, 3).map(h => new URL(h).pathname), prices: (text.match(/£\s?\d+(\.\d\d)?/g) || []).length, words: text.length };
      });
      results.push({ id, status: resp?.status(), ms: Date.now() - t, ...info });
    } catch (e) {
      results.push({ id, error: e.message.split('\n')[0].slice(0, 80), ms: Date.now() - t });
    } finally { await page.close(); }
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
await browser.close();
for (const r of results) console.log(JSON.stringify(r));
