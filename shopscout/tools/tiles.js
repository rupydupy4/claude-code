// Shows how a shop's search page links to its products (data-pid tiles etc.)
// node tools/tiles.js <search url>
import { getPage } from '../lib/http.js';
const page = await getPage(process.argv[2]);
const h = page.html;
console.log('final url', page.url, Math.round(h.length / 1024) + 'KB');
const pid = [...h.matchAll(/data-pid="([^"]+)"/g)].map(m => m[1]);
console.log('data-pid count', pid.length, pid.slice(0, 5));
const i = h.search(/class="[^"]*product-tile|data-pid=/);
if (i > 0) {
  const chunk = h.slice(i, i + 4000);
  console.log('hrefs in first tile:', [...chunk.matchAll(/href="([^"]+)"/g)].slice(0, 6).map(m => m[1]));
}
const counts = {};
for (const m of h.matchAll(/href="(\/[^"?#]+)"/g)) {
  const shape = m[1].replace(/\d+/g, '0').replace(/[a-z]+(-[a-z]+)+/gi, 'slug');
  counts[shape] = (counts[shape] || 0) + 1;
}
console.log(Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 12));
