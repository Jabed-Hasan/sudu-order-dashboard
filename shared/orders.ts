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

export const ORDER_STATUSES = ['pending', 'in_progress', 'completed'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const STATUS_LABELS: Readonly<Record<OrderStatus, string>> = {
  pending: 'Pending',
  in_progress: 'In progress',
  completed: 'Completed',
};

/** Allowed moves. Work must start before it can complete; a reopened order goes back to In progress. */
export const TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  pending: ['in_progress'],
  in_progress: ['pending', 'completed'],
  completed: ['in_progress'],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** The verb shown on the button that performs a transition. */
export function transitionLabel(from: OrderStatus, to: OrderStatus): string {
  if (to === 'in_progress') return from === 'completed' ? 'Reopen' : 'Start';
  if (to === 'pending') return 'Pause';
  return 'Complete';
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export const ORDER_LIMITS = {
  productNameMin: 2,
  productNameMax: 120,
  quantityMin: 1,
  quantityMax: 1_000_000,
} as const;

export const PAGE_LIMIT_DEFAULT = 20;
export const PAGE_LIMIT_MAX = 100;

const isoDate = z
  .string({ error: 'Enter a due date.' })
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the date format YYYY-MM-DD.')
  .refine(isRealIsoDate, 'Enter a real calendar date.');

/**
 * Schema for a new order. `today` (YYYY-MM-DD in the plant's time zone) is
 * injected so "not in the past" is deterministic and testable.
 */
export function createOrderSchema(today: string) {
  return z
    .object({
      productName: z
        .string({ error: 'Enter a product name.' })
        .trim()
        .min(ORDER_LIMITS.productNameMin, `Enter a product name of at least ${ORDER_LIMITS.productNameMin} characters.`)
        .max(ORDER_LIMITS.productNameMax, `Keep the product name under ${ORDER_LIMITS.productNameMax + 1} characters.`),
      quantity: z
        .number({ error: 'Quantity must be a number.' })
        .int('Quantity must be a whole number greater than 0.')
        .min(ORDER_LIMITS.quantityMin, 'Quantity must be a whole number greater than 0.')
        .max(ORDER_LIMITS.quantityMax, 'Quantity cannot exceed 1,000,000.'),
      dueDate: isoDate.refine((value) => value >= today, 'Due date cannot be in the past.'),
    })
    .strict();
}
export type CreateOrderInput = z.infer<ReturnType<typeof createOrderSchema>>;

export const updateStatusSchema = z
  .object({
    status: z.enum(ORDER_STATUSES, { error: 'Status must be pending, in_progress or completed.' }),
    /** The version the client last saw. When present, a stale version is rejected (optimistic locking). */
    version: z.number().int().positive().optional(),
  })
  .strict();
export type UpdateStatusInput = z.infer<typeof updateStatusSchema>;

export const ORDER_SORT_FIELDS = ['priority', 'dueDate', 'createdAt', 'quantity', 'productName', 'orderNo', 'status'] as const;
export type OrderSortField = (typeof ORDER_SORT_FIELDS)[number];

export const listOrdersQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(PAGE_LIMIT_MAX).default(PAGE_LIMIT_DEFAULT),
    searchTerm: z.string().trim().max(ORDER_LIMITS.productNameMax).optional(),
    status: z.enum(ORDER_STATUSES).optional(),
    overdue: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
    sortBy: z.enum(ORDER_SORT_FIELDS).default('priority'),
    sortOrder: z.enum(['asc', 'desc']).optional(),
  })
  .strict();
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;

export const loginSchema = z
  .object({
    email: z.email('Enter a valid email address.').max(254),
    password: z.string({ error: 'Enter your password.' }).min(1, 'Enter your password.').max(200),
  })
  .strict();
export type LoginInput = z.infer<typeof loginSchema>;

/** Flattens a Zod error into `{ field: firstMessage }`, the shape the API returns in `error.details`. */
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

export interface OrderEvent {
  id: number;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  actor: string | null;
  at: string;
}

export interface OrderDetail extends Order {
  events: OrderEvent[];
}

export interface OrderSummary {
  total: number;
  pending: number;
  inProgress: number;
  completed: number;
  overdue: number;
  dueThisWeek: number;
  unitsInProgress: number;
  /** Share of completed orders finished on or before their due date; null until something is completed. */
  onTimeRate: number | null;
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

/** Roles allowed to create orders and change their status. Viewers are read-only. */
export const WRITE_ROLES: readonly UserRole[] = ['planner', 'manager'];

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
