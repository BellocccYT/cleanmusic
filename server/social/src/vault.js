/**
 * SyncVault – ein Durable Object (SQLite) je Konto mit den verschlüsselten
 * Datensätzen des Abgleichs (docs/PLAN-SYNC.md).
 *
 * Nur der Hub ruft es auf (nach geprüfter Sitzung); der Worker leitet nie
 * direkt hierher. Gespeichert je Datensatz: Schlüssel-Hash (HMAC auf dem
 * Gerät), laufende Nummer, Zeitstempel, Geräte-ID, gelöscht ja/nein, Größe und
 * der verschlüsselte Inhalt. Gelöschtes bleibt 90 Tage als Grabstein.
 *
 * Regeln: Letzter Schreiber gewinnt (Zeit, dann Geräte-ID). Wer seit einem
 * schon weggeräumten Grabstein nicht mehr abgeglichen hat, bekommt `reset` und
 * gleicht einmal komplett ab.
 */
import { DurableObject } from 'cloudflare:workers';
import sp from '../../../lib/sync-protocol.js';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS records (k TEXT PRIMARY KEY, seq INTEGER NOT NULL, at INTEGER NOT NULL, dev TEXT NOT NULL,
    del INTEGER NOT NULL, size INTEGER NOT NULL, blob TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS records_seq ON records (seq)',
  'CREATE INDEX IF NOT EXISTS records_del ON records (del, at)',
  'CREATE TABLE IF NOT EXISTS vmeta (k TEXT PRIMARY KEY, v INTEGER NOT NULL)',
];

function reply(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
}

export class SyncVault extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    let test = {};
    try {
      test = env.TEST_LIMITS ? JSON.parse(env.TEST_LIMITS) : {};
    } catch {
      test = {};
    }
    this.limits = {
      accountBytes: Number(test.syncAccountBytes) || sp.LIMITS.accountBytes,
      accountRecords: Number(test.syncAccountRecords) || sp.LIMITS.accountRecords,
      recordChars: Number(test.syncRecordChars) || sp.LIMITS.recordChars,
      tombstoneTtlMs: Number(test.syncTombstoneTtlMs) || sp.LIMITS.tombstoneTtlMs,
    };
    ctx.blockConcurrencyWhile(async () => {
      SCHEMA.forEach((statement) => this.sql.exec(statement));
    });
  }

  all(query, ...args) {
    return this.sql.exec(query, ...args).toArray();
  }

  one(query, ...args) {
    return this.all(query, ...args)[0] || null;
  }

  get(key) {
    const row = this.one('SELECT v FROM vmeta WHERE k = ?', key);
    return row ? Number(row.v) : 0;
  }

  set(key, value) {
    this.sql.exec('INSERT INTO vmeta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v', key, value);
  }

  totals() {
    const row = this.one('SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM records');
    return { count: Number(row.n), bytes: Number(row.bytes) };
  }

  /** Alte Grabsteine weg; merkt sich die höchste weggeräumte Nummer. */
  purge(now) {
    const before = now - this.limits.tombstoneTtlMs;
    const row = this.one('SELECT MAX(seq) AS s FROM records WHERE del = 1 AND at < ?', before);
    if (row && row.s != null) {
      this.sql.exec('DELETE FROM records WHERE del = 1 AND at < ?', before);
      this.set('purged', Math.max(this.get('purged'), Number(row.s)));
    }
  }

  push(records, now) {
    this.purge(now);
    let { count, bytes } = this.totals();
    let seq = this.get('seq');
    const accepted = [];
    const rejected = [];
    for (const input of records) {
      const record = sp.cleanRecord(input, now, this.limits);
      if (record.error) {
        rejected.push({ k: record.k || (input && typeof input.k === 'string' ? input.k.slice(0, 43) : ''), reason: record.error });
        continue;
      }
      const existing = this.one('SELECT seq, at, dev, size FROM records WHERE k = ?', record.k);
      if (existing && !sp.isNewer(record, existing)) {
        rejected.push({ k: record.k, reason: 'aelter', seq: Number(existing.seq) });
        continue;
      }
      const nextBytes = bytes - (existing ? Number(existing.size) : 0) + record.size;
      const nextCount = count + (existing ? 0 : 1);
      if (nextBytes > this.limits.accountBytes || nextCount > this.limits.accountRecords) {
        rejected.push({ k: record.k, reason: 'voll' });
        continue;
      }
      seq += 1;
      this.sql.exec(
        `INSERT INTO records (k, seq, at, dev, del, size, blob) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (k) DO UPDATE SET seq = excluded.seq, at = excluded.at, dev = excluded.dev,
           del = excluded.del, size = excluded.size, blob = excluded.blob`,
        record.k,
        seq,
        record.at,
        record.dev,
        record.del ? 1 : 0,
        record.size,
        record.blob
      );
      bytes = nextBytes;
      count = nextCount;
      accepted.push({ k: record.k, seq });
    }
    this.set('seq', seq);
    return reply({ ok: true, accepted, rejected, seq, count, bytes, limits: this.publicLimits() });
  }

  pull(since, limit, now) {
    this.purge(now);
    const seq = this.get('seq');
    const purged = this.get('purged');
    // Verpasste Grabsteine oder ein Stand, den es hier nie gab: einmal alles.
    const reset = since > seq || (since > 0 && since < purged);
    const from = reset ? 0 : since;
    const rows = this.all(
      'SELECT k, seq, at, dev, del, blob FROM records WHERE seq > ? ORDER BY seq LIMIT ?',
      from,
      limit
    );
    const { count, bytes } = this.totals();
    return reply({
      ok: true,
      reset,
      records: rows.map((row) => ({
        k: row.k,
        seq: Number(row.seq),
        at: Number(row.at),
        dev: row.dev,
        del: Boolean(row.del),
        blob: row.blob,
      })),
      more: rows.length === limit,
      seq,
      count,
      bytes,
      limits: this.publicLimits(),
    });
  }

  publicLimits() {
    return { bytes: this.limits.accountBytes, records: this.limits.accountRecords, record: this.limits.recordChars };
  }

  async fetch(request) {
    const url = new URL(request.url);
    let data = {};
    try {
      data = await request.json();
    } catch {
      data = {};
    }
    const now = Number(data.now) || Date.now();
    try {
      return this.ctx.storage.transactionSync(() => {
        switch (url.pathname) {
          case '/push':
            return this.push(Array.isArray(data.records) ? data.records : [], now);
          case '/pull': {
            const since = Math.max(0, Math.trunc(Number(data.since) || 0));
            const limit = Math.min(sp.LIMITS.pullRecords, Math.max(1, Math.trunc(Number(data.limit) || sp.LIMITS.pullRecords)));
            return this.pull(since, limit, now);
          }
          case '/wipe':
            this.sql.exec('DELETE FROM records');
            this.sql.exec('DELETE FROM vmeta');
            return reply({ ok: true });
          default:
            return reply({ error: 'unbekannt' }, 404);
        }
      });
    } catch (error) {
      console.error('vault', url.pathname, error && error.message);
      return reply({ error: 'fehler', message: 'Serverfehler – bitte später noch einmal.' }, 500);
    }
  }
}
