import { StatusCodes } from 'http-status-codes';
import {
  canTransition,
  STATUS_LABELS,
  type ListOrdersQuery,
  type Order,
  type OrderDetail,
  type OrderSummary,
  type PageMeta,
  type UpdateStatusInput,
} from '../../../../../shared/orders.js';
import { computePriority } from '../../../../../shared/priority.js';
import { clock } from '../../../helpers/clock.js';
import { paginationHelper } from '../../../helpers/paginationHelper.js';
import ApiError from '../../errors/ApiError.js';
import type { IJwtUser } from '../Auth/auth.interface.js';
import { ORDER_DEFAULT_SORT_ORDER } from './order.constant.js';
import type { ICreateOrderData, IOrderRecord } from './order.interface.js';
import { OrderRepository } from './order.repository.js';

/**
 * Business rules for production orders. Knows nothing about HTTP or SQL: it
 * enforces the status life cycle and optimistic locking, and derives the
 * presentation fields (overdue, priority) from the stored record.
 */

/** Adds the fields computed at read time. Priority depends on today, so it is never stored. */
const toOrder = (record: IOrderRecord, today: string): Order => ({
  ...record,
  createdAt: record.createdAt.toISOString(),
  updatedAt: record.updatedAt.toISOString(),
  overdue: record.status !== 'completed' && record.dueDate < today,
  priority: computePriority(record, today),
});

const versionConflict = (orderNo: string) =>
  ApiError.conflict('VERSION_CONFLICT', `${orderNo} was changed by someone else. Reload to see the latest version.`);

const getAllOrders = async (query: ListOrdersQuery): Promise<{ meta: PageMeta; data: Order[] }> => {
  const today = clock.today();
  const { page, limit, skip } = paginationHelper.calculatePagination(query);
  const { searchTerm, status, overdue, sortBy } = query;
  const sortOrder = query.sortOrder ?? ORDER_DEFAULT_SORT_ORDER[sortBy];

  const { records, total } = await OrderRepository.findMany({ searchTerm, status, overdue }, { skip, limit, sortBy, sortOrder, today });
  return {
    meta: paginationHelper.buildMeta({ page, limit, total }),
    data: records.map((record) => toOrder(record, today)),
  };
};

const getOrderById = async (id: number): Promise<OrderDetail> => {
  const record = await OrderRepository.findById(id);
  if (!record) throw ApiError.notFound(`Order ${id} was not found.`);
  const events = await OrderRepository.findEvents(id);
  return {
    ...toOrder(record, clock.today()),
    events: events.map((event) => ({ ...event, at: event.at.toISOString() })),
  };
};

const createOrder = async (data: ICreateOrderData, actor: IJwtUser): Promise<Order> => {
  const record = await OrderRepository.create(data, actor.id);
  return toOrder(record, clock.today());
};

const updateOrderStatus = async (id: number, { status, version }: UpdateStatusInput, actor: IJwtUser): Promise<Order> => {
  const current = await OrderRepository.findById(id);
  if (!current) throw ApiError.notFound(`Order ${id} was not found.`);

  if (version !== undefined && version !== current.version) throw versionConflict(current.orderNo);
  if (!canTransition(current.status, status)) {
    throw new ApiError(
      StatusCodes.CONFLICT,
      `${current.orderNo} cannot move from ${STATUS_LABELS[current.status]} to ${STATUS_LABELS[status]}.`,
      'INVALID_TRANSITION',
    );
  }

  const today = clock.today();
  const updated = await OrderRepository.updateStatus({
    id,
    from: current.status,
    to: status,
    expectedVersion: current.version,
    actorId: actor.id,
    today,
  });
  // No row matched: another request changed the order between our read and our write.
  if (!updated) throw versionConflict(current.orderNo);
  return toOrder(updated, today);
};

const getOrderSummary = async (): Promise<OrderSummary> => {
  const { completedOnTime, ...counts } = await OrderRepository.getSummary(clock.today());
  return { ...counts, onTimeRate: counts.completed ? completedOnTime / counts.completed : null };
};

export const OrderService = { getAllOrders, getOrderById, createOrder, updateOrderStatus, getOrderSummary };
