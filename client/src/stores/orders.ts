import { addDays } from '@shared/dates';
import {
  canTransition,
  DUE_SOON_DAYS,
  LARGE_RUN_QUANTITY,
  PAGE_LIMIT_MAX,
  STATUS_LABELS,
  statusAction,
  type CreateOrderInput,
  type ListOrdersQuery,
  type Order,
  type OrderSortField,
  type OrderStatus,
  type OrderSummary,
  type PageMeta,
  type UpdateOrderInput,
} from '@shared/orders';
import { PRIORITY_BANDS } from '@shared/priority';
import { defineStore } from 'pinia';
import { computed, reactive, ref, watch } from 'vue';
import { ApiRequestError } from '@/api/http';
import { ordersApi } from '@/api/orders.api';
import { localToday } from '@/lib/dates';
import { readPreference, writePreference } from '@/lib/preferences';
import { useToastStore } from './toasts';

export type SavedView = 'all' | 'open' | 'urgent' | 'week' | 'overdue' | 'large';
export type Layout = 'table' | 'board';
export type Density = 'comfortable' | 'compact';

interface ViewDefinition {
  id: SavedView;
  label: string;
  /** The summary figure shown as the view's count. */
  count: (summary: OrderSummary) => number;
  /** Extra API filters the view applies. */
  filters?: (today: string) => Partial<ListOrdersQuery>;
  alert?: boolean;
}

export const SAVED_VIEWS: readonly ViewDefinition[] = [
  { id: 'all', label: 'All orders', count: (s) => s.total },
  { id: 'open', label: 'Open', count: (s) => s.open, filters: () => ({ open: true }) },
  { id: 'urgent', label: 'High priority', count: (s) => s.highPriority, filters: () => ({ minPriority: PRIORITY_BANDS.high }) },
  { id: 'week', label: 'Due this week', count: (s) => s.dueThisWeek, filters: (today) => ({ open: true, dueFrom: today, dueTo: addDays(today, 6) }) },
  { id: 'overdue', label: 'Overdue', count: (s) => s.overdue, filters: () => ({ overdue: true }), alert: true },
  { id: 'large', label: `Large runs, ${LARGE_RUN_QUANTITY.toLocaleString('en-US')}+`, count: (s) => s.largeRuns, filters: () => ({ minQuantity: LARGE_RUN_QUANTITY }) },
];

/** Sort direction each column starts with: most urgent, newest or largest first. */
const DEFAULT_ORDER: Record<OrderSortField, 'asc' | 'desc'> = {
  priority: 'desc',
  createdAt: 'desc',
  quantity: 'desc',
  dueDate: 'asc',
  productName: 'asc',
  orderNo: 'asc',
  status: 'asc',
};

/** Layout preferences survive a reload; they are not sensitive. */
function remembered<T extends string>(key: string, fallback: T, allowed: readonly T[]) {
  const stored = readPreference(key) as T | null;
  const value = ref<T>(stored && allowed.includes(stored) ? stored : fallback);
  watch(value, (next) => writePreference(key, next));
  return value;
}

const messageOf = (error: unknown) => (error instanceof ApiRequestError ? error.message : 'Something went wrong. Please try again.');

export const useOrdersStore = defineStore('orders', () => {
  const toasts = useToastStore();

  const query = reactive({
    page: 1,
    limit: 10,
    searchTerm: '',
    status: '' as OrderStatus | '',
    view: 'all' as SavedView,
    /** A day picked on the due-date chart: an ISO date, 'late', or '' for none. */
    day: '',
    sortBy: 'priority' as OrderSortField,
    sortOrder: 'desc' as 'asc' | 'desc',
  });

  const layout = remembered<Layout>('layout', 'table', ['table', 'board']);
  /** The board splits orders by status itself, so a status filter does not carry over to it. */
  watch(layout, (next) => {
    if (next === 'board') query.status = '';
  });
  const density = remembered<Density>('density', 'comfortable', ['comfortable', 'compact']);
  const overview = remembered<'shown' | 'hidden'>('overview', 'shown', ['shown', 'hidden']);

  const orders = ref<Order[]>([]);
  const meta = ref<PageMeta>({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const summary = ref<OrderSummary | null>(null);
  const loading = ref(false);
  const loadError = ref<string | null>(null);
  const selectedIds = ref<number[]>([]);
  /** Ids of orders with a write in flight, so their buttons can be disabled. */
  const busyIds = ref(new Set<number>());
  /** Bumped after every successful write, so an open detail drawer reloads. */
  const revision = ref(0);

  /** The plant's date as the API sees it (first day of the workload chart), falling back to the browser's. */
  const today = computed(() => summary.value?.dueSoon.days[0]?.date ?? localToday());

  function apiQuery(): Partial<ListOrdersQuery> {
    const board = layout.value === 'board';
    const result: Partial<ListOrdersQuery> = {
      page: board ? 1 : query.page,
      limit: board ? PAGE_LIMIT_MAX : query.limit,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      searchTerm: query.searchTerm.trim() || undefined,
      status: !board && query.status ? query.status : undefined,
      ...SAVED_VIEWS.find((view) => view.id === query.view)?.filters?.(today.value),
    };
    if (query.day === 'late') result.overdue = true;
    else if (query.day) Object.assign(result, { open: true, dueFrom: query.day, dueTo: query.day });
    return result;
  }

  let inFlight: AbortController | null = null;

  /** Loads the current page. A newer request cancels an older one, so results never arrive out of order. */
  async function fetchOrders(): Promise<void> {
    inFlight?.abort();
    const controller = new AbortController();
    inFlight = controller;
    loading.value = true;
    try {
      const result = await ordersApi.list(apiQuery(), controller.signal);
      orders.value = result.data;
      if (result.meta) meta.value = result.meta;
      loadError.value = null;
      selectedIds.value = selectedIds.value.filter((id) => result.data.some((order) => order.id === id));
      // A filter can leave the user past the last page; step back to it.
      if (layout.value === 'table' && result.meta && query.page > result.meta.totalPages) {
        query.page = result.meta.totalPages;
        return fetchOrders();
      }
    } catch (error) {
      if ((error as Error).name === 'AbortError') return;
      loadError.value = messageOf(error);
    } finally {
      if (inFlight === controller) loading.value = false;
    }
  }

  async function fetchSummary() {
    try {
      summary.value = (await ordersApi.summary()).data;
    } catch {
      // The list shows the error; the figures keep their last values.
    }
  }

  /** The change marker the list and figures on screen are based on. */
  let seenMarker: string | null = null;

  /**
   * Reloads the list and the figures. The marker is read first, so a change
   * made while the data loads still counts as new on the next check.
   */
  async function refresh() {
    const marker = await ordersApi.changes().then(({ data }) => data.marker, () => null);
    await Promise.all([fetchOrders(), fetchSummary()]);
    if (marker) seenMarker = marker;
  }

  /**
   * Asks the API whether any order changed since this screen last loaded, and
   * reloads if one did: an order created, moved, edited or deleted by someone
   * else, or in another tab. Skipped while this screen is loading or writing.
   */
  async function checkForChanges() {
    if (loading.value || busyIds.value.size > 0) return;
    try {
      const { data } = await ordersApi.changes();
      if (seenMarker === null) seenMarker = data.marker;
      else if (data.marker !== seenMarker) {
        revision.value++; // an open order drawer reloads too
        await refresh();
      }
    } catch {
      // Offline or signed out: the next check tries again.
    }
  }

  const resetPage = () => {
    query.page = 1;
    selectedIds.value = [];
  };

  function setView(view: SavedView) {
    query.view = query.view === view && view !== 'all' ? 'all' : view;
    query.day = '';
    resetPage();
  }

  function setStatusFilter(status: OrderStatus | '') {
    query.status = query.status === status ? '' : status;
    if (query.status && layout.value === 'board') layout.value = 'table';
    resetPage();
  }

  function setDay(day: string) {
    query.day = query.day === day ? '' : day;
    query.view = 'all';
    resetPage();
  }

  function setSort(field: OrderSortField) {
    if (query.sortBy === field) query.sortOrder = query.sortOrder === 'asc' ? 'desc' : 'asc';
    else {
      query.sortBy = field;
      query.sortOrder = DEFAULT_ORDER[field];
    }
    query.page = 1;
  }

  function clearFilters() {
    Object.assign(query, { searchTerm: '', status: '', view: 'all', day: '', page: 1 });
    selectedIds.value = [];
  }

  function markBusy(id: number, busy: boolean) {
    const next = new Set(busyIds.value);
    if (busy) next.add(id);
    else next.delete(id);
    busyIds.value = next;
  }

  async function afterWrite(reload = true) {
    revision.value++;
    if (reload) await refresh();
  }

  /**
   * After a write reloads the list, an order that no longer matches the active
   * filters drops out of it. Says so, so the change does not look lost.
   */
  function leftViewNote(id: number, wasListed: boolean): string {
    if (!wasListed || orders.value.some((order) => order.id === id)) return '';
    if (query.view !== 'all') {
      const label = SAVED_VIEWS.find((view) => view.id === query.view)?.label ?? 'this view';
      return ` It no longer matches "${label}", so it left this list.`;
    }
    if (query.status || query.day || query.searchTerm.trim()) return ' It no longer matches your filters, so it left this list.';
    return ' Its place in the sort order changed, so it moved to another page.';
  }

  async function createOrder(input: CreateOrderInput): Promise<Order> {
    const { data } = await ordersApi.create(input);
    await afterWrite();
    return data;
  }

  /** Saves edited details. Throws ApiRequestError so the form can show field messages. */
  async function editOrder(order: Order, changes: Pick<UpdateOrderInput, 'productName' | 'quantity' | 'dueDate'>): Promise<Order> {
    markBusy(order.id, true);
    try {
      const wasListed = orders.value.some((candidate) => candidate.id === order.id);
      const { data } = await ordersApi.update(order.id, { ...changes, version: order.version });
      await afterWrite();
      toasts.success(`${order.orderNo} saved.${leftViewNote(order.id, wasListed)}`);
      return data;
    } finally {
      markBusy(order.id, false);
    }
  }

  /**
   * Moves an order to another status. The row changes at once and rolls back if
   * the API refuses. When the move can be reversed, the toast offers Undo.
   */
  async function changeStatus(order: Order, to: OrderStatus, options: { note?: string; quiet?: boolean } = {}): Promise<Order | null> {
    const from = order.status;
    const row = orders.value.find((candidate) => candidate.id === order.id);
    if (row) row.status = to;
    markBusy(order.id, true);
    try {
      const { data } = await ordersApi.update(order.id, { status: to, version: order.version, note: options.note });
      if (options.quiet) return data;
      await afterWrite();
      const reverse = statusAction(to, from);
      const undo =
        reverse && reverse.kind !== 'stop'
          ? { label: 'Undo', run: () => void changeStatus(data, from, { quiet: false }) }
          : undefined;
      toasts.success(`${order.orderNo} is now ${STATUS_LABELS[to]}.${leftViewNote(order.id, Boolean(row))}`, undo);
      return data;
    } catch (error) {
      if (row) row.status = from;
      if (!options.quiet) {
        toasts.error(messageOf(error));
        await refresh();
      }
      return null;
    } finally {
      markBusy(order.id, false);
    }
  }

  /** Applies one move to every selected order it is allowed for, then reports what happened. */
  async function bulkChangeStatus(to: OrderStatus) {
    const targets = orders.value.filter((order) => selectedIds.value.includes(order.id));
    let moved = 0;
    for (const order of targets) {
      if (canTransition(order.status, to) && (await changeStatus(order, to, { quiet: true }))) moved++;
    }
    const skipped = targets.length - moved;
    selectedIds.value = [];
    await afterWrite();
    const message = `${moved} order${moved === 1 ? '' : 's'} moved to ${STATUS_LABELS[to]}.`;
    if (moved === 0) toasts.error(`No order moved. ${STATUS_LABELS[to]} is not a next step for the selected orders.`);
    else toasts.success(skipped ? `${message} ${skipped} skipped: that move is not allowed from their status.` : message);
  }

  async function deleteOrder(order: Order): Promise<boolean> {
    markBusy(order.id, true);
    try {
      await ordersApi.remove(order.id, order.version);
      await afterWrite();
      toasts.success(`${order.orderNo} was deleted.`);
      return true;
    } catch (error) {
      toasts.error(messageOf(error));
      return false;
    } finally {
      markBusy(order.id, false);
    }
  }

  return {
    query,
    layout,
    density,
    overview,
    orders,
    meta,
    summary,
    loading,
    loadError,
    selectedIds,
    busyIds,
    revision,
    today,
    dueSoonDays: DUE_SOON_DAYS,
    fetchOrders,
    fetchSummary,
    refresh,
    checkForChanges,
    setView,
    setStatusFilter,
    setDay,
    setSort,
    clearFilters,
    createOrder,
    editOrder,
    changeStatus,
    bulkChangeStatus,
    deleteOrder,
  };
});
