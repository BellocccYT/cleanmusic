/**
 * CleanMusic Social (Weg B) – Cloudflare Worker entry.
 *
 * The Worker only forwards /v1/* to one Durable Object ("hub", SQLite) that
 * lives in the EU jurisdiction. The client IP never travels further than this
 * file: only its network prefix (/24 for IPv4, /48 for IPv6) goes to the hub,
 * which hashes it with a salt that changes every day (rate limits only).
 */
import { SocialHub } from './hub.js';
import { SyncVault } from './vault.js';
import { ipPrefix } from './ip.js';
import sp from '../../../lib/sync-protocol.js';

export { SocialHub, SyncVault, ipPrefix };

function hubStub(env) {
  // Production: the data stays in the EU. Local runs (Miniflare, wrangler dev)
  // do not support jurisdictions and set LOCAL_DEV=true (never in wrangler.toml).
  const namespace = env.LOCAL_DEV === 'true' ? env.HUB : env.HUB.jurisdiction('eu');
  return namespace.get(namespace.idFromName('hub'));
}

// Konto & Abgleich aus der Web-App: CORS nur für die eigenen Seiten
// (sync-protocol ALLOWED_ORIGINS). Desktop und Android brauchen das nicht.
function corsHeaders(origin) {
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, POST',
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-max-age': '600',
    vary: 'Origin',
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/v1/')) {
      return new Response('CleanMusic Social', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    const syncPath = sp.isSyncPath(url.pathname);
    const origin = syncPath ? sp.corsOrigin(request.headers.get('origin')) : '';
    if (syncPath && request.method === 'OPTIONS') {
      return new Response(null, { status: origin ? 204 : 403, headers: origin ? corsHeaders(origin) : { vary: 'Origin' } });
    }
    const headers = new Headers(request.headers);
    headers.set('cm-ip', ipPrefix(request.headers.get('cf-connecting-ip')));
    const response = await hubStub(env).fetch(new Request(request, { headers }));
    if (!origin) return response;
    const out = new Response(response.body, response);
    Object.entries(corsHeaders(origin)).forEach(([key, value]) => out.headers.set(key, value));
    return out;
  },
};
