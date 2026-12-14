import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ordersApi } from '@/api/orders.api';
import { useOrdersStore } from '@/stores/orders';
import { useToastStore } from '@/stores/toasts';
import { makeOrder } from './fixtures';

const inQc = makeOrder({ id: 22, orderNo: 'PO-2026-0022', status: 'quality_check', version: 6 });
const passed = { ...inQc, status: 'completed' as const, version: 7, priority: null };

/** The list the API returns after the write: the order is there or it is not. */
function apiReturns(listAfterWrite: typeof inQc[]) {
  jest.spyOn(ordersApi, 'update').mockResolvedValue({ success: true, message: '', data: passed } as never);
  jest.spyOn(ordersApi, 'summary').mockResolvedValue({ success: true, message: '', data: null } as never);
  jest.spyOn(ordersApi, 'changes').mockResolvedValue({ success: true, message: '', data: { marker: '1.1' } } as never);
  jest.spyOn(ordersApi, 'list').mockResolvedValue({
    success: true,
    message: '',
    data: listAfterWrite,
    meta: { page: 1, limit: 10, total: listAfterWrite.length, totalPages: 1 },
  } as never);
}

function lastToast() {
  return useToastStore().toasts.at(-1)?.message;
}

beforeEach(() => {
  setActivePinia(createPinia());
});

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

describe('orders store, live updates', () => {
  function serverAt(marker: string) {
    jest.spyOn(ordersApi, 'changes').mockResolvedValue({ success: true, message: '', data: { marker } } as never);
  }

  it('reloads the list and figures when an order changed elsewhere', async () => {
    const store = useOrdersStore();
    apiReturns([inQc]);
    serverAt('5.40');
    await store.refresh();
    const list = jest.mocked(ordersApi.list);
    list.mockClear();

    serverAt('6.41');
    await store.checkForChanges();

    expect(list).toHaveBeenCalledTimes(1);
    expect(store.revision).toBe(1);
  });

  it('does nothing while nothing changed', async () => {
    const store = useOrdersStore();
    apiReturns([inQc]);
    serverAt('5.40');
    await store.refresh();
    const list = jest.mocked(ordersApi.list);
    list.mockClear();

    await store.checkForChanges();

    expect(list).not.toHaveBeenCalled();
    expect(store.revision).toBe(0);
  });

  it('waits while this screen is saving a change', async () => {
    const store = useOrdersStore();
    apiReturns([inQc]);
    serverAt('5.40');
    await store.refresh();
    store.busyIds = new Set([22]);
    const changes = jest.mocked(ordersApi.changes);
    changes.mockClear();

    await store.checkForChanges();

    expect(changes).not.toHaveBeenCalled();
  });
});
