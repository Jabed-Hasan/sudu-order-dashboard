import { StatusCodes } from 'http-status-codes';
import { addDays } from '../../../../../shared/dates.js';
import {
  canTransition,
  DUE_SOON_DAYS,
  EDITABLE_FIELDS,
  isDeletableStatus,
  isOpenStatus,
  OPEN_STATUSES,
  ORDER_STATUSES,
  STATUS_LABELS,
  transitionNeedsReason,
  type FieldChanges,
  type ListOrdersQuery,
  type OrderChangeMarker,
  type OpenStatusCounts,
  type Order,
  type OrderDetail,
  type OrderStatus,
  type OrderSummary,
  type PageMeta,
  type UpdateOrderInput,
} from '../../../../../shared/orders.js';
import { computePriority } from '../../../../../shared/priority.js';
import { clock } from '../../../helpers/clock.js';
import { paginationHelper } from '../../../helpers/paginationHelper.js';
import ApiError from '../../errors/ApiError.js';
import type { IJwtUser } from '../Auth/auth.interface.js';
import { ORDER_DEFAULT_SORT_ORDER } from './order.constant.js';
import type { ICreateOrderData, IOrderFields, IOrderRecord } from './order.interface.js';
import { OrderRepository } from './order.repository.js';

/**
 * Business rules for production orders. Knows nothing about HTTP or SQL: it
 * enforces the status life cycle, what may be edited or deleted and when, and
 * optimistic locking, and derives the presentation fields (overdue, priority).
 */

/** Adds the fields computed at read time. Priority depends on today, so it is never stored. */
const toOrder = (record: IOrderRecord, today: string): Order => ({
  ...record,
  createdAt: record.createdAt.toISOString(),
  updatedAt: record.updatedAt.toISOString(),
  overdue: isOpenStatus(record.status) && record.dueDate < today,
  priority: computePriority(record, today),
});

const versionConflict = (orderNo: string) =>
  ApiError.conflict('VERSION_CONFLICT', `${orderNo} was changed by someone else. Reload to see the latest version.`);

/** Loads a live order or answers 404, and rejects a stale `version` before any rule runs. */
const loadForWrite = async (id: number, version: number | undefined): Promise<IOrderRecord> => {
  const current = await OrderRepository.findById(id);
  if (!current) throw ApiError.notFound(`Order ${id} was not found.`);
  if (version !== undefined && version !== current.version) throw versionConflict(current.orderNo);
  return current;
};

const getAllOrders = async (query: ListOrdersQuery): Promise<{ meta: PageMeta; data: Order[] }> => {
  const today = clock.today();
  const { page, limit, skip } = paginationHelper.calculatePagination(query);
  const { page: _page, limit: _limit, sortBy, sortOrder: requestedOrder, ...filters } = query;
  const sortOrder = requestedOrder ?? ORDER_DEFAULT_SORT_ORDER[sortBy];

  const { records, total } = await OrderRepository.findMany(filters, { skip, limit, sortBy, sortOrder, today });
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

/** Keeps only the fields whose value actually changes, with old and new values for the audit trail. */
const diffFields = (current: IOrderRecord, input: UpdateOrderInput): { fields: IOrderFields; changes: FieldChanges } => {
  const fields: IOrderFields = {};
  const changes: FieldChanges = {};
  for (const field of EDITABLE_FIELDS) {
    const next = input[field];
    if (next === undefined || next === current[field]) continue;
    Object.assign(fields, { [field]: next });
    changes[field] = { from: current[field], to: next };
  }
  return { fields, changes };
};

/**
 * Edits an order's details, changes its status, or both, as one atomic write.
 *
 * Rules: only open orders can be edited (a closed one is reopened first); a due
 * date may not be moved into the past; a status change must be an allowed move;
 * rejecting or cancelling needs a reason.
 */
const updateOrder = async (id: number, input: UpdateOrderInput, actor: IJwtUser): Promise<Order> => {
  const current = await loadForWrite(id, input.version);
  const today = clock.today();
  const { fields, changes } = diffFields(current, input);
  const editsDetails = Object.keys(changes).length > 0;

  if (editsDetails && !isOpenStatus(current.status)) {
    throw ApiError.conflict(
      'ORDER_LOCKED',
      `${current.orderNo} is ${STATUS_LABELS[current.status].toLowerCase()}, so its details are locked. Reopen it to make changes.`,
    );
  }
  if (fields.dueDate !== undefined && fields.dueDate < today) {
    throw ApiError.badRequest('Some fields need attention.', { dueDate: 'Due date cannot be in the past.' });
  }

  const nextStatus = input.status !== undefined && input.status !== current.status ? input.status : undefined;
  if (nextStatus) {
    if (!canTransition(current.status, nextStatus)) {
      throw new ApiError(
        StatusCodes.CONFLICT,
        `${current.orderNo} cannot move from ${STATUS_LABELS[current.status]} to ${STATUS_LABELS[nextStatus]}.`,
        'INVALID_TRANSITION',
      );
    }
    if (transitionNeedsReason(current.status, nextStatus) && !input.note) {
      throw ApiError.badRequest(`Say why ${current.orderNo} is being ${STATUS_LABELS[nextStatus].toLowerCase()}.`, {
        note: 'Write a short reason.',
      });
    }
  } else if (input.status !== undefined && !editsDetails) {
    // Asked to "move" to the status it already has, with nothing else to change.
    throw new ApiError(StatusCodes.CONFLICT, `${current.orderNo} is already ${STATUS_LABELS[current.status]}.`, 'INVALID_TRANSITION');
  }

  if (!editsDetails && !nextStatus) return toOrder(current, today); // nothing changes: no write, no new version

  const updated = await OrderRepository.update({
    id,
    expectedVersion: current.version,
    expectedStatus: current.status,
    actorId: actor.id,
    today,
    fields,
    changes,
    status: nextStatus ? { to: nextStatus, note: input.note } : undefined,
  });
  // No row matched: another request changed the order between our read and our write.
  if (!updated) throw versionConflict(current.orderNo);
  return toOrder(updated, today);
};

/**
 * Soft-deletes an order. Work already in production or finished is kept for the
 * record and must be cancelled instead, so only pending, rejected and cancelled
 * orders can be deleted.
 */
const deleteOrder = async (id: number, version: number | undefined, actor: IJwtUser): Promise<Pick<Order, 'id' | 'orderNo'>> => {
  const current = await loadForWrite(id, version);
  if (!isDeletableStatus(current.status)) {
    throw ApiError.conflict(
      'ORDER_LOCKED',
      `${current.orderNo} is ${STATUS_LABELS[current.status].toLowerCase()} and cannot be deleted. Cancel it instead to keep its history.`,
    );
  }
  const deleted = await OrderRepository.softDelete({ id, expectedVersion: current.version, expectedStatus: current.status, actorId: actor.id });
  if (!deleted) throw versionConflict(current.orderNo);
  return { id: current.id, orderNo: current.orderNo };
};

const emptyOpenCounts = (): OpenStatusCounts =>
  Object.fromEntries(OPEN_STATUSES.map((status) => [status, 0])) as OpenStatusCounts;

const getOrderSummary = async (): Promise<OrderSummary> => {
  const today = clock.today();
  const { byStatus: counted, dueSoon: dueRows, total, ...figures } = await OrderRepository.getSummary(today);

  const byStatus = Object.fromEntries(ORDER_STATUSES.map((status) => [status, counted[status] ?? 0])) as Record<OrderStatus, number>;
  const open = OPEN_STATUSES.reduce((sum, status) => sum + byStatus[status], 0);

  // One bucket per day, including empty days, so the chart has a fixed width.
  const overdue = emptyOpenCounts();
  const days = Array.from({ length: DUE_SOON_DAYS }, (_, offset) => ({ date: addDays(today, offset), counts: emptyOpenCounts() }));
  for (const row of dueRows) {
    const bucket = row.day === null ? overdue : days.find((day) => day.date === row.day)?.counts;
    if (bucket) bucket[row.status] += row.count;
  }

  return {
    total,
    open,
    byStatus,
    ...figures,
    onTimeRate: byStatus.completed ? figures.completedOnTime / byStatus.completed : null,
    dueSoon: { overdue, days },
  };
};

const getOrderChanges = async (): Promise<OrderChangeMarker> => ({ marker: await OrderRepository.getChangeMarker() });

export const OrderService = { getAllOrders, getOrderById, createOrder, updateOrder, deleteOrder, getOrderSummary, getOrderChanges };
