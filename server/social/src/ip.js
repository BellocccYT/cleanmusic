/**
 * Pure IP-prefix helper (Worker side, before anything reaches the hub).
 * The full address never leaves src/index.js – only /24 (IPv4) or /48 (IPv6).
 * Tested without Miniflare in test/ip.test.js.
 */
export function ipPrefix(ip) {
  const value = String(ip || '').trim();
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/.exec(value);
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}`;
  if (value.includes(':')) {
    const [head, tail = ''] = value.toLowerCase().split('::');
    const left = head ? head.split(':') : [];
    const right = tail ? tail.split(':') : [];
    const groups = left.concat(new Array(Math.max(0, 8 - left.length - right.length)).fill('0'), right);
    return groups
      .slice(0, 3)
      .map((group) => group.replace(/^0+(?=.)/, ''))
      .join(':');
  }
  return 'unbekannt';
}
