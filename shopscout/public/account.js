const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '£' + (Number.isInteger(n) ? n : Number(n).toFixed(2));
const LOCAL_KEY = 'shopscout_saved_v1';
let mode = 'login';
let me = null;

async function api(path, opts = {}) {
  const res = await fetch('/api/account' + path, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    headers: opts.body ? { 'content-type': 'application/json' } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: res.status });
  return data;
}

function ago(t) {
  if (!t) return 'not checked yet';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} hours ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

/* ---------- sign in / create account ---------- */
document.querySelectorAll('.auth-tabs button').forEach(b => b.addEventListener('click', () => {
  mode = b.dataset.mode;
  document.querySelectorAll('.auth-tabs button').forEach(x => x.setAttribute('aria-selected', x === b));
  $('#authBtn').textContent = mode === 'signup' ? 'Create account' : 'Sign in';
  $('#pwHint').hidden = mode !== 'signup';
  $('#authForm [name=password]').autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
  $('#authErr').hidden = true;
}));

$('#authForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  $('#authErr').hidden = true; $('#authBtn').disabled = true;
  try {
    await api(mode === 'signup' ? '/signup' : '/login', { body: { email: f.get('email'), password: f.get('password') } });
    await importLocalSaved();
    e.target.reset();
    await load();
  } catch (err) { $('#authErr').textContent = err.message; $('#authErr').hidden = false; }
  $('#authBtn').disabled = false;
});

// Searches saved on this device before signing in move into the account.
async function importLocalSaved() {
  let local = [];
  try { local = JSON.parse(localStorage.getItem(LOCAL_KEY)) || []; } catch { /* none */ }
  if (!local.length) return;
  try {
    await api('/saved/import', { body: { items: local.map(s => ({ q: s.q, seen: s.seen || [] })) } });
    localStorage.removeItem(LOCAL_KEY);
  } catch { /* keep them on the device */ }
}

/* ---------- signed in ---------- */
async function load() {
  const d = await api('/me');
  me = d;
  $('#signedOut').hidden = d.signedIn;
  $('#signedIn').hidden = !d.signedIn;
  if (!d.signedIn) return;
  $('#whoami').textContent = d.user.email;
  $('#alertEvery').textContent = `Checked about every ${d.alertHours} hours`;
  pushStatus().catch(() => { $('#pushState').textContent = "Notifications couldn't start in this browser."; });
  await Promise.all([loadAlerts(), loadSaved()]);
  const focus = new URLSearchParams(location.search).get('alert');
  if (focus) document.getElementById('a-' + focus)?.scrollIntoView({ block: 'center' });
}

async function loadAlerts() {
  const { alerts } = await api('/alerts');
  const unread = alerts.filter(a => !a.read).length;
  $('#markRead').hidden = !unread;
  $('#alertsList').innerHTML = alerts.length ? alerts.slice(0, 20).map(a => `
    <div class="alert ${a.read ? '' : 'unread'}" id="a-${esc(a.id)}">
      <div class="alert-title">${a.total} new for “${esc(a.q)}”</div>
      <div class="alert-meta">${esc(ago(a.at))} · <a href="/?q=${encodeURIComponent(a.q)}">See all results</a></div>
      <div class="minirow">${a.items.map(c => `
        <a class="mini" href="/go?s=${encodeURIComponent(c.shopId)}&p=${encodeURIComponent(c.price)}&u=${encodeURIComponent(c.url)}" target="_blank" rel="noopener">
          ${c.image ? `<img src="${esc(c.image)}" alt="" referrerpolicy="no-referrer">` : '<span class="noimg"></span>'}
          <div><b>${money(c.price)}</b><span>${esc(c.shop)} · ${esc(c.title)}</span></div>
        </a>`).join('')}</div>
    </div>`).join('')
    : '<p class="empty-note">Nothing new yet. When one of your saved searches finds new products, they appear here.</p>';
}
$('#markRead').addEventListener('click', async () => { await api('/alerts/read', { body: {} }); loadAlerts(); });

async function loadSaved() {
  const { saved } = await api('/saved');
  $('#savedList').innerHTML = saved.length ? saved.map(s => `
    <div class="saved-row" data-id="${esc(s.id)}">
      <a class="q" href="/?q=${encodeURIComponent(s.q)}">${esc(s.q)}</a>
      <div class="meta">Checked ${esc(ago(s.lastRun))}${s.lastCount != null ? ` · ${s.lastCount} found` : ''}</div>
      <div class="acts">
        <label class="switch"><input type="checkbox" data-act="alerts" ${s.alerts ? 'checked' : ''}> Alerts</label>
        <button type="button" class="linkish" data-act="check">Check now</button>
        <button type="button" class="linkish rm" data-act="remove" aria-label="Remove saved search">Remove</button>
      </div>
    </div>`).join('')
    : '<p class="empty-note">No saved searches yet.</p>';
}
$('#savedList').addEventListener('click', async e => {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const id = b.closest('.saved-row').dataset.id;
  if (b.dataset.act === 'remove') { await api(`/saved/${id}`, { method: 'DELETE' }); loadSaved(); }
  if (b.dataset.act === 'check') {
    b.disabled = true; b.textContent = 'Checking…';
    try {
      const r = await api(`/saved/${id}/check`, { body: {} });
      b.textContent = r.newCount ? `${r.newCount} new!` : 'Nothing new';
      await loadAlerts();
    } catch (err) { b.textContent = err.message; }
    setTimeout(loadSaved, 2500);
  }
});
$('#savedList').addEventListener('change', async e => {
  if (e.target.dataset.act !== 'alerts') return;
  const id = e.target.closest('.saved-row').dataset.id;
  await api(`/saved/${id}/alerts`, { body: { on: e.target.checked } });
});

/* ---------- phone notifications ---------- */
const keyBytes = b64 => {
  const s = atob((b64 + '='.repeat((4 - b64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, c => c.charCodeAt(0));
};
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && window.isSecureContext;

async function pushStatus() {
  const show = (text, on, test, off) => { $('#pushState').textContent = text; $('#pushOn').hidden = !on; $('#pushTest').hidden = !test; $('#pushOff').hidden = !off; };
  if (!pushSupported()) {
    return show(window.isSecureContext
      ? "This browser can't show notifications. On iPhone, add ShopScout to your Home Screen first, then open it from there."
      : 'Notifications need the secure (https) version of ShopScout, so they will work once it is online. Your alerts still collect here.', false, false, false);
  }
  let reg, sub;
  try {
    const timeout = new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 6000));
    reg = await Promise.race([navigator.serviceWorker.register('/sw.js'), timeout]);
    sub = await Promise.race([reg.pushManager.getSubscription(), timeout]);
  } catch {
    return show("Notifications couldn't start in this browser. Try ShopScout in Chrome, Edge, Firefox or Safari.", false, false, false);
  }
  if (Notification.permission === 'denied') return show('Notifications are blocked for ShopScout in your browser settings.', false, false, false);
  if (sub) return show('On. You get a notification when a saved search has something new.', false, true, true);
  show('Off. Turn them on to hear about new matches straight away.', true, false, false);
}
$('#pushOn').addEventListener('click', async () => {
  try {
    const reg = await navigator.serviceWorker.register('/sw.js');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return pushStatus();
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(me.pushKey) });
    await api('/push', { body: { subscription: sub.toJSON() } });
  } catch (err) { $('#pushState').textContent = `Couldn't turn on notifications: ${err.message}`; return; }
  pushStatus();
});
$('#pushTest').addEventListener('click', async () => {
  const r = await api('/push/test', { body: {} }).catch(err => ({ ok: false, error: err.message }));
  $('#pushState').textContent = r.ok ? 'Test sent. It should appear in a few seconds.' : (r.error || 'The test could not be sent.');
});
$('#pushOff').addEventListener('click', async () => {
  const reg = await navigator.serviceWorker.getRegistration('/sw.js');
  const sub = await reg?.pushManager.getSubscription();
  if (sub) { await api('/push', { method: 'DELETE', body: { endpoint: sub.endpoint } }).catch(() => {}); await sub.unsubscribe(); }
  pushStatus();
});

/* ---------- settings ---------- */
$('#pwForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  $('#pwErr').hidden = true;
  try { await api('/password', { body: { current: f.get('current'), next: f.get('next') } }); alert('Password changed. Please sign in again.'); load(); }
  catch (err) { $('#pwErr').textContent = err.message; $('#pwErr').hidden = false; }
});
$('#logout').addEventListener('click', async () => { await api('/logout', { body: {} }).catch(() => {}); load(); });
$('#deleteForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (!confirm('Delete your ShopScout account, saved searches and alerts for good?')) return;
  const f = new FormData(e.target);
  $('#delErr').hidden = true;
  try { await api('/', { method: 'DELETE', body: { password: f.get('password') } }); alert('Your account has been deleted.'); location.href = '/'; }
  catch (err) { $('#delErr').textContent = err.message; $('#delErr').hidden = false; }
});

load().catch(() => { $('#signedOut').hidden = false; });
