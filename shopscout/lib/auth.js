// Admin login. The password is stored only as a salted scrypt hash in data/admin.json.
// On first start a random password is created and written to data/ADMIN-PASSWORD.txt
// (change it in the dashboard; that file is then deleted).
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR, readJson, writeJson } from './store.js';

const ADMIN_FILE = 'admin.json';
const FIRST_PASSWORD_FILE = join(DATA_DIR, 'ADMIN-PASSWORD.txt');
const SESSION_MS = 7 * 24 * 3600 * 1000;
const sessions = new Map(); // token -> expiry
const attempts = new Map(); // ip -> { n, until }

function hash(password, salt = randomBytes(16).toString('hex')) {
  return { salt, hash: scryptSync(password, salt, 64).toString('hex') };
}

export function ensureAdmin() {
  if (readJson(ADMIN_FILE, null)) return;
  // readable but hard to guess, e.g. "kite-6Ffz-ember-9QaL"
  const words = ['amber', 'birch', 'cobalt', 'delta', 'ember', 'fable', 'harbor', 'kite', 'lumen', 'maple', 'nova', 'orbit', 'pixel', 'quartz', 'river', 'sable'];
  const pick = () => words[randomBytes(1)[0] % words.length];
  const chunk = () => randomBytes(3).toString('base64').replace(/[+/=]/g, 'x');
  const password = `${pick()}-${chunk()}-${pick()}-${chunk()}`;
  writeJson(ADMIN_FILE, { ...hash(password), createdAt: Date.now() });
  writeFileSync(FIRST_PASSWORD_FILE, `ShopScout admin password (change it in the dashboard, then this file is deleted):\n\n${password}\n`);
  console.log(`[admin] First start: admin password saved to ${FIRST_PASSWORD_FILE}`);
}

export function checkPassword(password) {
  const a = readJson(ADMIN_FILE, null);
  if (!a || typeof password !== 'string' || password.length > 200) return false;
  const got = Buffer.from(hash(password, a.salt).hash, 'hex');
  const want = Buffer.from(a.hash, 'hex');
  return got.length === want.length && timingSafeEqual(got, want);
}

export function setPassword(newPassword) {
  writeJson(ADMIN_FILE, { ...hash(newPassword), createdAt: Date.now() });
  if (existsSync(FIRST_PASSWORD_FILE)) unlinkSync(FIRST_PASSWORD_FILE);
  sessions.clear(); // sign everyone out
}

// Slow down password guessing: 5 wrong tries -> wait 5 minutes.
export function loginAllowed(ip) {
  const a = attempts.get(ip);
  return !a || a.n < 5 || Date.now() > a.until;
}
export function loginFailed(ip) {
  const a = attempts.get(ip) || { n: 0, until: 0 };
  if (Date.now() > a.until && a.n >= 5) a.n = 0;
  a.n++; if (a.n >= 5) a.until = Date.now() + 5 * 60 * 1000;
  attempts.set(ip, a);
}
export function loginSucceeded(ip) { attempts.delete(ip); }

export function newSession() {
  const token = randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + SESSION_MS);
  return token;
}
export function endSession(token) { sessions.delete(token); }

export function sessionFrom(req) {
  const m = (req.headers.cookie || '').match(/(?:^|;\s*)ss_admin=([a-f0-9]{64})/);
  if (!m) return null;
  const exp = sessions.get(m[1]);
  if (!exp || exp < Date.now()) { sessions.delete(m[1]); return null; }
  return m[1];
}

export function sessionCookie(token, maxAgeMs = SESSION_MS) {
  return `ss_admin=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(maxAgeMs / 1000)}`;
}
