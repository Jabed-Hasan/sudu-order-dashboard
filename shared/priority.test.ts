import { describe, expect, it } from '@jest/globals';
import { computePriority } from './priority.js';

const TODAY = '2026-03-10';
const open = (quantity: number, dueDate: string) => computePriority({ quantity, dueDate, status: 'pending' }, TODAY);

describe('computePriority', () => {
  it('matches the documented worked example: 2,500 units due in 14 days scores 65 (Medium)', () => {
    const priority = open(2500, '2026-03-24');
    expect(priority).toMatchObject({ score: 65, band: 'medium', urgencyPoints: 35, volumePoints: 30 });
    expect(priority?.reasons[0]).toBe('Due in 14 days: urgency 53% → +35');
  });

  it('gives overdue and due-today orders full urgency', () => {
    expect(open(7500, '2026-03-10')).toMatchObject({ urgencyPoints: 65, score: 99, band: 'high' });
    expect(open(7500, '2026-03-02')?.urgencyPoints).toBe(65);
    expect(open(7500, '2026-03-02')?.reasons[0]).toMatch(/^8 days overdue/);
  });

  it('gives no urgency 30 or more days out, leaving only volume', () => {
    expect(open(120, '2026-04-19')).toMatchObject({ urgencyPoints: 0, volumePoints: 18, score: 18, band: 'low' });
  });

  it('ranks a larger order above a smaller one with the same due date', () => {
    expect(open(5000, '2026-03-20')!.score).toBeGreaterThan(open(50, '2026-03-20')!.score);
  });

  it('stays within 0–100 at the extremes', () => {
    expect(open(1_000_000, '2020-01-01')!.score).toBe(100);
    expect(open(1, '2030-01-01')!.score).toBe(0);
  });

  it('returns null for closed orders and scores every open status', () => {
    for (const status of ['completed', 'rejected', 'cancelled'] as const) {
      expect(computePriority({ quantity: 500, dueDate: TODAY, status }, TODAY)).toBeNull();
    }
    expect(computePriority({ quantity: 500, dueDate: TODAY, status: 'on_hold' }, TODAY)?.score).toBeGreaterThan(0);
  });
});
