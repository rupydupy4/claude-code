// Shopper accounts: email + password (salted scrypt hash) and/or Google sign-in, saved searches, alerts and
// phone-notification subscriptions. Saved in data/users.json.
import { randomBytes } from 'node:crypto';
import { readJson, writeJson } from './store.js';
import { hashPassword, verifyPassword } from './auth.js';
import { DEFAULT_COUNTRY, validCountry } from './countries.js';

const FILE = 'users.json';
const db = readJson(FILE, { byId: {}, byEmail: {}, byGoogle: {} });
db.byId ||= {}; db.byEmail ||= {}; db.byGoogle ||= {};
let timer = null;
function save() {
  clearTimeout(timer);
  timer = setTimeout(() => writeJson(FILE, db), 200);
}
export function flushNow() { clearTimeout(timer); writeJson(FILE, db); }

const MAX_SAVED = 20, MAX_ALERTS = 50, MAX_SEEN = 500, MAX_PUSH = 5;
const id = () => randomBytes(9).toString('base64url');
const normEmail = e => String(e || '').trim().toLowerCase();
const normQ = q => String(q || '').trim().replace(/\s+/g, ' ').slice(0, 300);

export function validEmail(e) { return /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(e); }

export function createUser(email, password) {
  email = normEmail(email);
  if (!validEmail(email)) throw new Error('Please enter a valid email address.');
  if (typeof password !== 'string' || password.length < 8) throw new Error('Use at least 8 characters for your password.');
  if (password.length > 200) throw new Error('That password is too long.');
  if (db.byEmail[email]) throw new Error('There is already an account with that email. Try signing in.');
  const u = { id: id(), email, ...hashPassword(password), createdAt: Date.now(), saved: [], alerts: [], push: [] };
  db.byId[u.id] = u; db.byEmail[email] = u.id;
  save();
  return u;
}

// Sign in with Google: the same Google account always gets the same ShopScout account.
// A Google email that matches an existing account is linked to it (Google has verified the email).
export function googleUser({ sub, email, name }) {
  const known = db.byId[db.byGoogle[sub]];
  if (known) return { user: known, created: false };
  email = normEmail(email);
  const byEmail = db.byId[db.byEmail[email]];
  if (byEmail) {
    // Emails aren't checked when someone signs up with a password, so a password account with this
    // email might not have been made by its owner. Google has proved who owns the email: the old
    // password is removed (the owner can set a new one) and the caller signs out other sessions.
    byEmail.googleSub = sub; db.byGoogle[sub] = byEmail.id;
    delete byEmail.hash; delete byEmail.salt;
    if (name && !byEmail.name) byEmail.name = name;
    save();
    return { user: byEmail, created: false, linked: true };
  }
  const u = { id: id(), email, name: name || null, googleSub: sub, createdAt: Date.now(), saved: [], alerts: [], push: [] };
  db.byId[u.id] = u; db.byEmail[email] = u.id; db.byGoogle[sub] = u.id;
  save();
  return { user: u, created: true };
}

export const hasPassword = u => !!(u && u.hash && u.salt);

export function checkLogin(email, password) {
  const u = db.byId[db.byEmail[normEmail(email)]];
  return u && verifyPassword(password, u) ? u : null;
}

export function getUser(uid) { return db.byId[uid] || null; }

export function changePassword(uid, current, next) {
  const u = getUser(uid);
  if (!u) throw new Error('Not signed in.');
  // Google-only accounts can add a password without one (they're already signed in)
  if (hasPassword(u) && !verifyPassword(current, u)) throw new Error('Your current password is wrong.');
  if (typeof next !== 'string' || next.length < 8) throw new Error('Use at least 8 characters for the new password.');
  if (next.length > 200) throw new Error('That password is too long.');
  Object.assign(u, hashPassword(next)); save();
}

export function deleteUser(uid) {
  const u = getUser(uid); if (!u) return false;
  delete db.byEmail[u.email]; delete db.byId[uid];
  if (u.googleSub) delete db.byGoogle[u.googleSub];
  flushNow();
  return true;
}

// Everything we hold about someone (for "download my data").
export function exportUser(uid) {
  const u = getUser(uid); if (!u) return null;
  return {
    email: u.email, name: u.name || null, signInWithGoogle: !!u.googleSub, createdAt: new Date(u.createdAt).toISOString(),
    savedSearches: u.saved.map(s => ({ search: s.q, alerts: s.alerts, created: new Date(s.createdAt).toISOString(), lastChecked: s.lastRun ? new Date(s.lastRun).toISOString() : null })),
    alerts: u.alerts.map(a => ({ search: a.q, at: new Date(a.at).toISOString(), products: a.items.map(i => ({ title: i.title, shop: i.shop, price: i.price, url: i.url })) })),
    notificationDevices: u.push.length,
  };
}

export function publicUser(u) {
  return { email: u.email, name: u.name || null, google: !!u.googleSub, hasPassword: hasPassword(u), saved: u.saved.length, unread: u.alerts.filter(a => !a.read).length, pushDevices: u.push.length };
}

/* ---------- saved searches ---------- */
// Each saved search is for one country (searches saved before countries existed are UK ones).
const countryOfSaved = s => s.country || DEFAULT_COUNTRY;
const sameSearch = (s, q, country) => s.q.toLowerCase() === normQ(q).toLowerCase() && countryOfSaved(s) === (validCountry(country) || DEFAULT_COUNTRY);

export function listSaved(uid) {
  return (getUser(uid)?.saved || []).map(s => ({ id: s.id, q: s.q, country: countryOfSaved(s), alerts: s.alerts, createdAt: s.createdAt, lastRun: s.lastRun, lastCount: s.lastCount, seen: s.seen.length }));
}

export function addSaved(uid, q, seen = [], country = DEFAULT_COUNTRY) {
  const u = getUser(uid); if (!u) throw new Error('Not signed in.');
  q = normQ(q); if (!q) throw new Error('Nothing to save.');
  country = validCountry(country) || DEFAULT_COUNTRY;
  const existing = u.saved.find(s => sameSearch(s, q, country));
  if (existing) return existing;
  if (u.saved.length >= MAX_SAVED) throw new Error(`You can save up to ${MAX_SAVED} searches. Remove one first.`);
  const s = { id: id(), q, country, alerts: true, createdAt: Date.now(), lastRun: seen.length ? Date.now() : null, lastCount: seen.length || null, seen: [...new Set(seen.map(String))].slice(0, MAX_SEEN) };
  u.saved.unshift(s); save();
  return s;
}

export function removeSaved(uid, sid) {
  const u = getUser(uid); if (!u) return false;
  const before = u.saved.length;
  u.saved = u.saved.filter(s => s.id !== sid);
  save(); return u.saved.length < before;
}

export function setSavedAlerts(uid, sid, on) {
  const s = getUser(uid)?.saved.find(x => x.id === sid); if (!s) return false;
  s.alerts = !!on; save(); return true;
}

// After a saved search runs: returns the products not seen before, and remembers them.
export function recordRun(uid, sid, cards) {
  const s = getUser(uid)?.saved.find(x => x.id === sid); if (!s) return [];
  const firstRun = !s.lastRun && !s.seen.length;
  const seen = new Set(s.seen);
  const fresh = firstRun ? [] : cards.filter(c => !seen.has(c.url));
  s.seen = [...new Set([...cards.map(c => c.url), ...s.seen])].slice(0, MAX_SEEN);
  s.lastRun = Date.now(); s.lastCount = cards.length;
  save();
  return fresh;
}

export function seenFor(uid, q, country) {
  const s = getUser(uid)?.saved.find(x => sameSearch(x, q, country));
  return s ? { id: s.id, seen: s.seen } : null;
}

// Saved searches (with alerts on) not checked for `everyMs`, oldest first.
export function dueSearches(everyMs) {
  const now = Date.now(), out = [];
  for (const u of Object.values(db.byId)) for (const s of u.saved) {
    if (s.alerts && (!s.lastRun || now - s.lastRun >= everyMs)) out.push({ uid: u.id, sid: s.id, q: s.q, country: countryOfSaved(s), lastRun: s.lastRun || 0 });
  }
  return out.sort((a, b) => a.lastRun - b.lastRun);
}

/* ---------- alerts ---------- */
export function addAlert(uid, sid, q, items) {
  const u = getUser(uid); if (!u) return null;
  const a = { id: id(), sid, q, at: Date.now(), read: false,
    items: items.slice(0, 8).map(c => ({ title: c.title, shop: c.shop, shopId: c.shopId, price: c.price, currency: c.currency || 'GBP', wasPrice: c.wasPrice || null, url: c.url, image: c.image, size: c.size })) };
  a.total = items.length;
  u.alerts.unshift(a);
  u.alerts = u.alerts.slice(0, MAX_ALERTS);
  save();
  return a;
}
export function listAlerts(uid) { return getUser(uid)?.alerts || []; }
export function markAlertsRead(uid) {
  const u = getUser(uid); if (!u) return;
  for (const a of u.alerts) a.read = true;
  save();
}

/* ---------- phone notifications ---------- */
export function addPush(uid, sub) {
  const u = getUser(uid); if (!u) throw new Error('Not signed in.');
  if (!sub || typeof sub.endpoint !== 'string' || !/^https:\/\//.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) throw new Error('Bad subscription.');
  u.push = u.push.filter(p => p.endpoint !== sub.endpoint);
  u.push.unshift({ endpoint: sub.endpoint, keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) }, at: Date.now() });
  u.push = u.push.slice(0, MAX_PUSH);
  save();
}
export function removePush(uid, endpoint) {
  const u = getUser(uid); if (!u) return;
  u.push = endpoint ? u.push.filter(p => p.endpoint !== endpoint) : [];
  save();
}

export function userCount() { return Object.keys(db.byId).length; }
export function googleCount() { return Object.keys(db.byGoogle).length; }
export function savedCount() { return Object.values(db.byId).reduce((n, u) => n + u.saved.length, 0); }
