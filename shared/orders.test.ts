import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, isRealIsoDate, todayIn } from './dates.js';
import { canTransition, createOrderSchema, fieldErrors, listOrdersQuerySchema, transitionLabel, updateStatusSchema } from './orders.js';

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
  it('allows start, pause, complete and reopen', () => {
    expect(canTransition('pending', 'in_progress')).toBe(true);
    expect(canTransition('in_progress', 'pending')).toBe(true);
    expect(canTransition('in_progress', 'completed')).toBe(true);
    expect(canTransition('completed', 'in_progress')).toBe(true);
    expect(transitionLabel('completed', 'in_progress')).toBe('Reopen');
  });

  it('refuses skipping a stage, going back to pending from completed, and no-op moves', () => {
    expect(canTransition('pending', 'completed')).toBe(false);
    expect(canTransition('completed', 'pending')).toBe(false);
    expect(canTransition('pending', 'pending')).toBe(false);
  });

  it('validates the PATCH body', () => {
    expect(updateStatusSchema.safeParse({ status: 'in_progress', version: 3 }).success).toBe(true);
    expect(updateStatusSchema.safeParse({ status: 'shipped' }).success).toBe(false);
    expect(updateStatusSchema.safeParse({ status: 'pending', quantity: 5 }).success).toBe(false);
  });
});

describe('listOrdersQuerySchema', () => {
  it('applies defaults and coerces query-string values', () => {
    expect(listOrdersQuerySchema.parse({ page: '2', overdue: 'true' })).toMatchObject({ page: 2, limit: 20, overdue: true, sortBy: 'priority' });
  });

  it('caps the page size and rejects unknown sort keys', () => {
    expect(listOrdersQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    expect(listOrdersQuerySchema.safeParse({ sortBy: 'password_hash' }).success).toBe(false);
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
