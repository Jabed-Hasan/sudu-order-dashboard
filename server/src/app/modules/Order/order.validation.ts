import { createOrderSchema, listOrdersQuerySchema, updateStatusSchema } from '../../../../../shared/orders.js';

/**
 * Order rules come from the shared contract (`/shared/orders.ts`), the single
 * source of truth also used by the dashboard's form, so client and server never disagree.
 */
export const OrderValidation = {
  /** A factory, because "due date not in the past" depends on today's date at the plant. */
  create: createOrderSchema,
  updateStatus: updateStatusSchema,
  listQuery: listOrdersQuerySchema,
};
