<script setup lang="ts">
import { STATUS_LABELS, type Order } from '@shared/orders';
import { computed, nextTick, ref, watch } from 'vue';
import { ordersApi } from '@/api/orders.api';
import AppIcon, { type IconName } from '@/components/AppIcon.vue';
import { formatShort } from '@/lib/dates';
import { useOverlay } from '@/lib/overlay';
import { useAuthStore } from '@/stores/auth';
import { useOrdersStore, type SavedView } from '@/stores/orders';
import { useUiStore } from '@/stores/ui';

/** Ctrl/⌘ K: find an order by number or product, or run any dashboard command. */
const auth = useAuthStore();
const store = useOrdersStore();
const ui = useUiStore();

interface Item {
  id: string;
  group: string;
  icon: IconName;
  label: string;
  sub?: string;
  key?: string;
  run: () => void;
}

const text = ref('');
const active = ref(0);
const found = ref<Order[]>([]);

const close = () => (ui.palette = false);
const input = ref<HTMLInputElement | null>(null);
const { onKeydown: trapKeys } = useOverlay(close, () => input.value);

/** Switches to a saved view (never toggles it off, unlike clicking the view tab twice). */
const showView = (view: SavedView) => {
  if (store.query.view !== view) store.setView(view);
};

const commands = computed<Item[]>(() => [
  ...(auth.canWrite ? [{ id: 'new', group: 'Actions', icon: 'plus' as const, label: 'New production order', key: 'N', run: () => ui.openCreate() }] : []),
  {
    id: 'layout',
    group: 'Actions',
    icon: store.layout === 'board' ? 'table' : 'board',
    label: store.layout === 'board' ? 'Switch to table view' : 'Switch to board view',
    key: 'V',
    run: () => (store.layout = store.layout === 'board' ? 'table' : 'board'),
  },
  { id: 'late', group: 'Filters', icon: 'alert', label: 'Show overdue orders', run: () => showView('overdue') },
  { id: 'urgent', group: 'Filters', icon: 'bolt', label: 'Show high-priority orders', run: () => showView('urgent') },
  { id: 'week', group: 'Filters', icon: 'cal', label: 'Show orders due this week', run: () => showView('week') },
  { id: 'clear', group: 'Filters', icon: 'filter', label: 'Clear all filters', run: () => store.clearFilters() },
  { id: 'keys', group: 'Help', icon: 'key', label: 'Keyboard shortcuts', key: '?', run: () => (ui.shortcuts = true) },
  { id: 'out', group: 'Account', icon: 'out', label: 'Sign out', run: () => auth.logout('You signed out.') },
]);

const items = computed<Item[]>(() => {
  const term = text.value.trim().toLowerCase();
  const orders = found.value.map((order) => ({
    id: `order-${order.id}`,
    group: 'Orders',
    icon: 'box' as const,
    label: `${order.orderNo} · ${order.productName}`,
    sub: `${STATUS_LABELS[order.status]} · due ${formatShort(order.dueDate)}`,
    run: () => ui.openDetail(order.id),
  }));
  return [...orders, ...commands.value.filter((command) => !term || command.label.toLowerCase().includes(term))];
});

let debounce: ReturnType<typeof setTimeout> | undefined;
let sequence = 0;
watch(text, (value) => {
  active.value = 0;
  clearTimeout(debounce);
  const term = value.trim();
  if (term.length < 2) {
    found.value = [];
    return;
  }
  debounce = setTimeout(async () => {
    const mine = ++sequence;
    try {
      const { data } = await ordersApi.list({ searchTerm: term, limit: 5, sortBy: 'priority' });
      if (mine === sequence) found.value = data;
    } catch {
      if (mine === sequence) found.value = [];
    }
  }, 200);
});

function run(item: Item | undefined) {
  if (!item) return;
  close();
  item.run();
}

function scrollActive() {
  void nextTick(() => document.getElementById(`pal-${active.value}`)?.scrollIntoView({ block: 'nearest' }));
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    active.value = Math.min(items.value.length - 1, active.value + 1);
    scrollActive();
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    active.value = Math.max(0, active.value - 1);
    scrollActive();
  } else if (event.key === 'Enter') {
    event.preventDefault();
    run(items.value[active.value]);
  } else trapKeys(event);
}

const startsGroup = (index: number) => index === 0 || items.value[index]!.group !== items.value[index - 1]!.group;
</script>

<template>
  <div class="dbg" @click="close"></div>
  <div class="modal" role="dialog" aria-modal="true" aria-label="Command palette" @keydown="onKeydown">
    <div class="pal-in">
      <AppIcon name="search" :size="20" />
      <input
        ref="input"
        v-model="text"
        role="combobox"
        aria-expanded="true"
        aria-controls="pal-list"
        :aria-activedescendant="items.length ? `pal-${active}` : undefined"
        placeholder="Search orders, or type a command"
        autocomplete="off"
      />
      <kbd>Esc</kbd>
    </div>
    <ul id="pal-list" class="pal-l" role="listbox" aria-label="Results">
      <template v-for="(item, index) in items" :key="item.id">
        <li v-if="startsGroup(index)" class="pal-g" role="presentation">{{ item.group }}</li>
        <li :id="`pal-${index}`" class="pal-i" role="option" :aria-selected="index === active" @click="run(item)" @mousemove="active = index">
          <span class="pi"><AppIcon :name="item.icon" :size="16" /></span>
          <span><span>{{ item.label }}</span><small v-if="item.sub">{{ item.sub }}</small></span>
          <kbd v-if="item.key">{{ item.key }}</kbd>
        </li>
      </template>
      <li v-if="!items.length" class="pal-g" role="presentation">Nothing matches “{{ text }}”.</li>
    </ul>
    <div class="pal-f"><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> run</span><span>Type two letters to search orders</span></div>
  </div>
</template>
