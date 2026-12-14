import type { OrderSortField } from '../../../../../shared/orders.js';

/** Whitelisted SQL for each `sortBy` value: user input selects a key, never raw SQL. Priority is built separately. */
export const ORDER_SORT_COLUMNS: Record<Exclude<OrderSortField, 'priority'>, string> = {
  dueDate: 'o.due_date',
  createdAt: 'o.created_at',
  quantity: 'o.quantity',
  productName: 'lower(o.product_name)',
  orderNo: 'o.order_no',
  status: `CASE o.status WHEN 'pending' THEN 1 WHEN 'in_progress' THEN 2 ELSE 3 END`,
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
