/**
 * Priority score: an explainable heuristic standing in for an ML model.
 *
 *   score = 65 × urgency + 35 × volume          (0–100, rounded per part)
 *   urgency = 1 when due today or overdue, falling linearly to 0 at 30+ days out
 *   volume  = log10(quantity) / 4, capped at 1  (10,000 units = full volume)
 *
 * Bands: High ≥ 70, Medium ≥ 40, Low below. Closed orders (completed, rejected,
 * cancelled) have no priority. The same formula is mirrored in SQL
 * (server/src/app/modules/Order/order.repository.ts)
 * so the API can sort by it; a test keeps the two in step.
 */
import { daysBetween } from './dates.js';
import { isOpenStatus, type OrderStatus, type Priority, type PriorityBand } from './orders.js';

export const PRIORITY_WEIGHTS = { urgency: 65, volume: 35 } as const;
export const URGENCY_WINDOW_DAYS = 30;
export const FULL_VOLUME_LOG10 = 4;
export const PRIORITY_BANDS = { high: 70, medium: 40 } as const;

export interface PriorityInput {
  quantity: number;
  dueDate: string;
  status: OrderStatus;
}

export function bandFor(score: number): PriorityBand {
  if (score >= PRIORITY_BANDS.high) return 'high';
  if (score >= PRIORITY_BANDS.medium) return 'medium';
  return 'low';
}

export function computePriority(order: PriorityInput, today: string): Priority | null {
  if (!isOpenStatus(order.status)) return null;

  const days = daysBetween(today, order.dueDate);
  const urgency = days <= 0 ? 1 : Math.max(0, 1 - days / URGENCY_WINDOW_DAYS);
  const volume = Math.min(1, Math.log10(Math.max(1, order.quantity)) / FULL_VOLUME_LOG10);

  const urgencyPoints = Math.round(PRIORITY_WEIGHTS.urgency * urgency);
  const volumePoints = Math.round(PRIORITY_WEIGHTS.volume * volume);
  const score = urgencyPoints + volumePoints;

  const when = days < 0 ? `${-days} day${days === -1 ? '' : 's'} overdue` : days === 0 ? 'Due today' : `Due in ${days} day${days === 1 ? '' : 's'}`;

  return {
    score,
    band: bandFor(score),
    urgencyPoints,
    volumePoints,
    reasons: [
      `${when}: urgency ${Math.round(urgency * 100)}% → +${urgencyPoints}`,
      `${order.quantity.toLocaleString('en-US')} units: volume ${Math.round(volume * 100)}% → +${volumePoints}`,
    ],
  };
}
