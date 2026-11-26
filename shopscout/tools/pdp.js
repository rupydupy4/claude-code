// Dump what we can read from one product page.
// node tools/pdp.js <product url> [word to look for]
import { getPage } from '../lib/http.js';
import { jsonLd, productFromPage } from '../lib/jsonld.js';
import { sizesFromHtml } from '../lib/sizes.js';
const page = await getPage(process.argv[2]);
const h = page.html;
console.log('size', Math.round(h.length / 1024) + 'KB', 'ld types', jsonLd(h).map(o => o['@type']));
const p = productFromPage(h, page.url);
console.log('product', p && { ...p, variants: p.variants.slice(0, 4), nVariants: p.variants.length });
console.log('html sizes', sizesFromHtml(h).slice(0, 8));
console.log('og', [...h.matchAll(/<meta[^>]*property="og:([a-z:]+)"[^>]*content="([^"]*)"/g)].map(m => m[1] + '=' + m[2].slice(0, 80)));
const w = process.argv[3];
if (w) {
  let i = -1, c = 0;
  while ((i = h.indexOf(w, i + 1)) !== -1 && c++ < 4) console.log('---', h.slice(Math.max(0, i - 250), i + 250).replace(/\s+/g, ' '));
}
