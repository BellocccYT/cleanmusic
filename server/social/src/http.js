/** Small JSON response helpers shared by the hub and its modules. */
export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export function fail(status, error, message) {
  return json({ error, message }, status);
}

export const TOO_MANY = () => fail(429, 'zu-oft', 'Zu viele Anfragen – bitte kurz warten.');

// 2.8: what was limited – the lead of the message older apps show as they are.
const RATE_LEAD = {
  code: 'Du hast gerade sehr viele Freundescodes erstellt',
  redeem: 'Du hast gerade sehr viele Codes eingelöst',
  redeemMiss: 'Zu viele ungültige oder abgelaufene Codes',
  friends: 'Die Freundesliste wurde sehr oft geladen',
  answer: 'Du hast gerade sehr viele Anfragen beantwortet',
  ip: 'Aus deinem Netz kommen gerade sehr viele Anfragen',
};

/**
 * 2.8: the hub turns every TOO_MANY into this answer – which limit it was
 * (`what`, the RATE name or "ip") and when it works again (`retryAt`, server
 * time, plus a Retry-After header). New apps build their own text from both;
 * older apps show `message`, which says the same in German.
 */
export function tooMany(info, now) {
  const retryAt = Math.max(now + 1000, Math.round(Number(info && info.retryAt) || 0));
  const seconds = Math.ceil((retryAt - now) / 1000);
  const when = seconds < 90 ? `in ${seconds} Sekunden` : `in ${Math.ceil(seconds / 60)} Minuten`;
  const what = String((info && info.what) || '');
  const lead = RATE_LEAD[what] || 'Zu viele Anfragen in kurzer Zeit';
  return new Response(JSON.stringify({ error: 'zu-oft', message: `${lead} – wieder möglich ${when}.`, what, retryAt }), {
    status: 429,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'retry-after': String(seconds),
    },
  });
}
