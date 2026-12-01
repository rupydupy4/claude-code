const $ = s => document.querySelector(s);
const form = $('#form'), q = $('#q'), go = $('#go');
const grid = $('#grid'), empty = $('#empty');
let cards = [];
let shopList = [];
let controller = null;
let current = null;          // { text, parsed, done }
let wantedSize = false;      // did the request include a size?
const hiddenShops = new Set();
let genderFilter = '';        // '' | 'men' | 'women'
let seenBefore = null;       // Set of product links seen the last time this saved search ran

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- country: which country's shops to search ---------- */
// Same list as lib/countries.js (the server sends the full list with shop counts too).
const CURRENCY = { GB: 'GBP', US: 'USD', CA: 'CAD', AU: 'AUD', NZ: 'NZD', IE: 'EUR' };
const LOCALE = { GBP: 'en-GB', USD: 'en-US', CAD: 'en-CA', AUD: 'en-AU', NZD: 'en-NZ', EUR: 'en-IE' };
const COUNTRY_KEY = 'shopscout_country';
let countries = [];   // [{ code, name, currency, shops }]
let allShops = [];    // every shop, with the countries it sells to

// First visit: guess from the phone's language ("en-US") or time zone; after that, the shopper's pick.
function guessCountry() {
  for (const l of navigator.languages || [navigator.language || '']) {
    const m = /^en-(GB|US|CA|AU|NZ|IE)$/i.exec(l || '');
    if (m) return m[1].toUpperCase();
  }
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  if (/^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|Montreal|Regina|St_Johns)/.test(tz)) return 'CA';
  if (/^(America\/|US\/)/.test(tz)) return 'US';
  if (/^Australia\//.test(tz)) return 'AU';
  if (/^Pacific\/(Auckland|Chatham)/.test(tz)) return 'NZ';
  if (tz === 'Europe/Dublin') return 'IE';
  return 'GB';
}
let country = (() => { try { const c = localStorage.getItem(COUNTRY_KEY); if (CURRENCY[c]) return c; } catch { /* private mode */ } return guessCountry(); })();
const countryName = cc => countries.find(c => c.code === cc)?.name || cc;
// for sentences: "shops in the UK", "in Canada"
const IN = { GB: 'the UK', US: 'the US', CA: 'Canada', AU: 'Australia', NZ: 'New Zealand', IE: 'Ireland' };

// Prices in the search's currency, written the way the shopper's own country writes them:
// Australian dollars are "$30" to someone in Australia but "A$30" to someone in the US or UK.
const money = (n, currency = CURRENCY[current?.parsed?.country || country]) =>
  new Intl.NumberFormat(LOCALE[CURRENCY[country]] || 'en-GB', { style: 'currency', currency: currency || 'GBP', minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
const TICK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const INFO = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.01"/></svg>';

/* ---------- saved searches: in the account when signed in, otherwise on this device ---------- */
const SAVED_KEY = 'shopscout_saved_v1';
let account = { signedIn: false };
let serverSaved = [];
function loadLocal() { try { return JSON.parse(localStorage.getItem(SAVED_KEY)) || []; } catch { return []; } }
function storeSaved(list) { try { localStorage.setItem(SAVED_KEY, JSON.stringify(list.slice(0, 30))); } catch { /* private mode */ } }
const loadSaved = () => (account.signedIn ? serverSaved : loadLocal());
const norm = s => s.trim().toLowerCase().replace(/\s+/g, ' ');
// a saved search is a request + a country (older ones are UK)
const findSaved = (text, cc = country) => loadSaved().find(s => norm(s.q) === norm(text) && (s.country || 'GB') === cc);

async function accountApi(path, opts = {}) {
  const res = await fetch('/api/account' + path, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    headers: opts.body ? { 'content-type': 'application/json' } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

async function loadAccount() {
  try { account = await accountApi('/me'); } catch { account = { signedIn: false }; }
  const link = $('#acctLink');
  if (account.signedIn) {
    link.innerHTML = 'My account' + (account.user.unread ? ` <span class="bubble" aria-label="${account.user.unread} new">${account.user.unread}</span>` : '');
    try { serverSaved = (await accountApi('/saved')).saved; } catch { serverSaved = []; }
  } else link.textContent = 'Sign in';
  renderSaved(); syncSaveBtn();
}

function ago(t) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} hours ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

function renderSaved() {
  const list = loadSaved();
  $('#saved').hidden = !list.length;
  $('#savedList').innerHTML = list.map((s, i) => `
    <div class="saved-item">
      <button type="button" class="run" data-i="${i}">${esc(s.q)}
        <span class="when">${esc(countryName(s.country || 'GB'))} · ${s.lastRun ? `Checked ${esc(ago(s.lastRun))}${s.lastCount != null ? ` · ${s.lastCount} found` : ''}` : 'Not run yet'}</span>
      </button>
      <button type="button" class="remove" data-i="${i}" aria-label="Remove saved search">×</button>
    </div>`).join('');
}
$('#savedList').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const list = loadSaved(); const s = list[+b.dataset.i]; if (!s) return;
  if (b.classList.contains('remove')) {
    if (account.signedIn) { await accountApi(`/saved/${s.id}`, { method: 'DELETE' }).catch(() => {}); serverSaved = serverSaved.filter(x => x.id !== s.id); }
    else { list.splice(+b.dataset.i, 1); storeSaved(list); }
    renderSaved(); return;
  }
  setCountry(s.country || 'GB');
  q.value = s.q; form.requestSubmit();
});

function syncSaveBtn() {
  const saved = current && findSaved(current.text, current.country);
  $('#saveBtn').hidden = !current;
  $('#saveBtn').setAttribute('aria-pressed', saved ? 'true' : 'false');
  $('#saveBtn span').textContent = saved ? 'Saved' : 'Save search';
}
$('#saveBtn').addEventListener('click', async () => {
  if (!current) return;
  const cc = current.country;
  const existing = findSaved(current.text, cc);
  if (account.signedIn) {
    try {
      if (existing) { await accountApi(`/saved/${existing.id}`, { method: 'DELETE' }); serverSaved = serverSaved.filter(s => s.id !== existing.id); }
      else {
        await accountApi('/saved', { body: { q: current.text, country: cc, seen: current.done ? cards.map(c => c.url).slice(0, 500) : [] } });
        serverSaved = (await accountApi('/saved')).saved;
      }
    } catch (err) { alert(err.message); }
  } else {
    let list = loadLocal();
    if (existing) list = list.filter(s => s !== existing && !(norm(s.q) === norm(current.text) && (s.country || 'GB') === cc));
    else list.unshift({ q: current.text, country: cc, savedAt: Date.now(), lastRun: current.done ? Date.now() : null, lastCount: current.done ? cards.length : null, seen: cards.map(c => c.url).slice(0, 300) });
    storeSaved(list);
  }
  syncSaveBtn(); renderSaved();
});

// after a saved search finishes: remember what was seen, so next time new items get a "New" tag
// (for accounts the server does this itself)
function updateSavedAfterRun() {
  if (account.signedIn) { accountApi('/saved').then(d => { serverSaved = d.saved; }).catch(() => {}); return; }
  const list = loadLocal();
  const s = list.find(x => norm(x.q) === norm(current.text) && (x.country || 'GB') === current.country);
  if (!s) return;
  s.lastRun = Date.now(); s.lastCount = cards.length;
  s.seen = [...new Set([...cards.map(c => c.url), ...(s.seen || [])])].slice(0, 300);
  storeSaved(list);
}

/* ---------- shop list + country picker ---------- */
const shopsIn = cc => allShops.filter(s => (s.countries || ['GB']).includes(cc));

function applyCountry() {
  shopList = shopsIn(country);
  const sel = $('#countrySel');
  if (sel) sel.value = country;
  const names = [...new Set(shopList.map(s => s.name))];
  $('#shopNames').textContent = shopList.length
    ? `Live prices and stock from ${names.length} shops in ${IN[country]}, including ${names.slice(0, 4).join(', ')}. No sponsored results.`
    : '';
}

function setCountry(cc) {
  if (!CURRENCY[cc] || cc === country) return;
  country = cc;
  try { localStorage.setItem(COUNTRY_KEY, cc); } catch { /* private mode */ }
  applyCountry();
  renderSaved();
}

fetch('/api/shops').then(r => r.json()).then(d => {
  allShops = d.shops;
  countries = d.countries || [];
  $('#countrySel').innerHTML = countries.filter(c => c.shops > 0)
    .map(c => `<option value="${esc(c.code)}" title="${esc(c.name)}">${esc(c.short || c.name)}</option>`).join('');
  applyCountry();
  renderSaved();
}).catch(() => {});

$('#countrySel').addEventListener('change', e => {
  setCountry(e.target.value);
  // already looking at results: run the same search in the new country
  if (current?.text) search(current.text);
});

$('#examples').addEventListener('click', e => {
  if (e.target.tagName !== 'BUTTON') return;
  q.value = e.target.textContent;
  form.requestSubmit();
});
// the box grows with what's typed
const grow = () => { q.style.height = 'auto'; q.style.height = q.scrollHeight + 'px'; };
q.addEventListener('input', grow);
q.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); }
});
$('#sort').addEventListener('change', () => render(current?.done));
$('#sizeOnly').addEventListener('change', () => render(current?.done));
$('#genderSeg').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  genderFilter = b.dataset.g;
  render(current?.done);
});
$('#shopFilter').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.shop === '*') hiddenShops.clear();
  else if (hiddenShops.has(b.dataset.shop)) hiddenShops.delete(b.dataset.shop);
  else hiddenShops.add(b.dataset.shop);
  render(current?.done);
});
form.addEventListener('submit', e => { e.preventDefault(); search(q.value.trim()); });

function describeSize(s) {
  if (!s) return null;
  return s.kind === 'waist' ? `${s.value}" waist` : `Size ${s.value}`;
}

function showUnderstood(p) {
  const chips = [];
  const cap = s => s[0].toUpperCase() + s.slice(1);
  if (p.brand) chips.push(p.brand + (p.model ? ' ' + p.model : ''));
  if (p.colour) chips.push(cap(p.colour));
  for (const s of p.styles || []) chips.push(cap(s));
  if (p.item) chips.push(cap(p.item));
  else if (p.keyword) chips.push(cap(p.keyword));
  if (p.gender) chips.push(p.gender === 'men' ? "Men's" : "Women's");
  if (p.size) chips.push(describeSize(p.size));
  if (p.minPrice != null && p.maxPrice != null) chips.push(`${money(p.minPrice)}–${money(p.maxPrice)}`);
  else if (p.maxPrice != null) chips.push(`Up to ${money(p.maxPrice)}`);
  else if (p.minPrice != null) chips.push(`From ${money(p.minPrice)}`);
  chips.push(`Shops in ${IN[p.country] || countryName(p.country)}`);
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
  updateShopsSummary();
}

function updateShopsSummary() {
  const all = document.querySelectorAll('#shops .shop');
  const left = document.querySelectorAll('#shops .shop.loading').length;
  const hits = document.querySelectorAll('#shops .shop.hit').length;
  $('#shopsSummary').textContent = left
    ? `Checking ${all.length} shops… ${all.length - left} done`
    : `Checked ${all.length} shops, ${hits} had matches`;
  $('#progress i').style.width = all.length ? `${((all.length - left) / all.length) * 100}%` : '0';
  $('#progress').classList.toggle('done', !left && all.length > 0);
}

// the "checking shops" list for one country
function showShops(list) {
  $('#shops').innerHTML = list.map(s =>
    `<span class="shop loading" data-id="${esc(s.id)}"><span class="dot"></span><b>${esc(s.name)}</b><span class="t">checking…</span></span>`).join('');
  updateShopsSummary();
}

async function search(text) {
  if (!text) { q.focus(); return; }
  controller?.abort();
  controller = new AbortController();
  document.body.classList.add('searched');
  history.replaceState(null, '', `?q=${encodeURIComponent(text)}&country=${country}`);
  cards = [];
  current = { text, country, parsed: null, done: false };
  hiddenShops.clear();
  genderFilter = '';
  $('#shopsWrap').open = false;
  $('#progress').classList.remove('done');
  $('#progress i').style.width = '0';
  $('#sizeOnly').checked = false;
  const saved = account.signedIn ? null : findSaved(text); // signed in: the server tags new products
  seenBefore = saved && saved.seen?.length ? new Set(saved.seen) : null;
  grid.innerHTML = '';
  empty.hidden = true;
  $('#refine').hidden = true;
  $('#status').hidden = false;
  $('#results').hidden = false;
  $('#resultsTitle').textContent = 'Searching shops…';
  $('#understood').innerHTML = '';
  showShops(shopList);
  syncSaveBtn();
  go.disabled = true;

  try {
    const res = await fetch(`/api/search?q=${encodeURIComponent(text)}&country=${country}`, { signal: controller.signal });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      $('#shops').innerHTML = ''; $('#resultsTitle').textContent = '';
      empty.hidden = false; empty.textContent = d.error || 'Something went wrong. Please try again.';
      return;
    }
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
  if (ev.type === 'parsed') {
    current.parsed = ev.parsed;
    // the request named another country ("jeans from US shops"): that country's shops are being checked
    if (ev.parsed.country && ev.parsed.country !== current.country) {
      current.country = ev.parsed.country;
      showShops(shopsIn(ev.parsed.country));
    }
    wantedSize = !!ev.parsed.size;
    $('#sizeOnlyWrap').hidden = !wantedSize;
    showUnderstood(ev.parsed);
  }
  if (ev.type === 'shop') {
    if (ev.skipped) setShop(ev.shop, 'skip', ev.skipped);
    else if (ev.ok) setShop(ev.shop, ev.cards.length ? 'done hit' : 'done', ev.cards.length ? `${ev.cards.length} found` : 'none');
    else setShop(ev.shop, 'fail', /too slow/.test(ev.error || '') ? 'too slow' : "couldn't reach");
    for (const c of ev.cards) c.isNew = seenBefore ? !seenBefore.has(c.url) : !!c.isNew;
    cards.push(...ev.cards);
    render();
  }
  if (ev.type === 'done') {
    if (ev.note) { $('#shops').innerHTML = ''; empty.hidden = false; empty.textContent = ev.note; $('#resultsTitle').textContent = ''; $('#saveBtn').hidden = true; current = null; return; }
    current.done = true;
    updateShopsSummary();
    updateSavedAfterRun();
    render(true);
  }
}

function sizeBadge(c) {
  const s = c.size;
  if (!wantedSize) return '';
  if (s.status === 'in_stock') {
    const approx = s.match === 'approx';
    return `<span class="badge ${approx ? 'warn' : 'ok'}">${approx ? `Nearest: ${esc(s.labels[0])} in stock` : 'Your size in stock'}</span>`;
  }
  if (s.status === 'listed') return '<span class="badge warn">Your size listed, stock not shown</span>';
  if (s.status === 'unknown') return '<span class="badge warn">Check your size at the shop</span>';
  return '';
}

function renderGenderSeg() {
  const seg = $('#genderSeg');
  const n = { men: 0, women: 0 };
  for (const c of cards) if (c.gender in n) n[c.gender]++;
  // only worth showing when the request didn't say, and both sides turned up
  seg.hidden = !!current?.parsed?.gender || !(n.men && n.women);
  for (const b of seg.querySelectorAll('button')) {
    b.setAttribute('aria-pressed', String(b.dataset.g === genderFilter));
    const label = { '': 'All', men: 'Men', women: 'Women' }[b.dataset.g];
    b.innerHTML = esc(label) + (b.dataset.g ? `<span class="n">${n[b.dataset.g]}</span>` : '');
  }
}

// shops often write brands in capitals ("NIKE"): show them as "Nike"
const brandName = b => (/[a-z]/.test(b) ? b : b.toLowerCase().replace(/(^|[\s-])(\w)/g, (m, x, y) => x + y.toUpperCase()));
function shopLink(c) {
  return `/go?s=${encodeURIComponent(c.shopId)}&p=${encodeURIComponent(c.price)}&u=${encodeURIComponent(c.url)}`;
}

function renderShopFilter() {
  const counts = new Map();
  for (const c of cards) counts.set(c.shop, (counts.get(c.shop) || 0) + 1);
  if (counts.size < 2) { $('#shopFilter').innerHTML = ''; return; }
  const names = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
  $('#shopFilter').innerHTML = (hiddenShops.size ? '<button type="button" class="all" data-shop="*">All shops</button>' : '')
    + names.map(n => `<button type="button" data-shop="${esc(n)}" class="${hiddenShops.has(n) ? 'off' : ''}" aria-pressed="${!hiddenShops.has(n)}">${esc(n)}<span class="n">${counts.get(n)}</span></button>`).join('');
}

function render(final) {
  const mode = $('#sort').value;
  const sizeOnly = wantedSize && $('#sizeOnly').checked;
  // unisex / unlabelled products show under both Men and Women
  let list = cards.filter(c => !hiddenShops.has(c.shop) && (!sizeOnly || (c.size.status === 'in_stock' && c.size.match === 'exact'))
    && (!genderFilter || !c.gender || c.gender === genderFilter));
  if (mode === 'low') list.sort((a, b) => a.price - b.price);
  else if (mode === 'high') list.sort((a, b) => b.price - a.price);
  else {
    // best match: new items first, then confirmed sizes, taking turns between shops so one shop doesn't fill the top
    list.sort((a, b) => (b.isNew - a.isNew) || a.rank - b.rank || a.price - b.price);
    const tiers = new Map();
    for (const c of list) {
      const t = `${c.isNew ? 0 : 1}|${Math.floor(c.rank)}`;
      if (!tiers.has(t)) tiers.set(t, new Map());
      const byShop = tiers.get(t);
      // also take turns between men's and women's, so neither side fills the top rows
      const k = `${c.shop}|${c.gender || ''}`;
      if (!byShop.has(k)) byShop.set(k, []);
      byShop.get(k).push(c);
    }
    list = [];
    for (const byShop of tiers.values()) {
      const men = [...byShop].filter(([k]) => k.endsWith('|men')).map(([, v]) => v);
      const rest = [...byShop].filter(([k]) => !k.endsWith('|men')).map(([, v]) => v);
      const queues = [];
      while (men.length || rest.length) { if (men.length) queues.push(men.shift()); if (rest.length) queues.push(rest.shift()); }
      while (queues.some(x => x.length)) for (const x of queues) if (x.length) list.push(x.shift());
    }
  }

  $('#refine').hidden = !cards.length;
  renderShopFilter();
  renderGenderSeg();
  const shops = new Set(list.map(c => c.shop)).size;
  const newCount = list.filter(c => c.isNew).length;
  $('#resultsTitle').textContent = list.length
    ? `${list.length} match${list.length === 1 ? '' : 'es'} from ${shops} shop${shops === 1 ? '' : 's'}${newCount ? ` · ${newCount} new` : ''}${final ? '' : ' so far…'}`
    : (final ? (cards.length ? 'No matches with these filters' : 'No matches') : 'Searching shops…');
  empty.hidden = !(final && !list.length);
  if (final && !list.length) {
    empty.textContent = cards.length
      ? 'Nothing left after your filters. Turn some shops back on or untick "only where my size is confirmed".'
      : 'None of the shops had something matching all of that right now. Try a higher budget, a different colour, or leave the size out.';
  }

  // only label men's/women's when the request didn't already say
  const side = g => (current?.parsed?.gender ? '' : g === 'men' ? 'Men' : g === 'women' ? 'Women' : '');
  grid.innerHTML = list.map(c => {
    const off = c.wasPrice && c.wasPrice > c.price ? Math.round((1 - c.price / c.wasPrice) * 100) : 0;
    return `
    <article class="card">
      <div class="pic">
        ${c.image ? `<img src="${esc(c.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="noimg">No photo</span>'}
        ${c.isNew ? '<span class="newtag">New</span>' : ''}
        ${off >= 5 ? `<span class="sale">−${off}%</span>` : ''}
      </div>
      <div class="body">
        <div class="meta"><span class="shopname">${esc(c.shop)}${c.brand ? ` · ${esc(brandName(c.brand))}` : ''}</span><span>${esc(side(c.gender))}</span></div>
        <h3 class="title"><a href="${esc(c.brandUrl || shopLink(c))}" target="_blank" rel="noopener">${esc(c.title)}</a></h3>
        <div class="price">${money(c.price, c.currency)}${off ? `<span class="was">${money(c.wasPrice, c.currency)}</span>` : ''}</div>
        ${c.brandUrl ? `<div class="via"><span>Opens ${esc(c.brandSite)}</span><a href="${esc(shopLink(c))}" target="_blank" rel="noopener">Buy at ${esc(c.shop)} ›</a></div>` : ''}
        ${sizeBadge(c)}
        ${c.size.labels?.length && c.size.status === 'in_stock' ? `<div class="sizes">${esc(c.size.labels.slice(0, 4).join(' · '))}</div>` : ''}
      </div>
    </article>`;
  }).join('');
}

// a product photo that won't load is replaced by a "No photo" label
grid.addEventListener('error', e => {
  if (e.target.tagName !== 'IMG') return;
  e.target.replaceWith(Object.assign(document.createElement('span'), { className: 'noimg', textContent: 'No photo' }));
}, true);

renderSaved();
loadAccount();
const params = new URLSearchParams(location.search);
const start = params.get('q');
// a shared results link carries its country; it's used for this search without changing the saved choice
if (CURRENCY[params.get('country')]) country = params.get('country');
if (start) {
  q.value = start;
  // wait for the shop list so the progress chips appear
  const wait = setInterval(() => { if (shopList.length) { clearInterval(wait); search(start); } }, 50);
  setTimeout(() => { clearInterval(wait); if (!shopList.length) search(start); }, 2000);
}
