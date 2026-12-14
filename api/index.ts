/**
 * Vercel serverless entry point. `vercel.json` rewrites every `/api/*` request here
 * and Express routes it. The connection pool is created once per warm instance and
 * reused across invocations; it stays small because each instance has its own.
 */
import app from '../server/src/app.js';
import config from '../server/src/config/index.js';
import { database } from '../server/src/database/index.js';
import { createPgDb } from '../server/src/database/pg.js';

if (!config.database.url) {
  throw new Error('DATABASE_URL is not set. Add it in Vercel → Project → Settings → Environment Variables.');
}

database.connect(createPgDb(config.database.url, { ssl: config.database.ssl, ca: config.database.ca, maxConnections: 3 }));

export default app;
