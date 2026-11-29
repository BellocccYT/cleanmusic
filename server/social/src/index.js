/**
 * CleanMusic Social (Weg B) – Cloudflare Worker entry.
 *
 * The Worker only forwards /v1/* to one Durable Object ("hub", SQLite) that
 * lives in the EU jurisdiction. The client IP never travels further than this
 * file: only its network prefix (/24 for IPv4, /48 for IPv6) goes to the hub,
 * which hashes it with a salt that changes every day (rate limits only).
 */
import { SocialHub } from './hub.js';
import { ipPrefix } from './ip.js';

export { SocialHub, ipPrefix };

function hubStub(env) {
  // Production: the data stays in the EU. Local runs (Miniflare, wrangler dev)
  // do not support jurisdictions and set LOCAL_DEV=true (never in wrangler.toml).
  const namespace = env.LOCAL_DEV === 'true' ? env.HUB : env.HUB.jurisdiction('eu');
  return namespace.get(namespace.idFromName('hub'));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/v1/')) {
      return new Response('CleanMusic Social', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    const headers = new Headers(request.headers);
    headers.set('cm-ip', ipPrefix(request.headers.get('cf-connecting-ip')));
    return hubStub(env).fetch(new Request(request, { headers }));
  },
};
