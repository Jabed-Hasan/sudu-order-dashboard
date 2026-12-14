import type { OrderSortField, OrderStatus } from '../../../../../shared/orders.js';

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
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  actor: string | null;
  at: Date;
}

export interface IOrderFilters {
  searchTerm?: string;
  status?: OrderStatus;
  overdue?: boolean;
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

export interface IStatusChange {
  id: number;
  from: OrderStatus;
  to: OrderStatus;
  expectedVersion: number;
  actorId: number;
  today: string;
}

export interface IOrderSummaryRecord {
  total: number;
  pending: number;
  inProgress: number;
  completed: number;
  overdue: number;
  dueThisWeek: number;
  unitsInProgress: number;
  completedOnTime: number;
}
