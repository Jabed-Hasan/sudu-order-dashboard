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

type Step = { to: OrderStatus; note?: string };

/** The path each final status took through the life cycle, so seeded history is always a legal sequence. */
const PATHS: Record<OrderStatus, Step[]> = {
  pending: [],
  in_progress: [{ to: 'in_progress' }],
  on_hold: [{ to: 'in_progress' }, { to: 'on_hold', note: 'Waiting for raw material from the supplier.' }],
  quality_check: [{ to: 'in_progress' }, { to: 'quality_check' }],
  completed: [{ to: 'in_progress' }, { to: 'quality_check' }, { to: 'completed' }],
  rejected: [{ to: 'in_progress' }, { to: 'quality_check' }, { to: 'rejected', note: 'Failed the dimensional check on the sample batch.' }],
  cancelled: [{ to: 'cancelled', note: 'Customer withdrew the order.' }],
};

/** Final status by a random roll: mostly open work, with a few of each closed outcome. */
const STATUS_ODDS: Array<[number, OrderStatus]> = [
  [0.3, 'pending'],
  [0.55, 'in_progress'],
  [0.63, 'on_hold'],
  [0.74, 'quality_check'],
  [0.88, 'completed'],
  [0.94, 'rejected'],
  [1, 'cancelled'],
];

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
      // Most orders well past their due date were finished; the rest stay overdue.
      const status: OrderStatus = dueOffset < -3 && roll < 0.6 ? 'completed' : STATUS_ODDS.find(([odds]) => roll < odds)![1];
      const steps = PATHS[status];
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
          steps.length + 1,
          creator,
          createdDaysAgo,
        ],
      );

      // Audit history consistent with the final status: created, then each move on its path.
      const history: Array<{ from: OrderStatus | null; to: OrderStatus; note?: string }> = [{ from: null, to: 'pending' }];
      for (const step of steps) history.push({ from: history.at(-1)!.to, ...step });
      for (const [index, event] of history.entries()) {
        await tx.query(
          `INSERT INTO order_events (order_id, kind, from_status, to_status, note, actor_id, at)
           VALUES ($1, $2, $3, $4, $5, $6, now() - make_interval(days => $7))`,
          [order!.id, index === 0 ? 'created' : 'status_changed', event.from, event.to, event.note ?? null, pick(writers), Math.max(0, createdDaysAgo - index * 2)],
        );
      }
    }
  });
  return { users: userIds.length, orders: orderCount };
}
