// Background alerts: re-run people's saved searches every few hours, keep new products in their
// alerts inbox, and send a phone notification (Web Push) when there's something new.
import webpush from 'web-push';
import { readJson, writeJson } from './store.js';
import { parseRequest, hasSomethingToFind, withCountry } from './parse.js';
import { formatMoney } from './countries.js';
import { searchAll } from './searcher.js';
import * as users from './users.js';

const EVERY_MS = (+process.env.ALERT_HOURS || 6) * 3600 * 1000;
const TICK_MS = 10 * 60 * 1000;
const PER_TICK = 5; // saved searches checked per tick, one after another (gentle on the shops)

// Keys that identify this server to phone notification services (made once, kept in data/vapid.json).
let vapid = process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
  ? { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY }
  : readJson('vapid.json', null);
if (!vapid) { vapid = webpush.generateVAPIDKeys(); writeJson('vapid.json', vapid); }
webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@example.com', vapid.publicKey, vapid.privateKey);

export const pushPublicKey = () => vapid.publicKey;

export async function sendPush(uid, payload) {
  const u = users.getUser(uid);
  if (!u?.push?.length) return 0;
  let sent = 0;
  for (const sub of [...u.push]) {
    try {
      await webpush.sendNotification(sub, JSON.stringify(payload), { TTL: 24 * 3600 });
      sent++;
    } catch (e) {
      // the phone unsubscribed or the subscription expired: forget it
      if (e.statusCode === 404 || e.statusCode === 410) users.removePush(uid, sub.endpoint);
      else console.warn('[push] failed:', e.statusCode || e.message);
    }
  }
  return sent;
}

let running = false;
const state = { lastTick: null, lastChecked: 0, lastNew: 0 };
export const alertState = () => ({ ...state, everyHours: EVERY_MS / 3600000, due: users.dueSearches(EVERY_MS).length });

// Check one saved search now. Returns the new products (also stored as an alert + pushed).
export async function checkSaved({ uid, sid, q, country }) {
  const parsed = withCountry(parseRequest(q), country);
  if (!hasSomethingToFind(parsed)) { users.recordRun(uid, sid, []); return []; }
  // always a fresh look at the shops (not the 15-minute memory), or new products could be missed
  const { cards } = await searchAll(parsed, { useCache: false });
  const fresh = users.recordRun(uid, sid, cards);
  if (fresh.length) {
    const alert = users.addAlert(uid, sid, q, fresh);
    await sendPush(uid, {
      title: `${fresh.length} new match${fresh.length === 1 ? '' : 'es'}`,
      body: `${q} — from ${formatMoney(Math.min(...fresh.map(c => c.price)), parsed.country)} at ${[...new Set(fresh.map(c => c.shop))].slice(0, 3).join(', ')}`,
      url: `/account?alert=${alert.id}`,
    });
  }
  return fresh;
}

export async function tick() {
  if (running) return;
  running = true;
  state.lastTick = Date.now();
  try {
    for (const job of users.dueSearches(EVERY_MS).slice(0, PER_TICK)) {
      try {
        const fresh = await checkSaved(job);
        state.lastChecked++; state.lastNew += fresh.length;
      } catch (e) { console.warn('[alerts] check failed:', e.message); }
    }
  } finally { running = false; }
}

export function startAlerts() {
  setTimeout(tick, 60 * 1000).unref();          // first check a minute after start
  setInterval(tick, TICK_MS).unref();
}
