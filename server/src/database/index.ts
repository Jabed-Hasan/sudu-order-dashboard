import type { Db } from './db.js';

let current: Db | undefined;

/**
 * Process-wide database handle. Entry points (`server.ts`, `api/index.ts`, tests)
 * call `connect` once at start-up with the driver they want; repositories read `client`.
 */
export const database = {
  connect(db: Db): void {
    current = db;
  },
  get client(): Db {
    if (!current) throw new Error('Database is not connected. Call database.connect() at start-up.');
    return current;
  },
  async disconnect(): Promise<void> {
    await current?.close();
    current = undefined;
  },
};

export type { Db } from './db.js';
