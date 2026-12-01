// Admin login. The password is stored only as a salted scrypt hash in data/admin.json.
// On first start a random password is created and written to data/ADMIN-PASSWORD.txt
// (change it in the dashboard; that file is then deleted).
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR, readJson, writeJson } from './store.js';
import * as sessions from './sessions.js';

const ADMIN_FILE = 'admin.json';
const FIRST_PASSWORD_FILE = join(DATA_DIR, 'ADMIN-PASSWORD.txt');
const SESSION_MS = 7 * 24 * 3600 * 1000;
const COOKIE = 'ss_admin';

export function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  return { salt, hash: scryptSync(password, salt, 64).toString('hex') };
}
export function verifyPassword(password, record) {
  // accounts made with Google have no password at all
  if (!record || !record.hash || !record.salt || typeof password !== 'string' || password.length > 200) return false;
  const got = Buffer.from(hashPassword(password, record.salt).hash, 'hex');
  const want = Buffer.from(record.hash, 'hex');
  return got.length === want.length && timingSafeEqual(got, want);
}

export function ensureAdmin() {
  if (readJson(ADMIN_FILE, null)) return;
  // readable but hard to guess, e.g. "kite-6Ffz-ember-9QaL"
  const words = ['amber', 'birch', 'cobalt', 'delta', 'ember', 'fable', 'harbor', 'kite', 'lumen', 'maple', 'nova', 'orbit', 'pixel', 'quartz', 'river', 'sable'];
  const pick = () => words[randomBytes(1)[0] % words.length];
  const chunk = () => randomBytes(3).toString('base64').replace(/[+/=]/g, 'x');
  const password = process.env.ADMIN_PASSWORD || `${pick()}-${chunk()}-${pick()}-${chunk()}`;
  writeJson(ADMIN_FILE, { ...hashPassword(password), createdAt: Date.now() });
  if (!process.env.ADMIN_PASSWORD) {
    writeFileSync(FIRST_PASSWORD_FILE, `ShopScout admin password (change it in the dashboard, then this file is deleted):\n\n${password}\n`);
    console.log(`[admin] First start: admin password saved to ${FIRST_PASSWORD_FILE}`);
  }
}

export function checkPassword(password) { return verifyPassword(password, readJson(ADMIN_FILE, null)); }

export function setPassword(newPassword) {
  writeJson(ADMIN_FILE, { ...hashPassword(newPassword), createdAt: Date.now() });
  if (existsSync(FIRST_PASSWORD_FILE)) unlinkSync(FIRST_PASSWORD_FILE);
  sessions.endAll('admin'); // sign everyone out
}

// Slow down password guessing: 5 wrong tries -> wait 5 minutes (per address, per purpose).
const attempts = new Map();
export function loginAllowed(key) {
  const a = attempts.get(key);
  return !a || a.n < 5 || Date.now() > a.until;
}
export function loginFailed(key) {
  const a = attempts.get(key) || { n: 0, until: 0 };
  if (Date.now() > a.until && a.n >= 5) a.n = 0;
  a.n++; if (a.n >= 5) a.until = Date.now() + 5 * 60 * 1000;
  attempts.set(key, a);
  if (attempts.size > 10000) attempts.delete(attempts.keys().next().value);
}
export function loginSucceeded(key) { attempts.delete(key); }

export function newSession() { return sessions.create('admin', 'admin', SESSION_MS); }
export function endSession(token) { sessions.end(token); }
export function sessionFrom(req) {
  const t = sessions.cookieValue(req, COOKIE);
  return sessions.get('admin', t) ? t : null;
}
export function sessionCookie(req, token, maxAgeMs = SESSION_MS) { return sessions.cookie(req, COOKIE, token, maxAgeMs); }
