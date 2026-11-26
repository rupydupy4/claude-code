// Quick check: parse a request and search every shop, printing what comes back.
// node test.js "black trousers 38 waist under £50"
import { parseRequest } from './lib/parse.js';
import { SHOPS } from './shops/index.js';

const q = process.argv[2] || "I'd like a pair of black trousers, size 38 waist, from an English shop, spend no more than £50";
const req = parseRequest(q);
console.log('Understood:', JSON.stringify({ ...req, raw: undefined }));
const only = process.argv[3];
await Promise.all(SHOPS.filter(s => !only || s.id === only).filter(s => !(s.sells && req.gender && s.sells !== req.gender)).map(async s => {
  const t = Date.now();
  try {
    const r = await s.search(req);
    console.log(`\n== ${s.name}: ${r.cards.length} match(es) from ${r.looked} looked at, ${Date.now() - t}ms, rejected ${JSON.stringify(r.rejected)}`);
    for (const c of r.cards.sort((a, b) => a.rank - b.rank || a.price - b.price)) {
      console.log(`  £${c.price.toFixed(2)}  [${c.size.status}${c.size.match ? '/' + c.size.match : ''} ${c.size.labels.join(',')}]  ${c.title}\n      ${c.url}\n      img: ${c.image ? c.image.slice(0, 90) : 'NONE'}`);
    }
  } catch (e) { console.log(`\n== ${s.name}: FAILED ${e.message}`); }
}));
const { closeBrowser } = await import('./lib/browser.js');
await closeBrowser();
