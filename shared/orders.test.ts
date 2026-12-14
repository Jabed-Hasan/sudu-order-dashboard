import { describe, expect, it } from '@jest/globals';
import { addDays, daysBetween, isRealIsoDate, todayIn } from './dates.js';
import {
  canTransition,
  createOrderSchema,
  fieldErrors,
  isDeletableStatus,
  isOpenStatus,
  listOrdersQuerySchema,
  ORDER_STATUSES,
  STATUS_ACTIONS,
  transitionLabel,
  transitionNeedsReason,
  updateOrderSchema,
} from './orders.js';

const TODAY = '2026-03-10';
const schema = createOrderSchema(TODAY);
const valid = { productName: 'Hydraulic valve HV-12', quantity: 2500, dueDate: '2026-03-24' };

const errorsFor = (input: unknown) => {
  const result = schema.safeParse(input);
  return result.success ? {} : fieldErrors(result.error);
};

describe('createOrderSchema', () => {
  it('accepts a valid order and trims the product name', () => {
    expect(schema.parse({ ...valid, productName: '  Hydraulic valve HV-12  ' })).toEqual(valid);
  });

  it.each([0, -5, 2.5, Number.NaN])('rejects quantity %s', (quantity) => {
    expect(errorsFor({ ...valid, quantity }).quantity).toBeDefined();
  });

  it('rejects a quantity above 1,000,000 and a quantity sent as text', () => {
    expect(errorsFor({ ...valid, quantity: 1_000_001 }).quantity).toBe('Quantity cannot exceed 1,000,000.');
    expect(errorsFor({ ...valid, quantity: '25' }).quantity).toBe('Quantity must be a number.');
  });

  it('rejects past, impossible and badly formatted due dates but accepts today', () => {
    expect(errorsFor({ ...valid, dueDate: '2026-03-09' }).dueDate).toBe('Due date cannot be in the past.');
    expect(errorsFor({ ...valid, dueDate: '2026-02-30' }).dueDate).toBe('Enter a real calendar date.');
    expect(errorsFor({ ...valid, dueDate: '24/03/2026' }).dueDate).toBe('Use the date format YYYY-MM-DD.');
    expect(errorsFor({ ...valid, dueDate: TODAY })).toEqual({});
  });

  it('rejects names that are too short or too long', () => {
    expect(errorsFor({ ...valid, productName: 'A' }).productName).toMatch(/at least 2/);
    expect(errorsFor({ ...valid, productName: 'x'.repeat(121) }).productName).toBeDefined();
  });

  it('rejects unknown fields so clients cannot set server-owned columns', () => {
    expect(errorsFor({ ...valid, status: 'completed' })._).toMatch(/Unknown field/);
  });
});

describe('status life cycle', () => {
  it('moves work forward through production and quality check', () => {
    expect(canTransition('pending', 'in_progress')).toBe(true);
    expect(canTransition('in_progress', 'quality_check')).toBe(true);
    expect(canTransition('quality_check', 'completed')).toBe(true);
    expect(transitionLabel('quality_check', 'completed')).toBe('Pass QC');
  });

  it('lets work be held, resumed, reworked and reopened', () => {
    expect(canTransition('in_progress', 'on_hold')).toBe(true);
    expect(canTransition('on_hold', 'in_progress')).toBe(true);
    expect(canTransition('quality_check', 'in_progress')).toBe(true);
    expect(transitionLabel('completed', 'in_progress')).toBe('Reopen');
    expect(transitionLabel('cancelled', 'pending')).toBe('Restore');
  });

  it('refuses skipping quality check, editing history in place and no-op moves', () => {
    expect(canTransition('in_progress', 'completed')).toBe(false);
    expect(canTransition('pending', 'completed')).toBe(false);
    expect(canTransition('completed', 'cancelled')).toBe(false);
    expect(canTransition('pending', 'pending')).toBe(false);
  });

  it('asks for a reason only when work is rejected or cancelled', () => {
    expect(transitionNeedsReason('quality_check', 'rejected')).toBe(true);
    expect(transitionNeedsReason('pending', 'cancelled')).toBe(true);
    expect(transitionNeedsReason('in_progress', 'on_hold')).toBe(false);
  });

  it('gives every status a way out, so no order is ever stuck', () => {
    for (const status of ORDER_STATUSES) expect(STATUS_ACTIONS[status].length).toBeGreaterThan(0);
  });

  it('classifies open and deletable statuses', () => {
    expect(ORDER_STATUSES.filter(isOpenStatus)).toEqual(['pending', 'in_progress', 'on_hold', 'quality_check']);
    expect(ORDER_STATUSES.filter(isDeletableStatus)).toEqual(['pending', 'rejected', 'cancelled']);
  });
});

describe('updateOrderSchema', () => {
  const errors = (input: unknown) => {
    const result = updateOrderSchema.safeParse(input);
    return result.success ? {} : fieldErrors(result.error);
  };

  it('accepts a status change with or without a version, and an edit with one', () => {
    expect(errors({ status: 'in_progress' })).toEqual({});
    expect(errors({ status: 'cancelled', version: 3, note: 'Customer withdrew.' })).toEqual({});
    expect(errors({ quantity: 300, dueDate: '2026-04-01', version: 2 })).toEqual({});
  });

  it('requires a version for edits, something to change, and a status for a reason', () => {
    expect(errors({ quantity: 300 }).version).toMatch(/version you edited/);
    expect(errors({ version: 2 })._).toMatch(/at least one field/);
    expect(errors({ note: 'why', version: 2, quantity: 3 }).note).toMatch(/status change/);
  });

  it('applies the same field rules as creation and rejects unknown statuses and fields', () => {
    expect(errors({ quantity: 0, version: 1 }).quantity).toBeDefined();
    expect(errors({ dueDate: '2026-02-30', version: 1 }).dueDate).toBe('Enter a real calendar date.');
    expect(errors({ status: 'shipped' }).status).toBeDefined();
    expect(errors({ status: 'pending', createdBy: 1 })._).toMatch(/Unknown field/);
  });
});

describe('listOrdersQuerySchema', () => {
  it('applies defaults and coerces query-string values', () => {
    expect(listOrdersQuerySchema.parse({ page: '2', overdue: 'true' })).toMatchObject({ page: 2, limit: 10, overdue: true, sortBy: 'priority' });
  });

  it('caps the page size and rejects unknown sort keys', () => {
    expect(listOrdersQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    expect(listOrdersQuerySchema.safeParse({ sortBy: 'password_hash' }).success).toBe(false);
  });

  it('parses the view filters and refuses an inverted date range', () => {
    expect(listOrdersQuerySchema.parse({ open: 'true', minPriority: '70', minQuantity: '5000', dueFrom: '2026-03-10', dueTo: '2026-03-16' })).toMatchObject({
      open: true,
      minPriority: 70,
      minQuantity: 5000,
    });
    expect(listOrdersQuerySchema.safeParse({ dueFrom: '2026-03-16', dueTo: '2026-03-10' }).success).toBe(false);
  });
});

describe('date helpers', () => {
  it('handles leap years, month ends and time zones', () => {
    expect(isRealIsoDate('2028-02-29')).toBe(true);
    expect(isRealIsoDate('2026-02-29')).toBe(false);
    expect(addDays('2026-02-27', 3)).toBe('2026-03-02');
    expect(daysBetween('2026-03-10', '2026-03-24')).toBe(14);
    // 23:30 UTC on 9 March is already 10 March in Kuala Lumpur.
    expect(todayIn('Asia/Kuala_Lumpur', new Date('2026-03-09T23:30:00Z'))).toBe('2026-03-10');
  });
});
