import { OPEN_STATUSES, ORDER_STATUSES, type OrderSortField } from '../../../../../shared/orders.js';

/** `'pending', 'in_progress', …` for use inside SQL. Built from constants, never from user input. */
const sqlList = (values: readonly string[]) => values.map((value) => `'${value}'`).join(', ');

/** SQL condition: the order is still work to do. */
export const OPEN_STATUS_SQL = `o.status IN (${sqlList(OPEN_STATUSES)})`;

/** SQL condition: the order has not been deleted. Every read applies it. */
export const LIVE_SQL = 'o.deleted_at IS NULL';

/** Whitelisted SQL for each `sortBy` value: user input selects a key, never raw SQL. Priority is built separately. */
export const ORDER_SORT_COLUMNS: Record<Exclude<OrderSortField, 'priority'>, string> = {
  dueDate: 'o.due_date',
  createdAt: 'o.created_at',
  quantity: 'o.quantity',
  productName: 'lower(o.product_name)',
  orderNo: 'o.order_no',
  // Life-cycle order: pending first, cancelled last.
  status: `CASE o.status ${ORDER_STATUSES.map((status, index) => `WHEN '${status}' THEN ${index}`).join(' ')} END`,
};

/** Columns matched by `searchTerm`. */
export const ORDER_SEARCHABLE_COLUMNS = ['o.product_name', 'o.order_no'] as const;

/** Default direction when the client sends `sortBy` without `sortOrder`. */
export const ORDER_DEFAULT_SORT_ORDER: Record<OrderSortField, 'asc' | 'desc'> = {
  priority: 'desc',
  createdAt: 'desc',
  dueDate: 'asc',
  quantity: 'desc',
  productName: 'asc',
  orderNo: 'asc',
  status: 'asc',
};
