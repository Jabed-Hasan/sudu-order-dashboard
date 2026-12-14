import { DUE_SOON_DAYS, LARGE_RUN_QUANTITY, type FieldChanges, type OpenStatus, type OrderEventKind, type OrderStatus } from '../../../../../shared/orders.js';
import { FULL_VOLUME_LOG10, PRIORITY_BANDS, PRIORITY_WEIGHTS, URGENCY_WINDOW_DAYS } from '../../../../../shared/priority.js';
import { database, type Db } from '../../../database/index.js';
import { LIVE_SQL, OPEN_STATUS_SQL, ORDER_SEARCHABLE_COLUMNS, ORDER_SORT_COLUMNS } from './order.constant.js';
import type {
  ICreateOrderData,
  IOrderDelete,
  IOrderEventRecord,
  IOrderFilters,
  IOrderQueryOptions,
  IOrderRecord,
  IOrderSummaryRecord,
  IOrderUpdate,
} from './order.interface.js';

/**
 * Data access for orders. The only place order SQL lives; every value travels
 * as a bound parameter, never by string concatenation. Deleted orders are
 * invisible to every read here.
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
 * SQL mirror of `computePriority` (shared/priority.ts), used for sorting and the
 * priority filter. Closed orders score -1, so they sink below all open work and
 * never pass a minimum-priority filter. A test keeps both in step.
 */
const prioritySql = (todayParam: string): string => {
  const days = `(o.due_date - ${todayParam}::date)`;
  const urgency = `CASE WHEN ${days} <= 0 THEN 1.0 ELSE GREATEST(0.0, 1.0 - ${days} / ${URGENCY_WINDOW_DAYS}.0) END`;
  const volume = `LEAST(1.0, log(GREATEST(1, o.quantity)::numeric) / ${FULL_VOLUME_LOG10}.0)`;
  return `CASE WHEN NOT (${OPEN_STATUS_SQL}) THEN -1
    ELSE round(${PRIORITY_WEIGHTS.urgency} * (${urgency})) + round(${PRIORITY_WEIGHTS.volume} * (${volume})) END`;
};

const buildWhere = (filters: IOrderFilters, today: string, params: SqlParams): string => {
  const conditions: string[] = [LIVE_SQL];
  if (filters.status) conditions.push(`o.status = ${params.add(filters.status)}`);
  if (filters.open !== undefined) conditions.push(filters.open ? OPEN_STATUS_SQL : `NOT (${OPEN_STATUS_SQL})`);
  if (filters.searchTerm) {
    const pattern = params.add(`%${escapeLike(filters.searchTerm)}%`);
    conditions.push(`(${ORDER_SEARCHABLE_COLUMNS.map((column) => `${column} ILIKE ${pattern}`).join(' OR ')})`);
  }
  if (filters.overdue !== undefined) {
    const isOverdue = `(${OPEN_STATUS_SQL} AND o.due_date < ${params.add(today)}::date)`;
    conditions.push(filters.overdue ? isOverdue : `NOT ${isOverdue}`);
  }
  if (filters.minPriority !== undefined) {
    conditions.push(`${prioritySql(params.add(today))} >= ${params.add(filters.minPriority)}`);
  }
  if (filters.minQuantity !== undefined) conditions.push(`o.quantity >= ${params.add(filters.minQuantity)}`);
  if (filters.dueFrom) conditions.push(`o.due_date >= ${params.add(filters.dueFrom)}::date`);
  if (filters.dueTo) conditions.push(`o.due_date <= ${params.add(filters.dueTo)}::date`);
  return `WHERE ${conditions.join(' AND ')}`;
};

const findMany = async (filters: IOrderFilters, options: IOrderQueryOptions): Promise<{ records: IOrderRecord[]; total: number }> => {
  const params = new SqlParams();
  const where = buildWhere(filters, options.today, params);

  const [counted] = await database.client.query<{ total: number }>(`SELECT count(*)::int AS total FROM orders o ${where}`, params.values);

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
  const [row] = await db.query<OrderRow>(`${ORDER_SELECT} WHERE o.id = $1 AND ${LIVE_SQL}`, [id]);
  return row ? toRecord(row) : null;
};

interface IEventInsert {
  orderId: number;
  kind: OrderEventKind;
  from: OrderStatus | null;
  to: OrderStatus;
  actorId: number;
  changes?: FieldChanges;
  note?: string;
}

const insertEvent = (db: Db, event: IEventInsert) =>
  db.query(
    `INSERT INTO order_events (order_id, kind, from_status, to_status, actor_id, changes, note)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
    [event.orderId, event.kind, event.from, event.to, event.actorId, event.changes ? JSON.stringify(event.changes) : null, event.note ?? null],
  );

/** Inserts the order and its "created" audit event in one transaction. */
const create = (data: ICreateOrderData, actorId: number): Promise<IOrderRecord> =>
  database.client.transaction(async (tx) => {
    const [inserted] = await tx.query<{ id: number }>(
      `INSERT INTO orders (order_no, product_name, quantity, due_date, created_by)
       VALUES ('PO-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('order_no_seq')::text, 4, '0'), $1, $2, $3, $4)
       RETURNING id`,
      [data.productName, data.quantity, data.dueDate, actorId],
    );
    await insertEvent(tx, { orderId: inserted!.id, kind: 'created', from: null, to: 'pending', actorId });
    return (await findById(inserted!.id, tx))!;
  });

/** Column for each editable field. Keys come from the validated body, so no user text reaches the SQL. */
const FIELD_COLUMNS = { productName: 'product_name', quantity: 'quantity', dueDate: 'due_date' } as const;

/**
 * Compare-and-set update of details and/or status, with its audit events, in one
 * transaction. The UPDATE matches only while the version and status are still what
 * the service read, so a concurrent writer makes it affect zero rows and this
 * returns null instead of silently overwriting.
 */
const update = (change: IOrderUpdate): Promise<IOrderRecord | null> =>
  database.client.transaction(async (tx) => {
    const params = new SqlParams();
    const assignments = ['version = version + 1', 'updated_at = now()'];

    for (const field of Object.keys(FIELD_COLUMNS) as Array<keyof typeof FIELD_COLUMNS>) {
      const value = change.fields?.[field];
      if (value !== undefined) assignments.push(`${FIELD_COLUMNS[field]} = ${params.add(value)}`);
    }
    if (change.status) {
      const completedOn = change.status.to === 'completed' ? `${params.add(change.today)}::date` : 'NULL';
      assignments.push(`status = ${params.add(change.status.to)}`, `completed_on = ${completedOn}`);
    }

    const updated = await tx.query<{ id: number }>(
      `UPDATE orders o SET ${assignments.join(', ')}
        WHERE o.id = ${params.add(change.id)} AND o.version = ${params.add(change.expectedVersion)}
          AND o.status = ${params.add(change.expectedStatus)} AND ${LIVE_SQL}
      RETURNING o.id`,
      params.values,
    );
    if (updated.length === 0) return null;

    if (change.changes && Object.keys(change.changes).length > 0) {
      await insertEvent(tx, {
        orderId: change.id,
        kind: 'updated',
        from: change.expectedStatus,
        to: change.expectedStatus,
        actorId: change.actorId,
        changes: change.changes,
      });
    }
    if (change.status) {
      await insertEvent(tx, {
        orderId: change.id,
        kind: 'status_changed',
        from: change.expectedStatus,
        to: change.status.to,
        actorId: change.actorId,
        note: change.status.note,
      });
    }
    return findById(change.id, tx);
  });

/** Soft delete: the order leaves every list, its history stays. Compare-and-set like `update`. */
const softDelete = (target: IOrderDelete): Promise<boolean> =>
  database.client.transaction(async (tx) => {
    const deleted = await tx.query<{ id: number }>(
      `UPDATE orders o SET deleted_at = now(), deleted_by = $1, version = version + 1, updated_at = now()
        WHERE o.id = $2 AND o.version = $3 AND o.status = $4 AND ${LIVE_SQL}
      RETURNING o.id`,
      [target.actorId, target.id, target.expectedVersion, target.expectedStatus],
    );
    if (deleted.length === 0) return false;
    await insertEvent(tx, { orderId: target.id, kind: 'deleted', from: target.expectedStatus, to: target.expectedStatus, actorId: target.actorId });
    return true;
  });

interface EventRow {
  id: number;
  kind: OrderEventKind;
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  changes: FieldChanges | null;
  note: string | null;
  actor: string | null;
  at: Date;
}

const findEvents = async (orderId: number): Promise<IOrderEventRecord[]> => {
  const rows = await database.client.query<EventRow>(
    `SELECT e.id, e.kind, e.from_status, e.to_status, e.changes, e.note, u.name AS actor, e.at
       FROM order_events e
       LEFT JOIN users u ON u.id = e.actor_id
      WHERE e.order_id = $1
      ORDER BY e.at ASC, e.id ASC`,
    [orderId],
  );
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    changes: row.changes,
    note: row.note,
    actor: row.actor,
    at: row.at,
  }));
};

/** Every dashboard figure, in three passes over the live orders. */
const getSummary = async (today: string): Promise<IOrderSummaryRecord> => {
  const db = database.client;
  const [statusRows, [figures], dueSoon] = await Promise.all([
    db.query<{ status: OrderStatus; count: number }>(`SELECT o.status, count(*)::int AS count FROM orders o WHERE ${LIVE_SQL} GROUP BY o.status`),
    db.query<Omit<IOrderSummaryRecord, 'total' | 'byStatus' | 'dueSoon'>>(
      `SELECT
         count(*) FILTER (WHERE ${OPEN_STATUS_SQL} AND o.due_date < $1::date)::int                         AS "overdue",
         count(*) FILTER (WHERE ${OPEN_STATUS_SQL} AND o.due_date BETWEEN $1::date AND $1::date + 6)::int  AS "dueThisWeek",
         count(*) FILTER (WHERE ${prioritySql('$1')} >= $2)::int                                            AS "highPriority",
         count(*) FILTER (WHERE o.quantity >= $3)::int                                                      AS "largeRuns",
         COALESCE(sum(o.quantity) FILTER (WHERE o.status = 'in_progress'), 0)::int                          AS "unitsInProgress",
         count(*) FILTER (WHERE o.status = 'completed' AND o.completed_on <= o.due_date)::int               AS "completedOnTime"
       FROM orders o WHERE ${LIVE_SQL}`,
      [today, PRIORITY_BANDS.high, LARGE_RUN_QUANTITY],
    ),
    db.query<{ day: string | null; status: OpenStatus; count: number }>(
      `SELECT CASE WHEN o.due_date < $1::date THEN NULL ELSE o.due_date END AS day, o.status, count(*)::int AS count
         FROM orders o
        WHERE ${LIVE_SQL} AND ${OPEN_STATUS_SQL} AND o.due_date < $1::date + $2::int
        GROUP BY 1, 2`,
      [today, DUE_SOON_DAYS],
    ),
  ]);

  const byStatus = Object.fromEntries(statusRows.map((row) => [row.status, row.count]));
  const total = statusRows.reduce((sum, row) => sum + row.count, 0);
  return { total, byStatus, ...figures!, dueSoon };
};

/**
 * Every write adds an order_events row in the same transaction, so the row
 * count and the newest id together change on every create, edit, move or delete.
 * The count also catches a write whose id is lower than one already seen.
 */
const getChangeMarker = async (): Promise<string> => {
  const [row] = await database.client.query<{ count: number; last: number | null }>(
    'SELECT count(*)::int AS count, max(id) AS last FROM order_events',
  );
  return `${row?.count ?? 0}.${row?.last ?? 0}`;
};

export const OrderRepository = { findMany, findById, create, update, softDelete, findEvents, getSummary, getChangeMarker };
