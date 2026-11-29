/**
 * Request security: signatures, replay protection, proof of work and the
 * daily-salted IP prefix hash. All functions take the hub as first argument
 * and only use its small SQL/meta helpers, so the hub stays the single owner
 * of storage while this module stays free of storage details.
 */
import names from '../../../lib/social-names.js';
import proto from '../../../lib/social-protocol.js';
import { fail } from './http.js';

const encoder = new TextEncoder();

export async function sha256(data) {
  return new Uint8Array(
    await crypto.subtle.digest('SHA-256', typeof data === 'string' ? encoder.encode(data) : data)
  );
}

export async function verifySignature(rawKey, text, signature) {
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      rawKey,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    return await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      signature,
      encoder.encode(text)
    );
  } catch {
    return false;
  }
}

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(text)));
}

/** A prefix that changes daily, so rate-limit buckets cannot be linked over time. */
export async function ipHash(hub, prefix, now) {
  const key = `salt:${proto.powDay(now)}`;
  let salt = hub.meta(key);
  if (!salt) {
    salt = proto.toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
    hub.run("DELETE FROM meta WHERE k LIKE 'salt:%'");
    hub.setMeta(key, salt);
  }
  return proto.toBase64Url(await hmac(salt, prefix)).slice(0, 22);
}

/** Checks the ECDSA headers and returns the account id, or a Response. */
export async function authenticate(hub, request, method, path, body, now) {
  const header = (name) => request.headers.get(proto.HEADERS[name]) || '';
  const key = header('key');
  const time = header('time');
  const nonce = header('nonce');
  const sig = header('sig');
  if (!proto.validPublicKey(key) || !proto.validNonce(nonce) || !proto.validSignature(sig)) {
    return fail(401, 'signatur', 'Die Anfrage ist nicht signiert.');
  }
  if (!proto.timeOk(time, now)) return fail(401, 'zeit', 'Die Uhrzeit deines Geräts weicht mehr als 5 Minuten ab.');
  const raw = proto.fromBase64Url(key);
  if (raw.length !== 65 || raw[0] !== 4) return fail(401, 'signatur', 'Der Schlüssel ist ungültig.');
  const bodyHash = proto.toBase64Url(await sha256(body));
  const ok = await verifySignature(
    raw,
    proto.canonical(method, path, time, nonce, bodyHash),
    proto.fromBase64Url(sig)
  );
  if (!ok) return fail(401, 'signatur', 'Die Signatur stimmt nicht.');
  return { id: names.accountIdFromDigest(await sha256(raw)), key };
}

/** One accepted nonce per account; replaying a request is rejected. */
export function useNonce(hub, id, nonce, now) {
  if (hub.one('SELECT 1 AS x FROM nonces WHERE id = ? AND nonce = ?', id, nonce)) return false;
  hub.run('INSERT INTO nonces (id, nonce, exp) VALUES (?, ?, ?)', id, nonce, now + 2 * proto.MAX_SKEW_MS);
  return true;
}

/** Verifies the client's proof of work for account creation. */
export async function powOk(hub, id, pow, now) {
  if (!pow || typeof pow !== 'object') return false;
  const day = String(pow.day || '');
  const counter = Number(pow.counter);
  if (!proto.powDayOk(day, now) || !Number.isSafeInteger(counter) || counter < 0) return false;
  return proto.leadingZeroBits(await sha256(proto.powInput(id, day, counter))) >= hub.powBits();
}
