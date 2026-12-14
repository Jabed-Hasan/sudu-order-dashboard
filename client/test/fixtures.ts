import type { Order } from '@shared/orders';

export function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 1,
    orderNo: 'PO-2026-0001',
    productName: 'Hydraulic valve HV-12',
    quantity: 2500,
    status: 'pending',
    dueDate: '2099-03-24',
    completedOn: null,
    version: 1,
    createdBy: 'Rina Okafor',
    createdAt: '2026-03-10T08:00:00.000Z',
    updatedAt: '2026-03-10T08:00:00.000Z',
    overdue: false,
    priority: { score: 65, band: 'medium', urgencyPoints: 35, volumePoints: 30, reasons: ['Due in 14 days', '2,500 units'] },
    ...overrides,
  };
}
