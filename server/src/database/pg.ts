import pg from 'pg';
import { keepDateAsText, PG_DATE_OID, type Db } from './db.js';

export type SslMode = 'verify' | 'no-verify' | 'disable';

export interface PgDbOptions {
  /** Connections per process. Keep it small on serverless, where every instance has its own pool. */
  maxConnections?: number;
  ssl?: SslMode;
  /**
   * PEM certificate of the CA that signed the server's certificate, for
   * providers with their own CA (Supabase, RDS). Certificates are still verified.
   */
  ca?: string;
}

/** Default pg type parsers, except DATE stays a 'YYYY-MM-DD' string (see PG_DATE_OID). */
const typeParsers: pg.CustomTypesConfig = {
  getTypeParser: ((oid: number, format?: 'text' | 'binary') =>
    oid === PG_DATE_OID ? keepDateAsText : pg.types.getTypeParser(oid, format)) as pg.CustomTypesConfig['getTypeParser'],
};

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

/**
 * `sslmode` in the URL is stripped and replaced by an explicit `ssl` option, so
 * behaviour does not depend on how a provider formats its connection string.
 *  - verify:    TLS with certificate checks (Neon; Supabase and RDS with DATABASE_CA)
 *  - no-verify: TLS without CA validation (e.g. RDS without the Amazon CA bundle installed)
 *  - disable:   plain TCP (local servers only)
 */
function connectionConfig(connectionString: string, sslMode?: SslMode, ca?: string): pg.PoolConfig {
  const url = new URL(connectionString);
  for (const key of ['sslmode', 'ssl', 'sslrootcert', 'sslcert', 'sslkey', 'uselibpqcompat']) url.searchParams.delete(key);

  const mode = sslMode ?? (LOCAL_HOSTS.has(url.hostname) ? 'disable' : 'verify');
  const ssl = mode === 'disable' ? false : { rejectUnauthorized: mode === 'verify', ...(ca ? { ca } : {}) };
  return { connectionString: url.toString(), ssl };
}

function wrapClient(client: pg.PoolClient): Db {
  const tx: Db = {
    async query<T>(sql: string, params: readonly unknown[] = []) {
      const result = await client.query(sql, params as unknown[]);
      return result.rows as T[];
    },
    // Nested units of work join the outer transaction.
    transaction: (work) => work(tx),
    async exec(sql) {
      await client.query(sql);
    },
    async close() {},
  };
  return tx;
}

export function createPgDb(connectionString: string, options: PgDbOptions = {}): Db {
  const pool = new pg.Pool({
    ...connectionConfig(connectionString, options.ssl, options.ca),
    types: typeParsers,
    max: options.maxConnections ?? 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
  });

  return {
    async query<T>(sql: string, params: readonly unknown[] = []) {
      const result = await pool.query(sql, params as unknown[]);
      return result.rows as T[];
    },
    async transaction<T>(work: (tx: Db) => Promise<T>) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await work(wrapClient(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
    async exec(sql) {
      await pool.query(sql);
    },
    close: () => pool.end(),
  };
}
