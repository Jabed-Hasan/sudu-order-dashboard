import type { CreateOrderInput, ListOrdersQuery, Order, OrderChangeMarker, OrderDetail, OrderSummary, UpdateOrderInput } from '@shared/orders';
import { request } from './http';

export const ordersApi = {
  list: (query: Partial<ListOrdersQuery>, signal?: AbortSignal) => request<Order[]>('/orders', { query, signal }),
  summary: () => request<OrderSummary>('/orders/summary'),
  changes: () => request<OrderChangeMarker>('/orders/changes'),
  get: (id: number) => request<OrderDetail>(`/orders/${id}`),
  create: (input: CreateOrderInput) => request<Order>('/orders', { method: 'POST', body: input }),
  /**
   * Edits details and/or changes status. `version` is the one the user saw; the API
   * refuses the change if the order has moved on since.
   */
  update: (id: number, body: UpdateOrderInput) => request<Order>(`/orders/${id}`, { method: 'PATCH', body }),
  remove: (id: number, version: number) =>
    request<Pick<Order, 'id' | 'orderNo'>>(`/orders/${id}`, { method: 'DELETE', query: { version } }),
};
