import request from 'supertest';
import app from '../src/app.js';
import config from '../src/config/index.js';
import { database, type Db } from '../src/database/index.js';
import { migrate } from '../src/database/migrations.js';
import { createPgDb } from '../src/database/pg.js';
import { createPgliteDb } from '../src/database/pglite.js';
import { DEMO_PASSWORD, seed } from '../src/database/seed.js';
import { clock } from '../src/helpers/clock.js';

/** Every test runs "on" this date, so due-date rules are deterministic. */
export const TODAY = '2026-03-10';

export const USERS = {
  manager: { email: 'manager@plant.test', password: DEMO_PASSWORD },
  planner: { email: 'planner@plant.test', password: DEMO_PASSWORD },
  viewer: { email: 'viewer@plant.test', password: DEMO_PASSWORD },
} as const;

export { app, config };

/**
 * Connects the real application to a fresh database: in-memory PGlite by default,
 * or the server in TEST_DATABASE_URL (CI runs both). Users are seeded; orders are not.
 */
export async function setupTestDatabase(): Promise<Db> {
  const url = process.env.TEST_DATABASE_URL;
  const db = url ? createPgDb(url, { ssl: 'disable' }) : await createPgliteDb();
  if (url) {
    await db.exec('DROP TABLE IF EXISTS order_events, orders, users, schema_migrations CASCADE; DROP SEQUENCE IF EXISTS order_no_seq;');
  }
  await migrate(db);
  await seed(db, { today: TODAY, includeOrders: false, passwordCost: 4 });

  database.connect(db);
  clock.setFixedDate(TODAY);
  config.auth.loginRateLimit = 1000;
  return db;
}

export const teardownTestDatabase = () => database.disconnect();

/** Empties orders and their history between tests; users are kept. */
export const resetOrders = () =>
  database.client.exec('TRUNCATE order_events, orders RESTART IDENTITY CASCADE; ALTER SEQUENCE order_no_seq RESTART;');

const tokens = new Map<string, string>();

/** `Authorization` header for a signed-in demo user. Signs in through the API once per role. */
export async function authAs(role: keyof typeof USERS): Promise<{ Authorization: string }> {
  if (!tokens.has(role)) {
    const res = await request(app).post('/api/v1/auth/login').send(USERS[role]);
    if (res.status !== 200) throw new Error(`Login as ${role} failed: ${res.status} ${JSON.stringify(res.body)}`);
    tokens.set(role, res.body.data.accessToken);
  }
  return { Authorization: `Bearer ${tokens.get(role)}` };
}

/** Creates an order through the API and returns it. */
export async function createOrder(body: Record<string, unknown> = {}) {
  const res = await request(app)
    .post('/api/v1/orders')
    .set(await authAs('manager'))
    .send({ productName: 'Hydraulic valve HV-12', quantity: 2500, dueDate: '2026-03-24', ...body });
  if (res.status !== 201) throw new Error(`Create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
}
