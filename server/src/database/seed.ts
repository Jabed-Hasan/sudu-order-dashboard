import { addDays } from '../../../shared/dates.js';
import type { OrderStatus, UserRole } from '../../../shared/orders.js';
import { PasswordHelper } from '../helpers/passwordHelper.js';
import type { Db } from './db.js';

/** Demo accounts. Every role is represented so authorization can be tried from the UI. */
export const DEMO_PASSWORD = 'demo1234';
export const DEMO_USERS: ReadonlyArray<{ email: string; name: string; role: UserRole }> = [
  { email: 'manager@plant.test', name: 'Rina Okafor', role: 'manager' },
  { email: 'planner@plant.test', name: 'Dev Patel', role: 'planner' },
  { email: 'viewer@plant.test', name: 'Ahmad Faiz', role: 'viewer' },
];

const PRODUCTS = [
  'Hydraulic valve HV-12', 'Steel bracket SB-40', 'Gearbox housing GH-3', 'Pump impeller PI-7',
  'Motor mount MM-8', 'Sensor harness SH-4', 'Brake disc BD-310', 'Aluminium bracket A-220',
  'Injection-moulded cap 28 mm', 'Drive shaft DS-55', 'Packaging carton 40×30', 'Bearing sleeve BS-19',
];
const QUANTITIES = [40, 120, 250, 480, 800, 1200, 2500, 3600, 5000, 7500, 12000];

const earliest = (a: string, b: string) => (a < b ? a : b);

/** Small deterministic PRNG (mulberry32) so every seed produces the same demo data. */
function prng(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SeedOptions {
  today: string;
  orderCount?: number;
  /** bcrypt cost; tests lower it to stay fast. */
  passwordCost?: number;
  includeOrders?: boolean;
}

/** Seeds demo users and orders. Safe to call repeatedly: it does nothing once users exist. */
export async function seed(db: Db, { today, orderCount = 36, passwordCost = 12, includeOrders = true }: SeedOptions) {
  const [{ count }] = (await db.query<{ count: number }>('SELECT count(*)::int AS count FROM users')) as [{ count: number }];
  if (count > 0) return { users: 0, orders: 0 };

  const passwordHash = await PasswordHelper.hash(DEMO_PASSWORD, passwordCost);
  const userIds: number[] = [];
  for (const user of DEMO_USERS) {
    const [row] = await db.query<{ id: number }>(
      'INSERT INTO users (email, name, role, password_hash) VALUES ($1, $2, $3, $4) RETURNING id',
      [user.email, user.name, user.role, passwordHash],
    );
    userIds.push(row!.id);
  }
  if (!includeOrders) return { users: userIds.length, orders: 0 };

  const writers = userIds.slice(0, 2); // manager and planner
  const random = prng(2026);
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!;

  await db.transaction(async (tx) => {
    for (let i = 0; i < orderCount; i++) {
      const dueOffset = Math.floor(random() * 40) - 10; // from 10 days ago to 29 days ahead
      const dueDate = addDays(today, dueOffset);
      const createdDaysAgo = 3 + Math.floor(random() * 20);
      const roll = random();
      const status: OrderStatus = dueOffset < -3 && roll < 0.7 ? 'completed' : roll < 0.45 ? 'pending' : roll < 0.8 ? 'in_progress' : 'completed';
      const creator = pick(writers);

      const [order] = await tx.query<{ id: number }>(
        `INSERT INTO orders (order_no, product_name, quantity, status, due_date, completed_on, version, created_by, created_at, updated_at)
         VALUES ('PO-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('order_no_seq')::text, 4, '0'),
                 $1, $2, $3, $4, $5, $6, $7, now() - make_interval(days => $8), now() - make_interval(days => $8))
         RETURNING id`,
        [
          pick(PRODUCTS),
          pick(QUANTITIES),
          status,
          dueDate,
          status === 'completed' ? earliest(addDays(dueDate, random() < 0.8 ? -1 : 2), today) : null,
          status === 'pending' ? 1 : status === 'in_progress' ? 2 : 3,
          creator,
          createdDaysAgo,
        ],
      );

      // Audit history consistent with the final status.
      const steps: Array<[OrderStatus | null, OrderStatus]> = [[null, 'pending']];
      if (status !== 'pending') steps.push(['pending', 'in_progress']);
      if (status === 'completed') steps.push(['in_progress', 'completed']);
      for (const [index, [from, to]] of steps.entries()) {
        await tx.query(
          `INSERT INTO order_events (order_id, from_status, to_status, actor_id, at)
           VALUES ($1, $2, $3, $4, now() - make_interval(days => $5))`,
          [order!.id, from, to, pick(writers), Math.max(0, createdDaysAgo - index * 2)],
        );
      }
    }
  });
  return { users: userIds.length, orders: orderCount };
}
