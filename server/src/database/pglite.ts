import { mkdirSync } from 'node:fs';
import type { PGlite, Transaction } from '@electric-sql/pglite';
import { keepDateAsText, PG_DATE_OID, type Db } from './db.js';

type Queryable = Pick<PGlite, 'query' | 'exec'> | Transaction;

function wrap(target: Queryable, transaction: Db['transaction']): Db {
  return {
    async query<T>(sql: string, params: readonly unknown[] = []) {
      const result = await target.query<T>(sql, params as unknown[]);
      return result.rows;
    },
    transaction,
    async exec(sql) {
      await target.exec(sql);
    },
    async close() {},
  };
}

/**
 * Embedded PostgreSQL (WebAssembly) for local development and tests: real
 * Postgres SQL, constraints and transactions with nothing to install.
 * Pass a directory to persist data, or omit it for a throwaway in-memory database.
 *
 * Loaded with a dynamic import so production bundles never include it.
 */
export async function createPgliteDb(dataDir?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dataDir) mkdirSync(dataDir, { recursive: true });
  const options = { parsers: { [PG_DATE_OID]: keepDateAsText } };
  const pglite = dataDir ? new PGlite(dataDir, options) : new PGlite(options);
  await pglite.waitReady;

  const db = wrap(pglite, async (work) =>
    pglite.transaction(async (tx) => {
      const txDb: Db = wrap(tx, (nested) => nested(txDb));
      return work(txDb);
    }),
  );
  return { ...db, close: () => pglite.close() };
}
