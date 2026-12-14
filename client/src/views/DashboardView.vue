<script setup lang="ts">
import { ORDER_STATUSES, STATUS_LABELS, STATUS_ACTIONS, statusAction, type Order, type OrderStatus } from '@shared/orders';
import { computed, onMounted, watch } from 'vue';
import AppIcon from '@/components/AppIcon.vue';
import OrdersBoard from '@/components/OrdersBoard.vue';
import OrdersTable from '@/components/OrdersTable.vue';
import OverviewPanel from '@/components/OverviewPanel.vue';
import { formatShort } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import { MOD_KEY } from '@/lib/keys';
import { useLiveUpdates } from '@/lib/useLiveUpdates';
import { actionIcon } from '@/lib/statusActions';
import { useAuthStore } from '@/stores/auth';
import { SAVED_VIEWS, useOrdersStore } from '@/stores/orders';
import { useUiStore } from '@/stores/ui';

const auth = useAuthStore();
const store = useOrdersStore();
const ui = useUiStore();
const query = store.query;

const views = computed(() => SAVED_VIEWS.map((view) => ({ ...view, n: store.summary ? view.count(store.summary) : null })));

/** The active filters, each removable on its own. */
const chips = computed(() => {
  const list: Array<{ label: string; remove: () => void }> = [];
  if (query.searchTerm.trim()) list.push({ label: `Search: ${query.searchTerm.trim()}`, remove: () => (query.searchTerm = '') });
  if (query.status) list.push({ label: `Status: ${STATUS_LABELS[query.status]}`, remove: () => store.setStatusFilter('') });
  if (query.view !== 'all') list.push({ label: SAVED_VIEWS.find((view) => view.id === query.view)!.label, remove: () => store.setView('all') });
  if (query.day) list.push({ label: query.day === 'late' ? 'Overdue (from chart)' : `Due ${formatShort(query.day)}`, remove: () => store.setDay('') });
  return list;
});

/** Moves offered for the selection: any non-stop move at least one selected order allows. */
const bulkActions = computed(() => {
  const statuses = new Set(store.orders.filter((order) => store.selectedIds.includes(order.id)).map((order) => order.status));
  const seen = new Map<OrderStatus, { to: OrderStatus; label: string; icon: ReturnType<typeof actionIcon> }>();
  for (const status of statuses) {
    for (const action of STATUS_ACTIONS[status]) {
      if (action.kind !== 'stop' && !seen.has(action.to)) seen.set(action.to, { to: action.to, label: action.label, icon: actionIcon(action) });
    }
  }
  return [...seen.values()];
});

const range = computed(() => {
  const { total, page, limit } = store.meta;
  if (!total) return 'No orders';
  return `${(page - 1) * limit + 1}–${Math.min(total, page * limit)} of ${formatNumber(total)}`;
});

function onStatus(order: Order, to: OrderStatus) {
  if (statusAction(order.status, to)?.kind === 'stop') ui.confirmation = { kind: 'status', order, to };
  else void store.changeStatus(order, to);
}

let debounce: ReturnType<typeof setTimeout> | undefined;
watch(
  () => query.searchTerm,
  () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      query.page = 1;
      void store.fetchOrders();
    }, 220);
  },
);
watch(
  () => [query.status, query.view, query.day, query.sortBy, query.sortOrder, query.page, query.limit, store.layout],
  () => void store.fetchOrders(),
);
onMounted(() => store.refresh());
// Orders created, moved, edited or deleted elsewhere appear without a reload.
useLiveUpdates(store.checkForChanges);
</script>

<template>
  <div class="wrap">
    <div class="phead">
      <div>
        <h1>Production orders</h1>
        <p v-if="store.summary" class="sub">
          <b :class="{ late: store.summary.overdue }">{{ formatNumber(store.summary.overdue) }} late</b> ·
          {{ formatNumber(store.summary.dueThisWeek) }} due this week ·
          {{ formatNumber(store.summary.highPriority) }} open {{ store.summary.highPriority === 1 ? 'order is' : 'orders are' }} high priority
        </p>
        <p v-else class="sub">Loading today’s numbers…</p>
      </div>
      <div class="pacts">
        <button
          type="button"
          class="btn"
          :aria-expanded="store.overview === 'shown'"
          aria-controls="overview"
          @click="store.overview = store.overview === 'shown' ? 'hidden' : 'shown'"
        >
          <AppIcon :name="store.overview === 'shown' ? 'up' : 'down'" />{{ store.overview === 'shown' ? 'Hide overview' : 'Show overview' }}
        </button>
        <button v-if="auth.canWrite" id="new-btn" type="button" class="btn primary" aria-haspopup="dialog" @click="ui.openCreate()">
          <AppIcon name="plus" />New order
        </button>
      </div>
    </div>

    <p v-if="!auth.canWrite" class="note2" style="margin: -6px 0 16px">
      You are signed in as a viewer, so you can see every order but not change them. A planner or manager can make changes.
    </p>

    <OverviewPanel v-if="store.overview === 'shown'" />

    <section id="orders" class="card listcard" aria-labelledby="list-h">
      <h2 id="list-h" class="vh">Order list</h2>
      <div class="lhead">
        <div class="views" role="group" aria-label="Saved views">
          <button
            v-for="view in views"
            :key="view.id"
            type="button"
            class="view"
            :class="{ alert: view.alert && view.n }"
            :aria-pressed="query.view === view.id"
            @click="store.setView(view.id)"
          >
            {{ view.label }}<span v-if="view.n !== null" class="c">{{ view.n }}</span>
          </button>
        </div>
        <div class="ltools">
          <div class="search">
            <AppIcon name="search" />
            <label for="q" class="vh">Search by order ID or product name</label>
            <input id="q" v-model="query.searchTerm" type="search" placeholder="Search order ID or product name" autocomplete="off" />
          </div>
          <template v-if="store.layout === 'table'">
            <label for="status-filter" class="vh">Status</label>
            <select id="status-filter" class="tsel" :value="query.status" @change="store.setStatusFilter(($event.target as HTMLSelectElement).value as OrderStatus | '')">
              <option value="">Any status</option>
              <option v-for="status in ORDER_STATUSES" :key="status" :value="status">{{ STATUS_LABELS[status] }}</option>
            </select>
          </template>
          <div class="seg" role="group" aria-label="Layout">
            <button type="button" :aria-pressed="store.layout === 'table'" @click="store.layout = 'table'"><AppIcon name="table" :size="16" />Table</button>
            <button type="button" :aria-pressed="store.layout === 'board'" @click="store.layout = 'board'"><AppIcon name="board" :size="16" />Board</button>
          </div>
          <div v-if="store.layout === 'table'" class="seg density" role="group" aria-label="Row density">
            <button type="button" :aria-pressed="store.density === 'comfortable'" aria-label="Comfortable rows" title="Comfortable rows" @click="store.density = 'comfortable'">
              <AppIcon name="rows" :size="16" />
            </button>
            <button type="button" :aria-pressed="store.density === 'compact'" aria-label="Compact rows" title="Compact rows" @click="store.density = 'compact'">
              <AppIcon name="dense" :size="16" />
            </button>
          </div>
        </div>
      </div>

      <div v-if="chips.length" class="chips">
        <span class="muted">Filtered by</span>
        <button v-for="chip in chips" :key="chip.label" type="button" class="chip" :aria-label="`Remove filter ${chip.label}`" @click="chip.remove()">
          {{ chip.label }}<span><AppIcon name="x" :size="12" /></span>
        </button>
        <button type="button" class="link" @click="store.clearFilters()">Clear all</button>
      </div>

      <div v-if="store.selectedIds.length && auth.canWrite" class="bulk" role="region" aria-label="Bulk actions">
        <b>{{ store.selectedIds.length }} selected</b>
        <button v-for="action in bulkActions" :key="action.to" type="button" class="btn sm" :disabled="store.busyIds.size > 0" @click="store.bulkChangeStatus(action.to)">
          <AppIcon :name="action.icon" :size="16" />{{ action.label }}
        </button>
        <button type="button" class="btn sm" @click="store.selectedIds = []">Clear selection</button>
      </div>

      <div v-if="store.loadError" class="alert" role="alert">
        <span><b>Could not load orders.</b> {{ store.loadError }}</span>
        <button type="button" class="btn sm" @click="store.refresh()">Try again</button>
      </div>

      <div class="tablebox" :aria-busy="store.loading ? 'true' : 'false'">
        <OrdersBoard
          v-if="store.layout === 'board'"
          :orders="store.orders"
          :can-write="auth.canWrite"
          :can-delete="auth.canDelete"
          :busy-ids="store.busyIds"
          :search-term="query.searchTerm"
          :today="store.today"
          @open="(order) => ui.openDetail(order.id)"
          @status="onStatus"
          @edit="ui.openEdit"
          @remove="(order) => (ui.confirmation = { kind: 'delete', order })"
        />
        <OrdersTable
          v-else
          :orders="store.orders"
          :sort-by="query.sortBy"
          :sort-order="query.sortOrder"
          :loading="store.loading"
          :can-write="auth.canWrite"
          :can-delete="auth.canDelete"
          :busy-ids="store.busyIds"
          :selected-ids="store.selectedIds"
          :search-term="query.searchTerm"
          :today="store.today"
          :compact="store.density === 'compact'"
          :filtered="chips.length > 0"
          @sort="store.setSort"
          @open="(order) => ui.openDetail(order.id)"
          @select="(ids) => (store.selectedIds = ids)"
          @status="onStatus"
          @edit="ui.openEdit"
          @remove="(order) => (ui.confirmation = { kind: 'delete', order })"
          @clear="store.clearFilters()"
        />
      </div>

      <div v-if="store.layout === 'table'" class="pager">
        <span aria-live="polite">{{ range }}</span>
        <div class="grp">
          <label for="page-size" class="vh">Rows per page</label>
          <select id="page-size" v-model.number="query.limit" @change="query.page = 1">
            <option :value="10">10 rows</option>
            <option :value="25">25 rows</option>
            <option :value="50">50 rows</option>
          </select>
          <button type="button" class="btn sm" :disabled="query.page <= 1" aria-label="Previous page" @click="query.page--"><AppIcon name="left" :size="16" /></button>
          <span>Page {{ store.meta.page }} of {{ store.meta.totalPages }}</span>
          <button type="button" class="btn sm" :disabled="query.page >= store.meta.totalPages" aria-label="Next page" @click="query.page++"><AppIcon name="right" :size="16" /></button>
        </div>
      </div>
      <div v-else class="pager">
        <span>
          {{ formatNumber(store.orders.length) }} of {{ formatNumber(store.meta.total) }} orders on the board, highest priority first.
          {{ auth.canWrite ? 'Drag a card, or use its buttons, to change status.' : '' }}
        </span>
      </div>
      <div v-if="store.layout === 'board' && auth.canWrite" class="mnew">
        <button type="button" class="btn primary" @click="ui.openCreate()"><AppIcon name="plus" />New order</button>
      </div>
    </section>
    <p class="note">Press {{ MOD_KEY }} K to search or run any command.</p>
  </div>
</template>
