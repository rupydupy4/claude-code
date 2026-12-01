// Sign in with Google: the whole round trip with Google's side faked, plus the safety checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DATA = mkdtempSync(join(tmpdir(), 'shopscout-google-'));
process.env.SHOPSCOUT_DATA = DATA;
const google = await import('../lib/google.js');
const users = await import('../lib/users.js');
// save the accounts file now (it normally saves a moment later), then tidy up
after(() => { users.flushNow(); rmSync(DATA, { recursive: true, force: true }); });

const CLIENT = '1234-abc.apps.googleusercontent.com';
google.saveGoogleConfig({ clientId: CLIENT, clientSecret: 'GOCSPX-test-secret-value' });

const req = (cookie = '', host = 'localhost:8797') => ({ headers: { host, cookie }, socket: {} });
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const idToken = claims => `${b64({ alg: 'RS256' })}.${b64(claims)}.sig`;
const goodClaims = (extra = {}) => ({ iss: 'https://accounts.google.com', aud: CLIENT, sub: 'g-111', email: 'Sam@Example.com', email_verified: true, name: 'Sam', exp: Math.floor(Date.now() / 1000) + 600, ...extra });
const fakeGoogle = claims => async (url, opts) => {
  assert.equal(url, 'https://oauth2.googleapis.com/token');
  const body = new URLSearchParams(opts.body);
  assert.equal(body.get('client_secret'), 'GOCSPX-test-secret-value');
  assert.equal(body.get('redirect_uri'), 'http://localhost:8797/auth/google/callback');
  return { ok: true, json: async () => ({ id_token: idToken(claims) }) };
};

// start -> come back with the same state, as a browser would
function roundTrip(next) {
  const { url, cookie } = google.startUrl(req(), next);
  const u = new URL(url);
  assert.equal(u.origin + u.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(u.searchParams.get('client_id'), CLIENT);
  const state = u.searchParams.get('state');
  const cookieHeader = cookie.split(';')[0];
  return { state, cookieHeader };
}

test('Google sign-in only offered where Google allows it', () => {
  assert.ok(google.googleConfig().enabled);
  assert.ok(google.googleUsableHere(req()));                          // localhost: fine
  assert.ok(!google.googleUsableHere(req('', '192.168.1.100:8797')));  // Wi-Fi address: Google refuses it
  assert.throws(() => google.saveGoogleConfig({ clientId: 'nonsense', clientSecret: 'x'.repeat(20) }), /client ID/);
});

test('a full Google sign-in creates one account, and the same Google account gets it back', async () => {
  const { state, cookieHeader } = roundTrip('/account');
  const cb = new URL(`http://localhost:8797/auth/google/callback?code=abc&state=${state}`);
  const r = await google.finish(req(cookieHeader), cb, { fetchImpl: fakeGoogle(goodClaims()) });
  assert.equal(r.profile.email, 'Sam@Example.com');
  assert.equal(r.next, '/account');
  const first = users.googleUser(r.profile);
  assert.ok(first.created);
  assert.equal(first.user.email, 'sam@example.com');
  assert.equal(users.hasPassword(first.user), false);
  const again = users.googleUser(r.profile);
  assert.equal(again.user.id, first.user.id);
  assert.equal(again.created, false);
  // a Google-only account can add a password without a "current" one
  users.changePassword(first.user.id, '', 'a-new-password-1');
  assert.ok(users.checkLogin('sam@example.com', 'a-new-password-1'));
});

test('the reply must match the browser that started it', async () => {
  const { cookieHeader } = roundTrip('/account');
  const forged = new URL('http://localhost:8797/auth/google/callback?code=abc&state=someone-elses-state');
  await assert.rejects(google.finish(req(cookieHeader), forged, { fetchImpl: fakeGoogle(goodClaims()) }), /expired/);
  const { state } = roundTrip('/account');
  const noCookie = new URL(`http://localhost:8797/auth/google/callback?code=abc&state=${state}`);
  await assert.rejects(google.finish(req(''), noCookie, { fetchImpl: fakeGoogle(goodClaims()) }), /expired/);
});

test('tokens for another app, expired, or with an unverified email are refused', async () => {
  for (const [claims, why] of [
    [goodClaims({ aud: 'someone-else.apps.googleusercontent.com' }), /didn't work/],
    [goodClaims({ iss: 'https://evil.example' }), /didn't work/],
    [goodClaims({ exp: Math.floor(Date.now() / 1000) - 10 }), /didn't work/],
    [goodClaims({ email_verified: false }), /verified/],
  ]) {
    const { state, cookieHeader } = roundTrip('/account');
    const cb = new URL(`http://localhost:8797/auth/google/callback?code=abc&state=${state}`);
    await assert.rejects(google.finish(req(cookieHeader), cb, { fetchImpl: fakeGoogle(claims) }), why);
  }
  const { cookieHeader } = roundTrip('/account');
  await assert.rejects(google.finish(req(cookieHeader), new URL('http://localhost:8797/auth/google/callback?error=access_denied'), {}), /cancelled/);
});

test('Google links to an existing email account and removes its unverified password', () => {
  const u = users.createUser('pat@example.com', 'someone-guessed-this');
  const r = users.googleUser({ sub: 'g-222', email: 'PAT@example.com', name: 'Pat' });
  assert.equal(r.user.id, u.id);
  assert.ok(r.linked);
  assert.equal(users.checkLogin('pat@example.com', 'someone-guessed-this'), null);
  assert.equal(users.publicUser(r.user).google, true);
});

test('after sign-in, people are only sent to pages on this site', async () => {
  for (const next of ['https://evil.example/', '//evil.example', '/\\evil.example', 'javascript:alert(1)']) {
    const { state, cookieHeader } = roundTrip(next);
    const cb = new URL(`http://localhost:8797/auth/google/callback?code=abc&state=${state}`);
    const r = await google.finish(req(cookieHeader), cb, { fetchImpl: fakeGoogle(goodClaims({ sub: 'g-333', email: 'x@example.com' })) });
    assert.equal(r.next, '/account', next);
  }
});
