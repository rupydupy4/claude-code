// ShopScout server: serves the web page and runs searches across the shops.
// Start with:  node server.js   then open http://localhost:8797
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseRequest } from './lib/parse.js';
import { SHOPS, BLOCKED } from './shops/index.js';

const PORT = +process.env.PORT || 8797;
const resultCache = new Map();
const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === '/api/shops') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ shops: SHOPS.map(s => ({ id: s.id, name: s.name, domain: s.domain })), blocked: BLOCKED }));
  }

  if (url.pathname === '/api/search') {
    // Streams one line of JSON per event so results appear shop by shop.
    const q = url.searchParams.get('q') || '';
    const parsed = parseRequest(q);
    res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' });
    const send = o => res.write(JSON.stringify(o) + '\n');
    send({ type: 'parsed', parsed });
    if (!parsed.item && !parsed.colour) {
      send({ type: 'done', note: 'Tell me what you are looking for, e.g. "black trousers".' });
      return res.end();
    }
    const t0 = Date.now();
    await Promise.all(SHOPS.map(async shop => {
      const s = Date.now();
      if (shop.sells && parsed.gender && shop.sells !== parsed.gender) {
        send({ type: 'shop', shop: shop.id, name: shop.name, ok: true, skipped: shop.sells === 'men' ? 'menswear only' : 'womenswear only', ms: 0, cards: [] });
        return;
      }
      try {
        // the same request to the same shop within 15 minutes is answered from memory
        const key = `${shop.id}|${JSON.stringify({ ...parsed, raw: undefined, extras: undefined })}`;
        const hit = resultCache.get(key);
        const r = hit && Date.now() - hit.t < 15 * 60 * 1000 ? hit.r : await shop.search(parsed);
        if (!hit || hit.r !== r) resultCache.set(key, { t: Date.now(), r });
        send({ type: 'shop', shop: shop.id, name: shop.name, ok: true, ms: Date.now() - s, looked: r.looked, rejected: r.rejected, cards: r.cards });
      } catch (e) {
        send({ type: 'shop', shop: shop.id, name: shop.name, ok: false, ms: Date.now() - s, error: e.message, cards: [] });
      }
    }));
    send({ type: 'done', ms: Date.now() - t0 });
    console.log(`[search] "${q}" ${Date.now() - t0}ms`);
    return res.end();
  }

  // static files
  let p = normalize(decodeURIComponent(url.pathname)).replace(/^([\\/])+/, '');
  if (!p) p = 'index.html';
  const file = join(ROOT, p);
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404); res.end('Not found');
  }
});

server.listen(PORT, () => console.log(`ShopScout running at http://localhost:${PORT}`));
