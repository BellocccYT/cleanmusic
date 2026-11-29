/**
 * Pure server tests (no Miniflare): IP prefixes, rate table and base schema.
 * Run with the worker tests: npm test.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { ipPrefix } from '../src/ip.js';
import { RATE, SCHEMA } from '../src/config.js';

const require = createRequire(import.meta.url);
const proto = require('../../../lib/social-protocol.js');

test('ipPrefix keeps only /24 for IPv4 and /48 for IPv6', () => {
  assert.equal(ipPrefix('203.0.113.7'), '203.0.113');
  assert.equal(ipPrefix('  198.51.100.42  '), '198.51.100');
  assert.equal(ipPrefix('2001:db8:1:2::5'), '2001:db8:1');
  assert.equal(ipPrefix('2001:0db8:0001:0002:0000:0000:0000:0005'), '2001:db8:1');
  assert.equal(ipPrefix('::1'), '0:0:0');
  assert.equal(ipPrefix(''), 'unbekannt');
  assert.equal(ipPrefix(null), 'unbekannt');
  assert.equal(ipPrefix('not-an-ip'), 'unbekannt');
});

test('rate table has sane triples for every endpoint key', () => {
  const keys = Object.keys(RATE);
  assert.ok(keys.length >= 20, `only ${keys.length} rate keys`);
  for (const key of keys) {
    const row = RATE[key];
    assert.ok(Array.isArray(row) && row.length === 3, `${key} is not a triple`);
    const [normal, fresh, windowMs] = row;
    assert.ok(Number.isFinite(normal) && normal > 0, `${key} normal limit`);
    assert.ok(Number.isFinite(fresh) && fresh > 0, `${key} fresh limit`);
    assert.ok(fresh <= normal, `${key}: fresh limit must not be higher`);
    assert.ok(Number.isFinite(windowMs) && windowMs >= 1000, `${key} window`);
  }
});

test('base schema covers the core tables', () => {
  assert.ok(Array.isArray(SCHEMA) && SCHEMA.length >= 10);
  const sql = SCHEMA.join('\n');
  for (const table of ['accounts', 'friends', 'blocks', 'codes', 'activity', 'reactions', 'reports', 'bans', 'nonces', 'limits', 'meta']) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`), `missing table ${table}`);
  }
  for (const index of ['accounts_seen', 'codes_expires', 'activity_at', 'reactions_at', 'reports_at', 'nonces_exp', 'limits_exp']) {
    assert.match(sql, new RegExp(`CREATE INDEX IF NOT EXISTS ${index}\\b`), `missing index ${index}`);
  }
});

test('routes cover every signed protocol endpoint and nothing else', () => {
  const source = fs.readFileSync(new URL('../src/routes.js', import.meta.url), 'utf8');
  const protocolPaths = new Set(proto.ENDPOINTS.map(([, path]) => path));
  for (const path of protocolPaths) {
    assert.ok(source.includes(`'${path}'`), `routes.js is missing ${path}`);
  }
  const handled = Array.from(source.matchAll(/case '(\/v1\/[^']+)'/g), (match) => match[1]);
  assert.ok(handled.length >= 20, `only ${handled.length} routes found`);
  for (const path of handled) {
    assert.ok(protocolPaths.has(path), `routes.js handles an unknown endpoint ${path}`);
  }
  assert.equal(new Set(handled).size, handled.length, 'duplicate route case');
});
