import type { AppConfig } from '../config/index.js';
import type { Db } from './db.js';
import { createPgDb } from './pg.js';

export const LOCAL_DATA_DIR = '.data/pglite';

/**
 * Local entry points use the hosted database when DATABASE_URL is set,
 * otherwise an embedded PostgreSQL stored in `.data/` — zero setup for reviewers.
 */
export async function connectLocal(config: AppConfig): Promise<{ db: Db; description: string }> {
  if (config.database.url) {
    const host = new URL(config.database.url).hostname;
    return { db: createPgDb(config.database.url, { ssl: config.database.ssl, ca: config.database.ca }), description: `PostgreSQL at ${host}` };
  }
  const { createPgliteDb } = await import('./pglite.js');
  return { db: await createPgliteDb(LOCAL_DATA_DIR), description: `embedded PostgreSQL (PGlite) in ${LOCAL_DATA_DIR}/` };
}
