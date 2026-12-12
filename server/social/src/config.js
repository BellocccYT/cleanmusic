/**
 * Shared server constants, the base schema and the rate table.
 *
 * Kept in one place so the hub, the module handlers and the cleanup job agree
 * on limits and table names. Feature modules (groups, requests, presence,
 * rooms) bring their own schema and rate entries and are spread in here.
 */
import * as groups from './groups.js';
import * as requests from './requests.js';
import * as presence from './presence.js';
import * as rooms from './rooms.js';
import * as codes from './codes.js';

export const MIN = 60 * 1000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
export const NEW_ACCOUNT_MS = DAY;
export const INACTIVE_MS = 365 * DAY;
export const REPORT_KEEP_MS = 30 * DAY;
export const NAME_REPORTS = 3;
export const INBOX_MAX = 100;
// All signed requests per network prefix (hashed) in 10 minutes. 2.8: was 600 –
// several devices behind one connection (or a busy /24) hit it while polling.
export const IP_LIMIT = 1200;

// [limit, limit for accounts younger than 24 h, window in ms] per account key.
// Friend codes (code, redeem, redeemMiss) come from codes.js since 2.8.
export const RATE = {
  activity: [1, 1, 15 * 1000],
  react: [30, 10, MIN],
  report: [10, 3, DAY],
  block: [60, 20, HOUR],
  remove: [60, 20, HOUR],
  random: [10, 10, DAY],
  friends: [60, 60, MIN], // 2.8: was 30 — accepting many requests reloads the list each time
  avatar: [30, 12, HOUR], // 2.16: preset profile picture, no once-a-day limit like the name
  ...codes.CODE_RATE,
  ...groups.GROUP_RATE,
  ...requests.REQUEST_RATE,
  ...presence.PRESENCE_RATE,
  ...rooms.ROOM_RATE,
};

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, pubkey TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    name_random INTEGER NOT NULL DEFAULT 1, name_at INTEGER NOT NULL DEFAULT 0, avatar TEXT NOT NULL DEFAULT '',
    created INTEGER NOT NULL, seen INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS accounts_seen ON accounts (seen)',
  'CREATE TABLE IF NOT EXISTS friends (a TEXT NOT NULL, b TEXT NOT NULL, since INTEGER NOT NULL, PRIMARY KEY (a, b))',
  'CREATE INDEX IF NOT EXISTS friends_b ON friends (b)',
  'CREATE TABLE IF NOT EXISTS blocks (a TEXT NOT NULL, b TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (a, b))',
  'CREATE INDEX IF NOT EXISTS blocks_b ON blocks (b)',
  'CREATE TABLE IF NOT EXISTS codes (hash TEXT PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS codes_owner ON codes (owner)',
  'CREATE INDEX IF NOT EXISTS codes_expires ON codes (expires)',
  'CREATE TABLE IF NOT EXISTS activity (id TEXT PRIMARY KEY, ref TEXT NOT NULL, playing INTEGER NOT NULL, at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS activity_at ON activity (at)',
  `CREATE TABLE IF NOT EXISTS reactions (rid INTEGER PRIMARY KEY, to_id TEXT NOT NULL, from_id TEXT NOT NULL,
    emoji TEXT NOT NULL, title TEXT NOT NULL, at INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS reactions_to ON reactions (to_id, at)',
  'CREATE INDEX IF NOT EXISTS reactions_at ON reactions (at)',
  `CREATE TABLE IF NOT EXISTS reports (reporter TEXT NOT NULL, target TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL,
    PRIMARY KEY (reporter, target))`,
  'CREATE INDEX IF NOT EXISTS reports_at ON reports (at)',
  'CREATE INDEX IF NOT EXISTS reports_target ON reports (target, reason, at)',
  'CREATE TABLE IF NOT EXISTS bans (id TEXT PRIMARY KEY, at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS nonces (id TEXT NOT NULL, nonce TEXT NOT NULL, exp INTEGER NOT NULL, PRIMARY KEY (id, nonce))',
  'CREATE INDEX IF NOT EXISTS nonces_exp ON nonces (exp)',
  'CREATE TABLE IF NOT EXISTS limits (bucket TEXT PRIMARY KEY, n INTEGER NOT NULL, exp INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS limits_exp ON limits (exp)',
  'CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)',
];
