const $ = s => document.querySelector(s);
const form = $('#form'), q = $('#q'), go = $('#go');
const grid = $('#grid'), empty = $('#empty');
let cards = [];
let shopList = [];
let controller = null;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '£' + (Number.isInteger(n) ? n : n.toFixed(2));
const TICK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const INFO = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.01"/></svg>';

fetch('/api/shops').then(r => r.json()).then(d => {
  shopList = d.shops;
  $('#shopCount').textContent = `Searching ${d.shops.length} UK shops`;
}).catch(() => {});

$('#examples').addEventListener('click', e => {
  if (e.target.tagName !== 'BUTTON') return;
  q.value = e.target.textContent;
  form.requestSubmit();
});
q.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); }
});
$('#sort').addEventListener('change', render);
form.addEventListener('submit', e => { e.preventDefault(); search(q.value.trim()); });

function describeSize(s) {
  if (!s) return null;
  return s.kind === 'waist' ? `${s.value}" waist` : `Size ${s.value}`;
}

function showUnderstood(p) {
  const chips = [];
  const cap = s => s[0].toUpperCase() + s.slice(1);
  if (p.colour) chips.push(cap(p.colour));
  if (p.item) chips.push(cap(p.item));
  if (p.gender) chips.push(p.gender === 'men' ? "Men's" : "Women's");
  if (p.size) chips.push(describeSize(p.size));
  if (p.minPrice != null && p.maxPrice != null) chips.push(`${money(p.minPrice)}–${money(p.maxPrice)}`);
  else if (p.maxPrice != null) chips.push(`Up to ${money(p.maxPrice)}`);
  chips.push('UK shops');
  const missing = [];
  if (!p.size) missing.push('any size');
  if (p.maxPrice == null) missing.push('any price');
  $('#understood').innerHTML = `<span>Looking for</span>` + chips.map(c => `<span class="chip">${esc(c)}</span>`).join('')
    + missing.map(m => `<span class="chip dim">${esc(m)}</span>`).join('');
}

function setShop(id, cls, text) {
  const el = document.querySelector(`.shop[data-id="${id}"]`);
  if (!el) return;
  el.className = 'shop ' + cls;
  el.querySelector('span.t').textContent = text;
}

async function search(text) {
  if (!text) { q.focus(); return; }
  controller?.abort();
  controller = new AbortController();
  document.body.classList.add('searched');
  history.replaceState(null, '', '?q=' + encodeURIComponent(text));
  cards = [];
  grid.innerHTML = '';
  empty.hidden = true;
  $('#status').hidden = false;
  $('#results').hidden = false;
  $('#resultsTitle').textContent = 'Searching shops…';
  $('#understood').innerHTML = '';
  $('#shops').innerHTML = shopList.map(s =>
    `<span class="shop loading" data-id="${esc(s.id)}"><span class="dot"></span><b>${esc(s.name)}</b><span class="t">checking…</span></span>`).join('');
  go.disabled = true;

  try {
    const res = await fetch('/api/search?q=' + encodeURIComponent(text), { signal: controller.signal });
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        if (line.trim()) handle(JSON.parse(line));
      }
    }
  } catch (e) {
    if (e.name !== 'AbortError') { empty.hidden = false; empty.textContent = 'Something went wrong talking to the shops. Please try again.'; }
  } finally {
    go.disabled = false;
  }
}

function handle(ev) {
  if (ev.type === 'parsed') showUnderstood(ev.parsed);
  if (ev.type === 'shop') {
    if (ev.skipped) setShop(ev.shop, 'skip', ev.skipped);
    else if (ev.ok) setShop(ev.shop, 'done', ev.cards.length ? `${ev.cards.length} found` : 'nothing suitable');
    else setShop(ev.shop, 'fail', "couldn't reach");
    cards.push(...ev.cards);
    render();
  }
  if (ev.type === 'done') {
    if (ev.note) { $('#shops').innerHTML = ''; empty.hidden = false; empty.textContent = ev.note; $('#resultsTitle').textContent = ''; return; }
    render(true);
  }
}

function sizeBadge(c) {
  const s = c.size;
  if (s.status === 'in_stock') {
    const approx = s.match === 'approx';
    return `<span class="badge ${approx ? 'warn' : 'ok'}">${approx ? INFO : TICK}${approx ? `Nearest size ${esc(s.labels[0])} in stock` : 'Your size is in stock'}</span>`;
  }
  if (s.status === 'listed') return `<span class="badge warn">${INFO}Your size listed – check stock</span>`;
  if (s.status === 'unknown') return `<span class="badge warn">${INFO}Check size on shop's site</span>`;
  return '';
}

function render(final) {
  const mode = $('#sort').value;
  const list = [...cards];
  if (mode === 'low') list.sort((a, b) => a.price - b.price);
  else if (mode === 'high') list.sort((a, b) => b.price - a.price);
  else {
    // best match: confirmed sizes first, then take turns between shops so one shop doesn't fill the top
    list.sort((a, b) => a.rank - b.rank || a.price - b.price);
    const tiers = new Map();
    for (const c of list) {
      const t = Math.floor(c.rank);
      if (!tiers.has(t)) tiers.set(t, new Map());
      const byShop = tiers.get(t);
      if (!byShop.has(c.shop)) byShop.set(c.shop, []);
      byShop.get(c.shop).push(c);
    }
    list.length = 0;
    for (const byShop of tiers.values()) {
      const queues = [...byShop.values()];
      while (queues.some(q => q.length)) for (const q of queues) if (q.length) list.push(q.shift());
    }
  }

  const shops = new Set(list.map(c => c.shop)).size;
  $('#resultsTitle').textContent = list.length
    ? `${list.length} match${list.length === 1 ? '' : 'es'} from ${shops} shop${shops === 1 ? '' : 's'}${final ? '' : ' so far…'}`
    : (final ? 'No matches' : 'Searching shops…');
  if (final && !list.length) {
    empty.hidden = false;
    empty.textContent = 'None of the shops had something matching all of that right now. Try a higher budget, a different colour, or leave the size out.';
  }

  grid.innerHTML = list.map(c => `
    <article class="card">
      <a class="pic" href="${esc(c.url)}" target="_blank" rel="noopener">
        ${c.image ? `<img src="${esc(c.image)}" alt="${esc(c.title)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'noimg',textContent:'No photo'}))">` : '<span class="noimg">No photo</span>'}
        <span class="shopname">${esc(c.shop)}</span>
      </a>
      <div class="body">
        <h3 class="title">${esc(c.title)}</h3>
        <div class="price">${money(c.price)}</div>
        ${sizeBadge(c)}
        ${c.size.labels?.length && c.size.status === 'in_stock' ? `<div class="sizes">In stock: ${esc(c.size.labels.slice(0, 4).join(' · '))}</div>` : ''}
        <a class="go" href="${esc(c.url)}" target="_blank" rel="noopener">View at ${esc(c.shop)} ↗</a>
      </div>
    </article>`).join('');
}

const start = new URLSearchParams(location.search).get('q');
if (start) {
  q.value = start;
  // wait for the shop list so the progress chips appear
  const wait = setInterval(() => { if (shopList.length) { clearInterval(wait); search(start); } }, 50);
  setTimeout(() => { clearInterval(wait); if (!shopList.length) search(start); }, 2000);
}
