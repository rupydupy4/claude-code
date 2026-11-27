// Signed-in sessions (admin and shoppers), saved in data/sessions.json so a restart doesn't sign anyone out.
// Only a hash of each session token is stored, so the file can't be used to sign in.
import { randomBytes, createHash } from 'node:crypto';
import { readJson, writeJson } from './store.js';

const FILE = 'sessions.json';
const sessions = readJson(FILE, {}); // tokenHash -> { kind, uid, exp }
let dirty = false;
const hashToken = t => createHash('sha256').update(t).digest('hex');

setInterval(() => {
  const now = Date.now();
  for (const [k, s] of Object.entries(sessions)) if (s.exp < now) { delete sessions[k]; dirty = true; }
  if (dirty) { dirty = false; writeJson(FILE, sessions); }
}, 10_000).unref();
const flush = () => { if (dirty) { dirty = false; writeJson(FILE, sessions); } };

export function create(kind, uid, maxAgeMs) {
  const token = randomBytes(32).toString('hex');
  sessions[hashToken(token)] = { kind, uid, exp: Date.now() + maxAgeMs };
  dirty = true; flush();
  return token;
}

export function get(kind, token) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const s = sessions[hashToken(token)];
  if (!s || s.kind !== kind || s.exp < Date.now()) return null;
  return s;
}

export function end(token) {
  if (!token) return;
  delete sessions[hashToken(token)]; dirty = true; flush();
}

// Sign out everywhere: all sessions of one kind (and one user, if given).
export function endAll(kind, uid = null) {
  for (const [k, s] of Object.entries(sessions)) if (s.kind === kind && (uid == null || s.uid === uid)) delete sessions[k];
  dirty = true; flush();
}

export function cookieValue(req, name) {
  const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${name}=([a-f0-9]{64})`));
  return m ? m[1] : null;
}

// Secure cookies when served over https (directly, or behind a hosting provider's proxy).
export function cookie(req, name, value, maxAgeMs) {
  const secure = process.env.COOKIE_SECURE === '1' || req.headers['x-forwarded-proto'] === 'https' || !!req.socket.encrypted;
  return `${name}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.floor(maxAgeMs / 1000)}${secure ? '; Secure' : ''}`;
}
