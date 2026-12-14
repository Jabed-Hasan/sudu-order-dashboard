/**
 * Production-order domain contract, shared by the API and the dashboard.
 *
 * Everything here is pure (no I/O, no clock reads), so the same rules run in
 * the browser for instant feedback and on the server as the authority.
 */
import { z } from 'zod';
import { isRealIsoDate } from './dates.js';

// ---------------------------------------------------------------------------
// Status life cycle
// ---------------------------------------------------------------------------

export const ORDER_STATUSES = ['pending', 'in_progress', 'on_hold', 'quality_check', 'completed', 'rejected', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Statuses that still represent work to do: they carry a priority, can be overdue and can be edited. */
export const OPEN_STATUSES = ['pending', 'in_progress', 'on_hold', 'quality_check'] as const satisfies readonly OrderStatus[];
export type OpenStatus = (typeof OPEN_STATUSES)[number];

/** Statuses an order can be deleted from. Work already in production is cancelled instead, so its history is kept. */
export const DELETABLE_STATUSES = ['pending', 'rejected', 'cancelled'] as const satisfies readonly OrderStatus[];

export const isOpenStatus = (status: OrderStatus): status is OpenStatus => (OPEN_STATUSES as readonly OrderStatus[]).includes(status);
export const isDeletableStatus = (status: OrderStatus) => (DELETABLE_STATUSES as readonly OrderStatus[]).includes(status);

export const STATUS_LABELS: Readonly<Record<OrderStatus, string>> = {
  pending: 'Pending',
  in_progress: 'In progress',
  on_hold: 'On hold',
  quality_check: 'Quality check',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

/**
 * What a status action does, which decides how the UI presents it:
 * `advance` moves work forward, `hold` parks it, `back` returns it to an earlier
 * stage, and `stop` ends it (reject or cancel) and needs a written reason.
 */
export type StatusActionKind = 'advance' | 'hold' | 'back' | 'stop';

export interface StatusAction {
  to: OrderStatus;
  /** The verb on the button. */
  label: string;
  kind: StatusActionKind;
}

/**
 * The allowed moves out of each status, in the order the UI offers them.
 * Nothing is completed without passing quality check; a closed order is reopened, never edited in place.
 */
export const STATUS_ACTIONS: Readonly<Record<OrderStatus, readonly StatusAction[]>> = {
  pending: [
    { to: 'in_progress', label: 'Start', kind: 'advance' },
    { to: 'on_hold', label: 'Hold', kind: 'hold' },
    { to: 'rejected', label: 'Reject', kind: 'stop' },
    { to: 'cancelled', label: 'Cancel order', kind: 'stop' },
  ],
  in_progress: [
    { to: 'quality_check', label: 'Send to QC', kind: 'advance' },
    { to: 'on_hold', label: 'Hold', kind: 'hold' },
    { to: 'cancelled', label: 'Cancel order', kind: 'stop' },
  ],
  on_hold: [
    { to: 'in_progress', label: 'Resume', kind: 'advance' },
    { to: 'pending', label: 'Back to queue', kind: 'back' },
    { to: 'cancelled', label: 'Cancel order', kind: 'stop' },
  ],
  quality_check: [
    { to: 'completed', label: 'Pass QC', kind: 'advance' },
    { to: 'in_progress', label: 'Rework', kind: 'back' },
    { to: 'rejected', label: 'Reject', kind: 'stop' },
  ],
  completed: [{ to: 'in_progress', label: 'Reopen', kind: 'back' }],
  rejected: [{ to: 'pending', label: 'Reopen', kind: 'back' }],
  cancelled: [{ to: 'pending', label: 'Restore', kind: 'back' }],
};

export function statusAction(from: OrderStatus, to: OrderStatus): StatusAction | undefined {
  return STATUS_ACTIONS[from].find((action) => action.to === to);
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return statusAction(from, to) !== undefined;
}

/** The verb shown on the button that performs a transition. */
export function transitionLabel(from: OrderStatus, to: OrderStatus): string {
  return statusAction(from, to)?.label ?? STATUS_LABELS[to];
}

/** Rejecting or cancelling ends the work, so the person doing it must say why. */
export function transitionNeedsReason(from: OrderStatus, to: OrderStatus): boolean {
  return statusAction(from, to)?.kind === 'stop';
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export const ORDER_LIMITS = {
  productNameMin: 2,
  productNameMax: 120,
  quantityMin: 1,
  quantityMax: 1_000_000,
  noteMax: 300,
} as const;

export const PAGE_LIMIT_DEFAULT = 10;
export const PAGE_LIMIT_MAX = 100;

/** Orders at or above this quantity count as large runs. */
export const LARGE_RUN_QUANTITY = 5_000;
/** How many days ahead the workload chart looks, today included. */
export const DUE_SOON_DAYS = 14;

const isoDate = z
  .string({ error: 'Enter a due date.' })
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the date format YYYY-MM-DD.')
  .refine(isRealIsoDate, 'Enter a real calendar date.');

const productName = z
  .string({ error: 'Enter a product name.' })
  .trim()
  .min(ORDER_LIMITS.productNameMin, `Enter a product name of at least ${ORDER_LIMITS.productNameMin} characters.`)
  .max(ORDER_LIMITS.productNameMax, `Keep the product name under ${ORDER_LIMITS.productNameMax + 1} characters.`);

const quantity = z
  .number({ error: 'Quantity must be a number.' })
  .int('Quantity must be a whole number greater than 0.')
  .min(ORDER_LIMITS.quantityMin, 'Quantity must be a whole number greater than 0.')
  .max(ORDER_LIMITS.quantityMax, 'Quantity cannot exceed 1,000,000.');

const version = z.number({ error: 'Version must be a number.' }).int().positive();

/**
 * Schema for a new order. `today` (YYYY-MM-DD in the plant's time zone) is
 * injected so "not in the past" is deterministic and testable.
 */
export function createOrderSchema(today: string) {
  return z
    .object({
      productName,
      quantity,
      dueDate: isoDate.refine((value) => value >= today, 'Due date cannot be in the past.'),
    })
    .strict();
}
export type CreateOrderInput = z.infer<ReturnType<typeof createOrderSchema>>;

/**
 * Body of `PATCH /orders/:id`: a status change, an edit of the order's details, or both.
 *
 * Editing details requires `version` (the version the person was looking at), so
 * an edit never overwrites a change someone else made in the meantime. Whether a
 * changed due date is in the past is checked by the service, because an unchanged
 * past due date on an overdue order must still be accepted.
 */
export const updateOrderSchema = z
  .object({
    version: version.optional(),
    status: z.enum(ORDER_STATUSES, { error: `Status must be one of: ${ORDER_STATUSES.join(', ')}.` }).optional(),
    note: z.string().trim().min(1, 'Write a short reason.').max(ORDER_LIMITS.noteMax, `Keep the reason under ${ORDER_LIMITS.noteMax + 1} characters.`).optional(),
    productName: productName.optional(),
    quantity: quantity.optional(),
    dueDate: isoDate.optional(),
  })
  .strict()
  .superRefine((body, ctx) => {
    const editsDetails = body.productName !== undefined || body.quantity !== undefined || body.dueDate !== undefined;
    if (!editsDetails && body.status === undefined) {
      ctx.addIssue({ code: 'custom', path: [], message: 'Send a new status or at least one field to change.' });
    }
    if (editsDetails && body.version === undefined) {
      ctx.addIssue({ code: 'custom', path: ['version'], message: 'Send the version you edited, so a newer change is not overwritten.' });
    }
    if (body.note !== undefined && body.status === undefined) {
      ctx.addIssue({ code: 'custom', path: ['note'], message: 'A reason can only accompany a status change.' });
    }
  });
export type UpdateOrderInput = z.infer<typeof updateOrderSchema>;

/** The detail fields an edit may change, each recorded in the audit trail with its old and new value. */
export const EDITABLE_FIELDS = ['productName', 'quantity', 'dueDate'] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];
export const FIELD_LABELS: Readonly<Record<EditableField, string>> = { productName: 'Product name', quantity: 'Quantity', dueDate: 'Due date' };

export const deleteOrderQuerySchema = z
  .object({ version: z.coerce.number().int().positive().optional() })
  .strict();

export const ORDER_SORT_FIELDS = ['priority', 'dueDate', 'createdAt', 'quantity', 'productName', 'orderNo', 'status'] as const;
export type OrderSortField = (typeof ORDER_SORT_FIELDS)[number];

const booleanFlag = z.enum(['true', 'false']).transform((value) => value === 'true');

export const listOrdersQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(PAGE_LIMIT_MAX).default(PAGE_LIMIT_DEFAULT),
    searchTerm: z.string().trim().max(ORDER_LIMITS.productNameMax).optional(),
    status: z.enum(ORDER_STATUSES).optional(),
    /** Only work still to do (pending, in progress, on hold, quality check). */
    open: booleanFlag.optional(),
    overdue: booleanFlag.optional(),
    /** Open orders whose priority score is at least this. */
    minPriority: z.coerce.number().int().min(0).max(100).optional(),
    minQuantity: z.coerce.number().int().min(1).max(ORDER_LIMITS.quantityMax).optional(),
    dueFrom: isoDate.optional(),
    dueTo: isoDate.optional(),
    sortBy: z.enum(ORDER_SORT_FIELDS).default('priority'),
    sortOrder: z.enum(['asc', 'desc']).optional(),
  })
  .strict()
  .refine((query) => !query.dueFrom || !query.dueTo || query.dueFrom <= query.dueTo, {
    path: ['dueTo'],
    message: 'dueTo must be on or after dueFrom.',
  });
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;

export const loginSchema = z
  .object({
    email: z.email('Enter a valid email address.').max(254),
    password: z.string({ error: 'Enter your password.' }).min(1, 'Enter your password.').max(200),
  })
  .strict();
export type LoginInput = z.infer<typeof loginSchema>;

/** Flattens a Zod error into `{ field: firstMessage }`, the shape the API returns in `errorDetails`. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.join('.') : '_';
    result[key] ??= issue.code === 'unrecognized_keys' ? `Unknown field(s): ${issue.keys.join(', ')}.` : issue.message;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Wire types (what the API returns)
// ---------------------------------------------------------------------------

export type PriorityBand = 'high' | 'medium' | 'low';

export interface Priority {
  score: number;
  band: PriorityBand;
  urgencyPoints: number;
  volumePoints: number;
  /** Plain-language explanation shown next to the score. */
  reasons: string[];
}

export interface Order {
  id: number;
  orderNo: string;
  productName: string;
  quantity: number;
  status: OrderStatus;
  dueDate: string;
  completedOn: string | null;
  version: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  overdue: boolean;
  priority: Priority | null;
}

export const ORDER_EVENT_KINDS = ['created', 'status_changed', 'updated', 'deleted'] as const;
export type OrderEventKind = (typeof ORDER_EVENT_KINDS)[number];

export type FieldChanges = Partial<Record<EditableField, { from: string | number; to: string | number }>>;

export interface OrderEvent {
  id: number;
  kind: OrderEventKind;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  /** For `updated` events: each edited field with its old and new value. */
  changes: FieldChanges | null;
  /** The reason given for a hold, reject or cancel. */
  note: string | null;
  actor: string | null;
  at: string;
}

export interface OrderDetail extends Order {
  events: OrderEvent[];
}

export type OpenStatusCounts = Record<OpenStatus, number>;

/**
 * Changes whenever any order is created, edited, moved or deleted. The
 * dashboard compares it with the last one it saw to know when to reload.
 */
export interface OrderChangeMarker {
  marker: string;
}

export interface OrderSummary {
  total: number;
  open: number;
  byStatus: Record<OrderStatus, number>;
  overdue: number;
  /** Open orders due today or in the next six days. */
  dueThisWeek: number;
  /** Open orders with a priority score of 70 or more. */
  highPriority: number;
  /** Orders of LARGE_RUN_QUANTITY units or more. */
  largeRuns: number;
  /** Units on orders currently in progress. */
  unitsInProgress: number;
  completedOnTime: number;
  /** Share of completed orders finished on or before their due date; null until something is completed. */
  onTimeRate: number | null;
  /** Open orders by due day for the next DUE_SOON_DAYS days, with everything already late in one bucket. */
  dueSoon: { overdue: OpenStatusCounts; days: Array<{ date: string; counts: OpenStatusCounts }> };
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export const USER_ROLES = ['viewer', 'planner', 'manager'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export interface PublicUser {
  id: number;
  email: string;
  name: string;
  role: UserRole;
}

/** Roles allowed to create and edit orders and change their status. Viewers are read-only. */
export const WRITE_ROLES: readonly UserRole[] = ['planner', 'manager'];
/** Deleting removes an order from every list, so only managers may do it. */
export const DELETE_ROLES: readonly UserRole[] = ['manager'];

/** Every successful response: `{ success, message, meta?, data }`. */
export interface ApiSuccess<T> {
  success: true;
  message: string;
  meta?: PageMeta;
  data: T;
}

/** Every error response. `errorDetails` maps an input field to what is wrong with it. */
export interface ApiFailure {
  success: false;
  message: string;
  errorCode: string;
  errorDetails?: Record<string, string>;
}

export interface LoginResponse {
  accessToken: string;
  expiresAt: string;
  user: PublicUser;
}
