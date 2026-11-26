// Tries candidate shops: can we read their search page, find product links,
// and read name / price / photo / sizes from a product page?
// node tools/survey.js
import { getPage, mapLimit, abs } from '../lib/http.js';
import { itemListUrls, productFromPage } from '../lib/jsonld.js';
import { sizesFromHtml } from '../lib/sizes.js';

const q = encodeURIComponent(process.argv[2] || 'black trousers');
const CANDIDATES = {
  houseoffraser: `https://www.houseoffraser.co.uk/searchresults?descriptionfilter=${q}`,
  flannels: `https://www.flannels.com/searchresults?descriptionfilter=${q}`,
  usc: `https://www.usc.co.uk/searchresults?descriptionfilter=${q}`,
  jackwills: `https://www.jackwills.com/searchresults?descriptionfilter=${q}`,
  charlestyrwhitt: `https://www.charlestyrwhitt.com/uk/search?q=${q}`,
  whitestuff: `https://www.whitestuff.com/search?q=${q}`,
  landsend: `https://www.landsend.co.uk/search?q=${q}`,
  newlook: `https://www.newlook.com/uk/search?text=${q}`,
  burton: `https://www.burton.co.uk/search?q=${q}`,
  tmlewin: `https://www.tmlewin.co.uk/search?q=${q}`,
  reiss: `https://www.reiss.com/search?q=${q}`,
  tedbaker: `https://www.tedbaker.com/uk/search?q=${q}`,
  boden: `https://www.boden.co.uk/en-gb/search?q=${q}`,
  seasalt: `https://www.seasaltcornwall.com/search?q=${q}`,
  mountainwarehouse: `https://www.mountainwarehouse.com/search/?q=${q}`,
  regatta: `https://www.regatta.com/search?q=${q}`,
  hackett: `https://www.hackett.com/gb/search?q=${q}`,
  farah: `https://www.farah.co.uk/search?q=${q}`,
  lyleandscott: `https://www.lyleandscott.com/search?q=${q}`,
  tu: `https://www.tuclothing.sainsburys.co.uk/search?text=${q}`,
  jigsaw: `https://www.jigsaw-online.com/search?q=${q}`,
  whistles: `https://www.whistles.com/search?q=${q}`,
  hobbs: `https://www.hobbs.com/search?q=${q}`,
  phaseeight: `https://www.phase-eight.com/search?q=${q}`,
  barbour: `https://www.barbour.com/gb/search?q=${q}`,
  jackjones: `https://www.jackjones.com/en-gb/search?q=${q}`,
  blacks: `https://www.blacks.co.uk/search?q=${q}`,
  cotswold: `https://www.cotswoldoutdoor.com/search?q=${q}`,
  gap: `https://www.gap.co.uk/search?q=${q}`,
  levis: `https://www.levi.com/GB/en_GB/search/${q}`,
  weirdfish: `https://www.weirdfish.co.uk/search?q=${q}`,
  crew: `https://www.crewclothing.co.uk/search?q=${q}`,
  gymshark: `https://uk.gymshark.com/search?q=${q}`,
  tkmaxx: `https://www.tkmaxx.com/uk/en/search?text=${q}`,
  marks_check: `https://www.marksandspencer.com/search?searchTerm=${q}`,
};

const looksProduct = (path) =>
  !/\.(css|js|png|jpe?g|svg|ico|woff2?|webp|gif|json|xml)$|demandware\.static|\/_next\/|\/_nuxt\/|\/dist\/|\/static\//i.test(path) &&
  /\/p\/|\/product\/|\/products\/|\/pd\/|\.html$|[-/]\d{5,}\/?$|[-_/][A-Z]{1,3}\d{4,}/i.test(path)
  && !/\/(c|l|categories|category|collections|search|help|customer|account|stores?|blog|gift-?card)\b/i.test(path);

const only = process.argv[3] ? process.argv[3].split(',') : null;
const slow = !!process.env.SLOW;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rows = await mapLimit(Object.entries(CANDIDATES).filter(([id]) => !only || only.includes(id)), 8, async ([id, url]) => {
  const t = Date.now();
  let page;
  try { page = await getPage(url, { timeout: 20000 }); } catch (e) { return { id, status: 'BLOCKED', note: e.message }; }
  const host = new URL(page.url).hostname;
  let links = itemListUrls(page.html);
  const viaList = links.length > 0;
  if (!links.length) links = [...page.html.matchAll(/href="([^"]+)"/g)].map(m => m[1]);
  links = [...new Set(links.map(h => abs(h, page.url)).filter(Boolean).filter(u => {
    try { const x = new URL(u); return x.hostname === host && looksProduct(x.pathname); } catch { return false; }
  }).map(u => u.split('#')[0]))];
  if (!links.length) return { id, status: 'NO LINKS', note: `${Math.round(page.html.length / 1024)}KB page`, ms: Date.now() - t };
  const tests = [];
  for (const u of links.slice(0, 3)) {
    if (slow) await sleep(2500);
    try {
      const pdp = await getPage(u);
      const p = productFromPage(pdp.html, pdp.url);
      const sz = p?.variants?.filter(v => v.size).length || sizesFromHtml(pdp.html).length;
      tests.push(p ? `${p.price != null ? '£' + p.price : 'noprice'}|${p.image ? 'img' : 'noimg'}|sizes:${sz}|${(p.title || '').slice(0, 30)}` : 'NO-LD');
    } catch (e) { tests.push('ERR ' + e.message); }
  }
  return { id, status: 'OK', links: links.length, viaList, sample: links.slice(0, 2).map(u => new URL(u).pathname), tests, ms: Date.now() - t };
});
for (const r of rows) console.log(JSON.stringify(r));
