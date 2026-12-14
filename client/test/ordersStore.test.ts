import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ordersApi } from '@/api/orders.api';
import { useOrdersStore } from '@/stores/orders';
import { useToastStore } from '@/stores/toasts';
import { makeOrder } from './fixtures';

const inQc = makeOrder({ id: 22, orderNo: 'PO-2026-0022', status: 'quality_check', version: 6 });
const passed = { ...inQc, status: 'completed' as const, version: 7, priority: null };

/** The list the API returns after the write: the order is there or it is not. */
function apiReturns(listAfterWrite: typeof inQc[]) {
  vi.spyOn(ordersApi, 'update').mockResolvedValue({ success: true, message: '', data: passed } as never);
  vi.spyOn(ordersApi, 'summary').mockResolvedValue({ success: true, message: '', data: null } as never);
  vi.spyOn(ordersApi, 'list').mockResolvedValue({
    success: true,
    message: '',
    data: listAfterWrite,
    meta: { page: 1, limit: 10, total: listAfterWrite.length, totalPages: 1 },
  } as never);
}

function lastToast() {
  return useToastStore().toasts.at(-1)?.message;
}

beforeEach(() => setActivePinia(createPinia()));

describe('orders store, status changes', () => {
  it('says when a passed order leaves the High priority view', async () => {
    const store = useOrdersStore();
    store.query.view = 'urgent';
    store.orders = [inQc];
    apiReturns([]);

    await store.changeStatus(inQc, 'completed');

    expect(lastToast()).toBe('PO-2026-0022 is now Completed. It no longer matches "High priority", so it left this list.');
  });

  it('keeps the short message when the order is still listed', async () => {
    const store = useOrdersStore();
    store.orders = [inQc];
    apiReturns([passed]);

    await store.changeStatus(inQc, 'completed');

    expect(lastToast()).toBe('PO-2026-0022 is now Completed.');
  });
});
