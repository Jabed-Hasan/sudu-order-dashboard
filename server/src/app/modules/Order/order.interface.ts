import type { FieldChanges, OpenStatus, OrderEventKind, OrderSortField, OrderStatus } from '../../../../../shared/orders.js';

/** An order as stored, before presentation fields (priority, overdue) are derived. */
export interface IOrderRecord {
  id: number;
  orderNo: string;
  productName: string;
  quantity: number;
  status: OrderStatus;
  dueDate: string;
  completedOn: string | null;
  version: number;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IOrderEventRecord {
  id: number;
  kind: OrderEventKind;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  changes: FieldChanges | null;
  note: string | null;
  actor: string | null;
  at: Date;
}

export interface IOrderFilters {
  searchTerm?: string;
  status?: OrderStatus;
  open?: boolean;
  overdue?: boolean;
  minPriority?: number;
  minQuantity?: number;
  dueFrom?: string;
  dueTo?: string;
}

export interface IOrderQueryOptions {
  skip: number;
  limit: number;
  sortBy: OrderSortField;
  sortOrder: 'asc' | 'desc';
  /** The plant's current date, used by the overdue filter and the priority sort. */
  today: string;
}

export interface ICreateOrderData {
  productName: string;
  quantity: number;
  dueDate: string;
}

export type IOrderFields = Partial<ICreateOrderData>;

/**
 * One write to an order: new detail values, a new status, or both. The write is a
 * compare-and-set: it applies only while the order still has `expectedVersion`
 * and `expectedStatus`, the values the service checked its rules against.
 */
export interface IOrderUpdate {
  id: number;
  expectedVersion: number;
  expectedStatus: OrderStatus;
  actorId: number;
  today: string;
  fields?: IOrderFields;
  /** Old and new value of each field in `fields`, for the audit trail. */
  changes?: FieldChanges;
  status?: { to: OrderStatus; note?: string };
}

export interface IOrderDelete {
  id: number;
  expectedVersion: number;
  expectedStatus: OrderStatus;
  actorId: number;
}

export interface IOrderSummaryRecord {
  total: number;
  byStatus: Partial<Record<OrderStatus, number>>;
  overdue: number;
  dueThisWeek: number;
  highPriority: number;
  largeRuns: number;
  unitsInProgress: number;
  completedOnTime: number;
  /** Open orders due within the chart window; `day` is null for orders already late. */
  dueSoon: Array<{ day: string | null; status: OpenStatus; count: number }>;
}
