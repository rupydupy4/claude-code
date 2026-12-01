// "Sign in with Google" (OpenID Connect, authorisation-code flow, no extra packages).
//
// Set up once: in Google Cloud Console make an OAuth client ("Web application"), add the
// redirect address shown in the admin dashboard, then paste the client ID and secret into the
// dashboard (saved in data/google.json) or set GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET.
//
// Safety: a random `state` value ties Google's reply to the browser that started it (cookie),
// the code is swapped for the ID token directly with Google over https using our secret, and the
// token's audience, issuer, expiry and verified-email flag are all checked before signing in.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readJson, writeJson } from './store.js';

const FILE = 'google.json';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const STATE_COOKIE = 'ss_gstate';
const STATE_MS = 10 * 60 * 1000;

export function googleConfig() {
  const saved = readJson(FILE, {}) || {};
  const clientId = process.env.GOOGLE_CLIENT_ID || saved.clientId || '';
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || saved.clientSecret || '';
  return { clientId, clientSecret, fromEnv: !!process.env.GOOGLE_CLIENT_ID, enabled: !!(clientId && clientSecret) };
}

export function saveGoogleConfig({ clientId, clientSecret }) {
  clientId = String(clientId || '').trim();
  clientSecret = String(clientSecret || '').trim();
  if (!clientId && !clientSecret) { writeJson(FILE, {}); return; } // switch off
  if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId)) throw new Error('That doesn\'t look like a Google client ID (it ends in .apps.googleusercontent.com).');
  const old = readJson(FILE, {}) || {};
  // leaving the secret box empty keeps the one already saved
  const secret = clientSecret || (old.clientId === clientId ? old.clientSecret : '');
  if (!secret || secret.length < 10) throw new Error('Please paste the client secret too.');
  writeJson(FILE, { clientId, clientSecret: secret, savedAt: Date.now() });
}

// The address Google sends people back to. Must be added exactly in Google Cloud Console.
// PUBLIC_URL (e.g. https://shopscout.co.uk) wins once the site is online.
export function redirectUri(req) {
  const base = process.env.PUBLIC_URL
    || `${req.headers['x-forwarded-proto'] === 'https' || req.socket.encrypted ? 'https' : 'http'}://${req.headers.host}`;
  return base.replace(/\/+$/, '') + '/auth/google/callback';
}

// Google only accepts http:// for localhost; anything else must be https on a real domain.
export function googleUsableHere(req) {
  const uri = redirectUri(req);
  const host = new URL(uri).hostname;
  return uri.startsWith('https://') ? !/^\d+\.\d+\.\d+\.\d+$/.test(host) : (host === 'localhost' || host === '127.0.0.1');
}

const stateCookie = (req, value, maxAgeMs) => {
  const secure = process.env.COOKIE_SECURE === '1' || req.headers['x-forwarded-proto'] === 'https' || !!req.socket.encrypted;
  return `${STATE_COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/auth/google; Max-Age=${Math.floor(maxAgeMs / 1000)}${secure ? '; Secure' : ''}`;
};

// only send people back to a page on this site
const safeNext = n => (typeof n === 'string' && /^\/[a-z0-9/_-]*(\?[\w=&%.-]*)?$/i.test(n) && !n.startsWith('//') ? n : '/account');

// Step 1: send the browser to Google.
export function startUrl(req, next) {
  const { clientId } = googleConfig();
  const state = randomBytes(24).toString('base64url');
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(req),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });
  const cookieVal = `${state}.${Buffer.from(safeNext(next)).toString('base64url')}`;
  return { url: `${AUTH_URL}?${params}`, cookie: stateCookie(req, cookieVal, STATE_MS) };
}

function cookieState(req) {
  const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${STATE_COOKIE}=([A-Za-z0-9_-]+)\\.([A-Za-z0-9_-]*)`));
  if (!m) return null;
  let next = '/account';
  try { next = safeNext(Buffer.from(m[2], 'base64url').toString('utf8')); } catch { /* default */ }
  return { state: m[1], next };
}

const sameString = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

// Step 2: Google sent the browser back with ?code=...&state=...
// Returns { profile: { sub, email, name }, next, clearCookie } or throws with a friendly message.
export async function finish(req, url, { fetchImpl = fetch } = {}) {
  const clearCookie = stateCookie(req, 'x', 0);
  const fail = msg => Object.assign(new Error(msg), { clearCookie });
  if (url.searchParams.get('error')) throw fail(url.searchParams.get('error') === 'access_denied' ? 'Google sign-in was cancelled.' : 'Google sign-in didn\'t work. Please try again.');
  const saved = cookieState(req);
  const state = url.searchParams.get('state') || '';
  if (!saved || !state || !sameString(saved.state, state)) throw fail('That sign-in link has expired. Please try again.');
  const code = url.searchParams.get('code');
  if (!code) throw fail('Google sign-in didn\'t work. Please try again.');

  const { clientId, clientSecret } = googleConfig();
  const res = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri(req), grant_type: 'authorization_code' }),
  });
  const tok = await res.json().catch(() => ({}));
  if (!res.ok || !tok.id_token) throw fail('Google sign-in didn\'t work. Please try again.');

  // The token came straight from Google over https in reply to our secret, so its signature
  // doesn't need re-checking (Google's own guidance) — but the contents are still checked.
  let claims;
  try { claims = JSON.parse(Buffer.from(tok.id_token.split('.')[1], 'base64url').toString('utf8')); } catch { throw fail('Google sign-in didn\'t work. Please try again.'); }
  const okIssuer = claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com';
  const okAud = claims.aud === clientId || (Array.isArray(claims.aud) && claims.aud.includes(clientId));
  if (!okIssuer || !okAud || !claims.sub || !(claims.exp * 1000 > Date.now())) throw fail('Google sign-in didn\'t work. Please try again.');
  if (!claims.email || claims.email_verified !== true && claims.email_verified !== 'true') throw fail('Your Google account\'s email isn\'t verified, so we can\'t use it to sign in.');

  return { profile: { sub: String(claims.sub), email: String(claims.email), name: claims.name ? String(claims.name).slice(0, 100) : null }, next: saved.next, clearCookie };
}
