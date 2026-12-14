import type { OrderStatus } from '../../../../../shared/orders.js';
import { FULL_VOLUME_LOG10, PRIORITY_WEIGHTS, URGENCY_WINDOW_DAYS } from '../../../../../shared/priority.js';
import { database, type Db } from '../../../database/index.js';
import { ORDER_SEARCHABLE_COLUMNS, ORDER_SORT_COLUMNS } from './order.constant.js';
import type {
  ICreateOrderData,
  IOrderEventRecord,
  IOrderFilters,
  IOrderQueryOptions,
  IOrderRecord,
  IOrderSummaryRecord,
  IStatusChange,
} from './order.interface.js';

/**
 * Data access for orders. The only place order SQL lives; every value travels
 * as a bound parameter, never by string concatenation.
 */

interface OrderRow {
  id: number;
  order_no: string;
  product_name: string;
  quantity: number;
  status: OrderStatus;
  due_date: string;
  completed_on: string | null;
  version: number;
  created_by_name: string | null;
  created_at: Date;
  updated_at: Date;
}

// due_date / completed_on are DATE columns; the drivers return them as 'YYYY-MM-DD' (database/db.ts).
const ORDER_SELECT = `
  SELECT o.id, o.order_no, o.product_name, o.quantity, o.status, o.due_date, o.completed_on,
         o.version, u.name AS created_by_name, o.created_at, o.updated_at
    FROM orders o
    LEFT JOIN users u ON u.id = o.created_by`;

const toRecord = (row: OrderRow): IOrderRecord => ({
  id: row.id,
  orderNo: row.order_no,
  productName: row.product_name,
  quantity: row.quantity,
  status: row.status,
  dueDate: row.due_date,
  completedOn: row.completed_on,
  version: row.version,
  createdBy: row.created_by_name,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** Collects positional parameters while a statement is assembled. */
class SqlParams {
  readonly values: unknown[] = [];
  add(value: unknown): string {
    this.values.push(value);
    return `$${this.values.length}`;
  }
}

const escapeLike = (text: string) => text.replace(/[\\%_]/g, (char) => `\\${char}`);

/**
 * SQL mirror of `computePriority` (shared/priority.ts), used only for ordering.
 * Completed orders score -1 so they sink below all open work. A test keeps both in step.
 */
const prioritySql = (todayParam: string): string => {
  const days = `(o.due_date - ${todayParam}::date)`;
  const urgency = `CASE WHEN ${days} <= 0 THEN 1.0 ELSE GREATEST(0.0, 1.0 - ${days} / ${URGENCY_WINDOW_DAYS}.0) END`;
  const volume = `LEAST(1.0, log(GREATEST(1, o.quantity)::numeric) / ${FULL_VOLUME_LOG10}.0)`;
  return `CASE WHEN o.status = 'completed' THEN -1
    ELSE round(${PRIORITY_WEIGHTS.urgency} * (${urgency})) + round(${PRIORITY_WEIGHTS.volume} * (${volume})) END`;
};

const buildWhere = (filters: IOrderFilters, today: string, params: SqlParams): string => {
  const conditions: string[] = [];
  if (filters.status) conditions.push(`o.status = ${params.add(filters.status)}`);
  if (filters.searchTerm) {
    const pattern = params.add(`%${escapeLike(filters.searchTerm)}%`);
    conditions.push(`(${ORDER_SEARCHABLE_COLUMNS.map((column) => `${column} ILIKE ${pattern}`).join(' OR ')})`);
  }
  if (filters.overdue !== undefined) {
    const isOverdue = `(o.status <> 'completed' AND o.due_date < ${params.add(today)}::date)`;
    conditions.push(filters.overdue ? isOverdue : `NOT ${isOverdue}`);
  }
  return conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
};

const findMany = async (filters: IOrderFilters, options: IOrderQueryOptions): Promise<{ records: IOrderRecord[]; total: number }> => {
  const params = new SqlParams();
  const where = buildWhere(filters, options.today, params);

  const [counted] = await database.client.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM orders o ${where}`,
    params.values,
  );

  const direction = options.sortOrder === 'desc' ? 'DESC' : 'ASC';
  const sortExpression = options.sortBy === 'priority' ? prioritySql(params.add(options.today)) : ORDER_SORT_COLUMNS[options.sortBy];
  const rows = await database.client.query<OrderRow>(
    `${ORDER_SELECT} ${where}
     ORDER BY ${sortExpression} ${direction}, o.due_date ASC, o.id ${direction}
     LIMIT ${params.add(options.limit)} OFFSET ${params.add(options.skip)}`,
    params.values,
  );
  return { records: rows.map(toRecord), total: counted?.total ?? 0 };
};

const findById = async (id: number, db: Db = database.client): Promise<IOrderRecord | null> => {
  const [row] = await db.query<OrderRow>(`${ORDER_SELECT} WHERE o.id = $1`, [id]);
  return row ? toRecord(row) : null;
};

const insertEvent = (db: Db, orderId: number, from: OrderStatus | null, to: OrderStatus, actorId: number) =>
  db.query('INSERT INTO order_events (order_id, from_status, to_status, actor_id) VALUES ($1, $2, $3, $4)', [orderId, from, to, actorId]);

/** Inserts the order and its "created" audit event in one transaction. */
const create = (data: ICreateOrderData, actorId: number): Promise<IOrderRecord> =>
  database.client.transaction(async (tx) => {
    const [inserted] = await tx.query<{ id: number }>(
      `INSERT INTO orders (order_no, product_name, quantity, due_date, created_by)
       VALUES ('PO-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('order_no_seq')::text, 4, '0'), $1, $2, $3, $4)
       RETURNING id`,
      [data.productName, data.quantity, data.dueDate, actorId],
    );
    await insertEvent(tx, inserted!.id, null, 'pending', actorId);
    return (await findById(inserted!.id, tx))!;
  });

/**
 * Compare-and-set status change. The UPDATE matches only while the status and
 * version are still what the caller read, so a concurrent writer makes it affect
 * zero rows and this returns null instead of silently overwriting.
 */
const updateStatus = (change: IStatusChange): Promise<IOrderRecord | null> =>
  database.client.transaction(async (tx) => {
    const updated = await tx.query<{ id: number }>(
      `UPDATE orders
          SET status = $1::text,
              version = version + 1,
              completed_on = CASE WHEN $1::text = 'completed' THEN $2::date ELSE NULL END,
              updated_at = now()
        WHERE id = $3 AND version = $4 AND status = $5
      RETURNING id`,
      [change.to, change.today, change.id, change.expectedVersion, change.from],
    );
    if (updated.length === 0) return null;

    await insertEvent(tx, change.id, change.from, change.to, change.actorId);
    return findById(change.id, tx);
  });

const findEvents = async (orderId: number): Promise<IOrderEventRecord[]> => {
  const rows = await database.client.query<{ id: number; from_status: OrderStatus | null; to_status: OrderStatus; actor: string | null; at: Date }>(
    `SELECT e.id, e.from_status, e.to_status, u.name AS actor, e.at
       FROM order_events e
       LEFT JOIN users u ON u.id = e.actor_id
      WHERE e.order_id = $1
      ORDER BY e.at ASC, e.id ASC`,
    [orderId],
  );
  return rows.map((row) => ({ id: row.id, fromStatus: row.from_status, toStatus: row.to_status, actor: row.actor, at: row.at }));
};

/** All dashboard figures in a single pass over the table. */
const getSummary = async (today: string): Promise<IOrderSummaryRecord> => {
  const [row] = await database.client.query<IOrderSummaryRecord>(
    `SELECT
       count(*)::int                                                                      AS "total",
       count(*) FILTER (WHERE status = 'pending')::int                                     AS "pending",
       count(*) FILTER (WHERE status = 'in_progress')::int                                 AS "inProgress",
       count(*) FILTER (WHERE status = 'completed')::int                                   AS "completed",
       count(*) FILTER (WHERE status <> 'completed' AND due_date < $1::date)::int          AS "overdue",
       count(*) FILTER (WHERE status <> 'completed' AND due_date BETWEEN $1::date AND $1::date + 6)::int AS "dueThisWeek",
       COALESCE(sum(quantity) FILTER (WHERE status = 'in_progress'), 0)::int               AS "unitsInProgress",
       count(*) FILTER (WHERE status = 'completed' AND completed_on <= due_date)::int      AS "completedOnTime"
     FROM orders`,
    [today],
  );
  return row!;
};

export const OrderRepository = { findMany, findById, create, updateStatus, findEvents, getSummary };
