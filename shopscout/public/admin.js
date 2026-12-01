const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '£' + (Number.isInteger(n) ? n : n.toFixed(2));
const ICON = {
  working: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  unreliable: '<svg viewBox="0 0 24 24"><path d="M12 7v6M12 17v.01"/></svg>',
  failing: '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>',
  unknown: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="1.5"/></svg>',
};
const STATUS_LABEL = { working: 'Working', unreliable: 'Unreliable', failing: 'Failing', unknown: 'Not checked yet', off: 'Switched off' };

let shops = [];
let shopFilter = 'all';
const shopResults = new Map(); // id -> last test result shown under the row

async function api(path, opts = {}) {
  const res = await fetch('/api/admin' + path, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    headers: opts.body ? { 'content-type': 'application/json' } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/login') { showLogin(); throw new Error('signed out'); }
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

function ago(t) {
  if (!t) return 'never';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

/* ---------- sign in ---------- */
async function start() {
  const me = await fetch('/api/admin/me').then(r => r.json());
  $('#firstHint').hidden = !me.firstPasswordFile;
  $('#pwBanner').hidden = !me.firstPasswordFile;
  if (me.loggedIn) showApp(); else showLogin();
}
function showLogin() {
  $('#appView').hidden = true; $('#topActions').hidden = true; $('#loginView').hidden = false;
  setTimeout(() => $('#loginPw').focus(), 0);
}
function showApp() {
  $('#loginView').hidden = true; $('#appView').hidden = false; $('#topActions').hidden = false;
  loadShops().then(loadOverview, loadOverview);
  loadGoogle().catch(() => {});
}
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  $('#loginErr').hidden = true;
  try {
    await api('/login', { body: { password: $('#loginPw').value } });
    $('#loginPw').value = '';
    showApp();
  } catch (err) { $('#loginErr').textContent = err.message; $('#loginErr').hidden = false; }
});
$('#logoutBtn').addEventListener('click', async () => { await api('/logout', { body: {} }).catch(() => {}); showLogin(); });

/* ---------- password ---------- */
const pwDialog = $('#pwDialog');
const openPw = () => { $('#pwErr').hidden = true; $('#pwForm').reset(); pwDialog.showModal(); };
$('#pwBtn').addEventListener('click', openPw);
$('#pwBannerBtn').addEventListener('click', openPw);
$('#pwCancel').addEventListener('click', () => pwDialog.close());
$('#pwForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  try {
    await api('/password', { body: { current: f.get('current'), next: f.get('next') } });
    pwDialog.close(); $('#pwBanner').hidden = true; $('#firstHint').hidden = true;
    showLogin();
  } catch (err) { $('#pwErr').textContent = err.message; $('#pwErr').hidden = false; }
});

/* ---------- Sign in with Google ---------- */
async function loadGoogle() {
  const g = await api('/google');
  $('#googleState').textContent = g.enabled ? `On · ${g.users} account${g.users === 1 ? '' : 's'} use it` : 'Off';
  $('#googleState').className = 'pill ' + (g.enabled ? 'ok' : '');
  $('#googleRedirect').textContent = g.redirectUri;
  $('#googleWhere').textContent = g.usableHere
    ? 'Add the address above for every address people use to reach ShopScout (Google only allows localhost or an https website).'
    : 'Google only accepts localhost or an https website, so the Google button stays hidden on this address (e.g. your Wi-Fi link) until ShopScout is online.';
  const f = $('#googleForm');
  f.clientId.value = g.clientId || '';
  f.clientSecret.value = '';
  f.clientSecret.placeholder = g.hasSecret ? 'Saved (leave empty to keep it)' : 'GOCSPX-…';
  $('#googleOff').hidden = !g.enabled || g.fromEnv;
  for (const el of f.elements) el.disabled = g.fromEnv;
  if (g.fromEnv) $('#googleMsg').textContent = 'Set by the server settings (GOOGLE_CLIENT_ID).';
}
$('#googleForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  $('#googleMsg').textContent = 'Saving…';
  try {
    const r = await api('/google', { body: { clientId: f.clientId.value, clientSecret: f.clientSecret.value } });
    $('#googleMsg').textContent = r.enabled ? 'Saved. The Google button now shows on the sign-in page.' : 'Saved.';
    loadGoogle();
  } catch (err) { $('#googleMsg').textContent = err.message; }
});
$('#googleOff').addEventListener('click', async () => {
  if (!confirm('Turn off Sign in with Google? People who only use Google will need to add a password to sign in.')) return;
  await api('/google', { body: { clientId: '', clientSecret: '' } }).catch(err => alert(err.message));
  $('#googleMsg').textContent = 'Turned off.';
  loadGoogle();
});

/* ---------- tabs ---------- */
$$('.tabs button').forEach(b => b.addEventListener('click', () => {
  $$('.tabs button').forEach(x => x.setAttribute('aria-selected', x === b));
  $$('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== b.dataset.tab; });
  if (b.dataset.tab === 'overview') { loadOverview(); loadGoogle().catch(() => {}); }
  if (b.dataset.tab === 'shops') loadShops();
  if (b.dataset.tab === 'searches') loadSearches();
}));

/* ---------- overview ---------- */
async function loadOverview() {
  const d = await api('/overview');
  const s = d.searches;
  const tiles = [
    [s.today, 'Searches today'],
    [s.week, 'Searches, last 7 days'],
    [s.avgResults ?? '–', 'Average results per search'],
    [s.avgMs != null ? (s.avgMs / 1000).toFixed(1) + ' s' : '–', 'Average search time'],
    [s.noResults, 'Searches with no results (7 days)'],
    [d.clicks.week, 'Clicks to shops (7 days)'],
  ];
  rankList('#topClicks', d.clicks.topShops, 'No clicks yet');
  const affCount = shops.filter(x => x.affiliate).length;
  $('#clickNote').innerHTML = `${d.clicks.week} click${d.clicks.week === 1 ? '' : 's'} to shops this week, on products worth <b>${money(d.clicks.weekValue || 0)}</b> in total. `
    + (affCount ? `<span class="aff-on">${affCount} shop${affCount === 1 ? ' has' : 's have'} an affiliate link.</span>` : 'No affiliate links set up yet.');
  $('#searchTiles').innerHTML = tiles.map(([v, l]) => `<div class="tile"><div class="v">${esc(v)}</div><div class="l">${esc(l)}</div></div>`).join('');
  drawDays(s.days);
  const h = d.shops;
  $('#healthSummary').innerHTML = [
    ['working', h.working, 'working'], ['unreliable', h.unreliable, 'unreliable'],
    ['failing', h.failing, 'failing'], ['unknown', h.untested, 'not checked yet'],
  ].map(([k, n, l]) => `<div class="hcount"><span class="pill ${k}">${ICON[k]}${STATUS_LABEL[k]}</span><b>${n}</b></div>`).join('')
    + `<p class="muted small" style="grid-column:1/-1;margin:0">${h.enabled} of ${h.total} shops switched on.</p>`;
  rankList('#topItems', s.topItems); rankList('#topColours', s.topColours); rankList('#topSizes', s.topSizes);
  // failing shops, automatic checks, accounts and alerts
  $('#failBanner').hidden = !d.failingShops.length;
  $('#failBanner').innerHTML = d.failingShops.length
    ? `<b>${d.failingShops.length} shop${d.failingShops.length === 1 ? ' is' : 's are'} failing:</b> ${d.failingShops.map(f => esc(f.name)).join(', ')}. See the <b>Shops</b> tab → Problems.` : '';
  const hc = d.healthcheck;
  $('#autoCheck').textContent = hc.running ? 'Automatic check of every shop is running now…'
    : hc.lastRun ? `Every shop is checked automatically once a day. Last check ${ago(hc.lastRun)}: ${hc.lastResult.ok} of ${hc.lastResult.total} working.`
      : 'Every shop is checked automatically once a day (first check soon after the server starts).';
  $('#acctNote').innerHTML = `<b>${d.accounts.users}</b> account${d.accounts.users === 1 ? '' : 's'} with <b>${d.accounts.savedSearches}</b> saved search${d.accounts.savedSearches === 1 ? '' : 'es'}.`;
  const al = d.alerts;
  $('#alertNote').innerHTML = `Saved searches are re-checked about every ${al.everyHours} hours. ${al.due} due now. `
    + (al.lastTick ? `Last round ${ago(al.lastTick)}; ${al.lastNew} new product${al.lastNew === 1 ? '' : 's'} found for people since the server started.` : 'First round a minute after the server starts.');
  $('#blockedList').textContent = d.blocked.join(', ');
}

function rankList(sel, rows, emptyText = 'No searches yet') {
  const max = Math.max(1, ...rows.map(r => r.n));
  $(sel).innerHTML = rows.length
    ? rows.map(r => `<li><span>${esc(r.name[0].toUpperCase() + r.name.slice(1))}</span><span class="n">${r.n}</span><span class="track"><i style="width:${(r.n / max) * 100}%"></i></span></li>`).join('')
    : `<li class="muted">${esc(emptyText)}</li>`;
}

function drawDays(days) {
  const max = Math.max(1, ...days.map(d => d.n));
  const nice = max <= 4 ? max : Math.ceil(max / 5) * 5;
  const fmt = d => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const el = $('#dayChart');
  el.setAttribute('aria-label', 'Searches per day: ' + days.map(d => `${fmt(d.date)} ${d.n}`).join(', '));
  el.innerHTML = `<div class="plot">
      <div class="gridline" style="bottom:100%"><span>${nice}</span></div>
      ${nice >= 2 && nice % 2 === 0 ? `<div class="gridline" style="bottom:50%"><span>${nice / 2}</span></div>` : ''}
      ${days.map(d => `<div class="bar ${d.n ? '' : 'zero'}" data-tip="${esc(fmt(d.date))}: ${d.n} search${d.n === 1 ? '' : 'es'}"><i style="height:${(d.n / nice) * 100}%"></i></div>`).join('')}
    </div>
    <div class="xlabels">${days.map((d, i) => `<span>${i % 2 === 1 || i === days.length - 1 ? '' : esc(fmt(d.date))}</span>`).join('')}</div>`;
}

// hover tooltips for chart bars
const tip = $('#tip');
document.addEventListener('mousemove', e => {
  const t = e.target.closest('[data-tip]');
  if (!t) { tip.hidden = true; return; }
  tip.textContent = t.dataset.tip; tip.hidden = false;
  tip.style.left = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8) + 'px';
  tip.style.top = (e.clientY - 34) + 'px';
});

/* ---------- shops ---------- */
async function loadShops() {
  const d = await api('/shops');
  shops = d.shops;
  renderShops();
}

function statusOf(s) { return s.enabled ? s.health.status : 'off'; }

function renderShops() {
  const list = shops.filter(s =>
    shopFilter === 'all' ? true
      : shopFilter === 'problems' ? s.enabled && ['failing', 'unreliable'].includes(s.health.status)
        : shopFilter === 'off' ? !s.enabled
          : s.added);
  $('#shopList').innerHTML = list.length ? list.map(s => {
    const st = statusOf(s);
    const h = s.health;
    const r = shopResults.get(s.id);
    return `<div class="shop-row ${s.enabled ? '' : 'disabled'}" data-id="${esc(s.id)}">
      <div>
        <div class="name">${esc(s.name)} <span class="pill ${st}">${ICON[st] || ''}${STATUS_LABEL[st]}</span></div>
        <div class="domain">${esc(s.domain)} · <span class="kind">${esc(s.kindLabel)}</span>${s.sells !== 'all' ? ` · ${s.sells === 'men' ? 'menswear' : 'womenswear'} only` : ''}${s.added ? ' · added by you' : ''}</div>
      </div>
      <div class="meta">
        <span>Success <b>${h.successRate != null ? h.successRate + '%' : '–'}</b></span>
        <span>Speed <b>${h.avgMs != null ? (h.avgMs / 1000).toFixed(1) + ' s' : '–'}</b></span>
        <span>Matches <b>${h.avgMatches ?? '–'}</b></span>
        <span>Checked <b>${esc(ago(h.lastAt))}</b></span>
        <span>Clicks <b>${s.clicks.week}</b> this week</span>
        <span>Affiliate <button type="button" class="linkish" data-act="affiliate">${s.affiliate ? '<span class="aff-on">on</span> · change' : 'add link'}</button></span>
        ${s.feed ? `<span>Feed <b>${s.feed.products.toLocaleString('en-GB')}</b> products, updated ${esc(ago(s.feed.lastImport))} <button type="button" class="linkish" data-act="refresh">refresh</button></span>` : ''}
      </div>
      <div class="acts">
        <button type="button" class="ghost small-btn" data-act="test">Test</button>
        ${s.added ? '<button type="button" class="linkish" data-act="delete">Delete</button>' : ''}
        <label class="switch" title="${s.enabled ? 'Switch off' : 'Switch on'}"><input type="checkbox" data-act="toggle" ${s.enabled ? 'checked' : ''} aria-label="Search ${esc(s.name)}"><span></span></label>
      </div>
      ${s.enabled && !h.lastOk && h.lastError ? `<div class="err">Last problem (${esc(ago(h.lastErrorAt))}): ${esc(h.lastError)}</div>` : ''}
      ${s.feed?.error ? `<div class="err">Feed update failed: ${esc(s.feed.error)}</div>` : ''}
      ${r ? `<div class="result">${resultHtml(r)}</div>` : ''}
    </div>`;
  }).join('') : '<p class="empty-note">No shops here.</p>';
}

function resultHtml(r) {
  if (r.loading) return '<p class="result-note">Testing with "black trousers"…</p>';
  if (r.error) return `<p class="result-note">Couldn't read the shop: ${esc(r.error)}</p>`;
  return `<p class="result-note">Found <b>${r.cards.length}</b> match${r.cards.length === 1 ? '' : 'es'} from ${r.looked ?? 0} products looked at, in ${((r.ms || 0) / 1000).toFixed(1)} s.</p>`
    + `<div class="minigrid">${r.cards.slice(0, 6).map(miniCard).join('')}</div>`;
}

function miniCard(c) {
  return `<a class="mini" href="${esc(c.url)}" target="_blank" rel="noopener">
    ${c.image ? `<img src="${esc(c.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<img alt="">'}
    <div><b>${money(c.price)}</b><span>${esc(c.title)}</span></div></a>`;
}

$('#shopFilters').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  shopFilter = b.dataset.f;
  $$('#shopFilters button').forEach(x => x.classList.toggle('on', x === b));
  renderShops();
});

$('#shopList').addEventListener('click', async e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const id = el.closest('.shop-row').dataset.id;
  const shop = shops.find(s => s.id === id);
  if (el.dataset.act === 'test') await testShop(id);
  if (el.dataset.act === 'refresh') {
    el.textContent = 'refreshing…';
    try { const r = await api(`/feeds/${id}/refresh`, { body: {} }); if (r.error) alert(r.error); } catch (err) { alert(err.message); }
    loadShops();
  }
  if (el.dataset.act === 'affiliate') {
    const t = prompt(`Affiliate link for ${shop.name}.\nPaste the link from the affiliate network with {url} where the product address goes, e.g.\nhttps://www.awin1.com/cread.php?awinmid=1234&awinaffid=5678&ued={url}\n\nLeave empty to link straight to the shop.`, shop.affiliate || '');
    if (t === null) return;
    try { await api(`/shops/${id}/affiliate`, { body: { template: t } }); } catch (err) { alert(err.message); }
    loadShops();
  }
  if (el.dataset.act === 'delete') {
    if (!confirm(`Delete ${shop.name} from ShopScout${shop.feed ? ' (and its imported products)' : ''}? You can add it again later.`)) return;
    await api(`/shops/${id}`, { method: 'DELETE' });
    shopResults.delete(id);
    loadShops();
  }
});
$('#shopList').addEventListener('change', async e => {
  if (e.target.dataset.act !== 'toggle') return;
  const id = e.target.closest('.shop-row').dataset.id;
  try { await api(`/shops/${id}/enable`, { body: { enabled: e.target.checked } }); } catch (err) { alert(err.message); }
  loadShops();
});

async function testShop(id) {
  shopResults.set(id, { loading: true }); renderShops();
  try {
    const r = await api(`/shops/${id}/test`, { body: { q: 'black trousers' } });
    shopResults.set(id, r.ok ? r : { error: r.error });
  } catch (err) { shopResults.set(id, { error: err.message }); }
  const d = await api('/shops'); shops = d.shops; renderShops();
}

async function testAll(btn) {
  const on = shops.filter(s => s.enabled);
  btn.disabled = true;
  const status = $('#testAllStatus'); status.hidden = false;
  let done = 0;
  const queue = [...on];
  const worker = async () => {
    while (queue.length) {
      const s = queue.shift();
      try { await api(`/shops/${s.id}/test`, { body: { q: 'black trousers' } }); } catch { /* recorded server-side */ }
      done++; status.textContent = `Tested ${done} of ${on.length} shops…`;
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  status.textContent = `Tested all ${on.length} shops.`;
  btn.disabled = false;
  await loadShops(); loadOverview();
}
$('#testAllBtn').addEventListener('click', e => testAll(e.currentTarget));
$('#testAllBtn2').addEventListener('click', e => {
  $$('.tabs button').find(b => b.dataset.tab === 'shops').click();
  testAll($('#testAllBtn'));
});

/* ---------- searches ---------- */
async function loadSearches() {
  const { searches } = await api('/searches?limit=200');
  $('#noSearches').hidden = searches.length > 0;
  $('#searchRows').innerHTML = searches.map(s => {
    const chips = [s.colour, s.item, s.gender && (s.gender === 'men' ? "men's" : "women's"), s.size, s.maxPrice != null && `up to ${money(s.maxPrice)}`].filter(Boolean);
    const when = new Date(s.t);
    return `<tr>
      <td class="when" title="${esc(when.toLocaleString('en-GB'))}">${esc(ago(s.t))}</td>
      <td>${esc(s.q)}</td>
      <td><div class="chips">${chips.map(c => `<span>${esc(c)}</span>`).join('')}</div></td>
      <td class="num ${s.results === 0 ? 'zero' : ''}">${s.results}</td>
      <td class="num">${(s.ms / 1000).toFixed(1)} s</td>
    </tr>`;
  }).join('');
}

/* ---------- add a shop ---------- */
const addForm = $('#addForm');
const syncKind = () => { $('#linkField').hidden = $('#kindSel').value === 'shopify'; };
$('#kindSel').addEventListener('change', syncKind); syncKind();
const formData = () => Object.fromEntries(new FormData(addForm));

$('#tryBtn').addEventListener('click', async e => {
  const btn = e.currentTarget; btn.disabled = true;
  $('#addErr').hidden = true;
  $('#tryNote').textContent = 'Searching the shop…'; $('#tryCards').innerHTML = '';
  try {
    const r = await api('/shops/test-new', { body: formData() });
    if (r.error) $('#tryNote').textContent = `Couldn't read the shop: ${r.error}`;
    else {
      const rej = Object.entries(r.rejected || {}).map(([k, n]) => `${n} ${k}`).join(', ');
      $('#tryNote').innerHTML = r.cards.length
        ? `Found <b>${r.cards.length}</b> matching product${r.cards.length === 1 ? '' : 's'} in ${(r.ms / 1000).toFixed(1)} s. Looks good to add.`
        : `Looked at ${r.looked || 0} products but none matched${rej ? ` (left out: ${esc(rej)})` : ''}. If it looked at 0, check the product link pattern.`;
      $('#tryCards').innerHTML = r.cards.map(miniCard).join('');
    }
  } catch (err) { $('#addErr').textContent = err.message; $('#addErr').hidden = false; $('#tryNote').textContent = ''; }
  btn.disabled = false;
});

addForm.addEventListener('submit', async e => {
  e.preventDefault();
  $('#addErr').hidden = true;
  try {
    await api('/shops', { body: formData() });
    addForm.reset(); syncKind(); $('#tryCards').innerHTML = '';
    $('#tryNote').textContent = 'Shop added. It is now included in every search.';
    shopFilter = 'added';
    $$('.tabs button').find(b => b.dataset.tab === 'shops').click();
    $$('#shopFilters button').forEach(x => x.classList.toggle('on', x.dataset.f === 'added'));
  } catch (err) { $('#addErr').textContent = err.message; $('#addErr').hidden = false; }
});

/* ---------- product feeds ---------- */
$('#feedForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('#feedBtn'); btn.disabled = true; btn.textContent = 'Importing… (can take a minute)';
  $('#feedErr').hidden = true; $('#feedOk').hidden = true;
  try {
    const r = await api('/feeds', { body: Object.fromEntries(new FormData(e.target)) });
    e.target.reset();
    $('#feedOk').textContent = `Imported ${r.count.toLocaleString('en-GB')} products for ${r.name} (${r.domain}).${r.affiliate ? ' Affiliate link set from the feed.' : ''}`;
    $('#feedOk').hidden = false;
  } catch (err) { $('#feedErr').textContent = err.message; $('#feedErr').hidden = false; }
  btn.disabled = false; btn.textContent = 'Import feed';
});

start();
