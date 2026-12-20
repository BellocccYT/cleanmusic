'use strict';

/**
 * Spotify Web Playback SDK – pure helpers (Phase 1).
 *
 * Shared by the main process (PKCE login, token refresh, API calls) and the
 * test window (plain-text report). No tokens are stored or logged here:
 * everything is pure, deterministic given its inputs and covered by
 * test/spotify-auth.test.js.
 */
const crypto = require('node:crypto');

const DEFAULT_REDIRECT_PORT = 4793;
const DEFAULT_REDIRECT_PATH = '/callback';
const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const API_BASE = 'https://api.spotify.com';
const SCOPES = Object.freeze([
  'streaming',
  'user-read-email',
  'user-read-private',
  'user-read-playback-state',
  'user-modify-playback-state',
]);
// Fixed, well-known track for the feasibility test (Ed Sheeran – Shape of You).
const TEST_TRACK_URI = 'spotify:track:7qiZfU4dY1lWllzX7mPBI3';

function base64url(buffer) {
  return Buffer.from(buffer).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function validClientId(value) {
  const text = String(value == null ? '' : value).trim();
  return /^[A-Za-z0-9]{16,64}$/.test(text);
}

function validPort(value) {
  const port = Number(value);
  return Number.isInteger(port) && port >= 1024 && port <= 65535;
}

function redirectUri(port) {
  const safe = validPort(port) ? Number(port) : DEFAULT_REDIRECT_PORT;
  return `http://127.0.0.1:${safe}${DEFAULT_REDIRECT_PATH}`;
}

function createPkce() {
  const verifier = base64url(crypto.randomBytes(64));
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

function createState() {
  return base64url(crypto.randomBytes(24));
}

function authorizeUrl({ clientId, redirect, state, challenge, scopes } = {}) {
  const params = new URLSearchParams();
  params.set('client_id', String(clientId || ''));
  params.set('response_type', 'code');
  params.set('redirect_uri', String(redirect || ''));
  params.set('state', String(state || ''));
  params.set('scope', (Array.isArray(scopes) && scopes.length ? scopes : SCOPES).join(' '));
  params.set('code_challenge_method', 'S256');
  params.set('code_challenge', String(challenge || ''));
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

function parseCallback(rawUrl) {
  let url;
  try {
    url = new URL(String(rawUrl || ''), 'http://127.0.0.1');
  } catch {
    return null;
  }
  if (url.pathname !== DEFAULT_REDIRECT_PATH) return null;
  const state = String(url.searchParams.get('state') || '');
  if (!state) return null;
  return {
    code: String(url.searchParams.get('code') || ''),
    state,
    error: String(url.searchParams.get('error') || ''),
    errorDescription: String(url.searchParams.get('error_description') || ''),
  };
}

function sameState(a, b) {
  const left = Buffer.from(String(a || ''));
  const right = Buffer.from(String(b || ''));
  if (!left.length || left.length !== right.length) return false;
  try {
    return crypto.timingSafeEqual(left, right);
  } catch {
    return false;
  }
}

function tokenRequestBody({ grantType, code, redirect, clientId, verifier, refreshToken } = {}) {
  const body = new URLSearchParams();
  body.set('grant_type', String(grantType || 'authorization_code'));
  if (grantType === 'refresh_token') {
    body.set('refresh_token', String(refreshToken || ''));
  } else {
    body.set('code', String(code || ''));
    body.set('redirect_uri', String(redirect || ''));
    body.set('code_verifier', String(verifier || ''));
  }
  body.set('client_id', String(clientId || ''));
  return body.toString();
}

function normalizeTokenResponse(status, data, options = {}) {
  const now = Number.isFinite(Number(options.now)) ? Number(options.now) : Date.now();
  const payload = data && typeof data === 'object' ? data : {};
  if (!(Number(status) >= 200 && Number(status) < 300)) {
    const code = typeof payload.error === 'string' ? payload.error : `http-${Number(status) || 0}`;
    return { ok: false, error: code };
  }
  const accessToken = typeof payload.access_token === 'string' ? payload.access_token : '';
  const refreshToken =
    typeof payload.refresh_token === 'string' && payload.refresh_token
      ? payload.refresh_token
      : String(options.previousRefresh || '');
  const expiresIn = Number(payload.expires_in);
  if (!accessToken || !refreshToken) return { ok: false, error: 'invalid-token-response' };
  return {
    ok: true,
    tokens: {
      access: accessToken,
      refresh: refreshToken,
      expiresAt: now + (Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600) * 1000,
      scope: typeof payload.scope === 'string' ? payload.scope : '',
      at: now,
    },
  };
}

function accessExpired(expiresAt, now = Date.now(), skewMs = 60000) {
  return !Number.isFinite(Number(expiresAt)) || Number(expiresAt) - Number(now) <= skewMs;
}

module.exports = {
  DEFAULT_REDIRECT_PORT,
  DEFAULT_REDIRECT_PATH,
  AUTHORIZE_URL,
  TOKEN_URL,
  API_BASE,
  SCOPES,
  TEST_TRACK_URI,
  base64url,
  validClientId,
  validPort,
  redirectUri,
  createPkce,
  createState,
  authorizeUrl,
  parseCallback,
  sameState,
  tokenRequestBody,
  normalizeTokenResponse,
  accessExpired,
};
