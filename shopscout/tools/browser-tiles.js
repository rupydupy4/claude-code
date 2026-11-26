// Test reading product cards from a shop's search page in the background browser.
// node tools/browser-tiles.js "<search url>" "<path regex>"
import { withPage, readTiles, closeBrowser } from '../lib/browser.js';
const [url, pattern, cookieStr, settle] = process.argv.slice(2);
const cookies = cookieStr && cookieStr !== 'none' ? cookieStr.split(';').map(s => { const [name, value] = s.trim().split('='); return { name, value }; }) : undefined;
try {
  const r = await withPage(url, async page => {
    const text = await page.evaluate(() => document.body.innerText);
    const tiles = await readTiles(page, new RegExp(pattern));
    const links = await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href]')].map(a => { try { return new URL(a.href).pathname; } catch { return ''; } }))]
      .filter(p => p.length > 12).slice(0, 400));
    const shapes = {};
    for (const p of links) { const s = p.replace(/\d+/g, '0').replace(/[a-z]+(-[a-z]+)+/gi, 'slug'); shapes[s] = (shapes[s] || 0) + 1; }
    console.log('link shapes', Object.entries(shapes).sort((a, b) => b[1] - a[1]).slice(0, 6));
    return { gbp: (text.match(/£/g) || []).length, eur: (text.match(/€/g) || []).length, tiles };
  }, { cookies, settleMs: settle ? +settle : 2500 });
  console.log('£', r.gbp, '€', r.eur, 'tiles', r.tiles.length);
  for (const t of r.tiles.slice(0, 5)) console.log(' ', JSON.stringify(t).slice(0, 260));
} catch (e) { console.log('FAILED', e.message); }
await closeBrowser();
