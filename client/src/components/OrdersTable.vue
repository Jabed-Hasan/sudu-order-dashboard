<script setup lang="ts">
import { isDeletableStatus, isOpenStatus, type Order, type OrderSortField, type OrderStatus } from '@shared/orders';
import { computed, ref, watchEffect } from 'vue';
import AppIcon from '@/components/AppIcon.vue';
import PriorityMeter from '@/components/PriorityMeter.vue';
import StatusBadge from '@/components/StatusBadge.vue';
import { describeDue, formatDate } from '@/lib/dates';
import { formatNumber, highlight } from '@/lib/format';
import { quickActionsFor } from '@/lib/statusActions';

const props = defineProps<{
  orders: Order[];
  sortBy: OrderSortField;
  sortOrder: 'asc' | 'desc';
  loading: boolean;
  canWrite: boolean;
  canDelete: boolean;
  busyIds: Set<number>;
  selectedIds: number[];
  searchTerm: string;
  today: string;
  compact?: boolean;
  /** Whether any filter or search is applied, which changes what an empty list means. */
  filtered: boolean;
}>();

const emit = defineEmits<{
  sort: [field: OrderSortField];
  open: [order: Order];
  select: [ids: number[]];
  status: [order: Order, to: OrderStatus];
  edit: [order: Order];
  remove: [order: Order];
  clear: [];
}>();

const COLUMNS: Array<{ label: string; sort?: OrderSortField; cls?: string }> = [
  { label: 'Order ID', sort: 'orderNo' },
  { label: 'Product name', sort: 'productName' },
  { label: 'Quantity', sort: 'quantity', cls: 'num' },
  { label: 'Status', sort: 'status' },
  { label: 'Due date', sort: 'dueDate' },
  { label: 'Priority', sort: 'priority' },
  { label: 'Actions', cls: 'acts' },
];

const sortLabel = computed(() => `${COLUMNS.find((column) => column.sort === props.sortBy)?.label ?? 'priority'}, ${props.sortOrder === 'asc' ? 'ascending' : 'descending'}`);
const ariaSort = (field?: OrderSortField) => (field && field === props.sortBy ? (props.sortOrder === 'asc' ? 'ascending' : 'descending') : undefined);

const isSelected = (id: number) => props.selectedIds.includes(id);
const allSelected = computed(() => props.orders.length > 0 && props.orders.every((order) => isSelected(order.id)));
const someSelected = computed(() => props.selectedIds.length > 0 && !allSelected.value);
const selectAllBox = ref<HTMLInputElement | null>(null);
watchEffect(() => {
  if (selectAllBox.value) selectAllBox.value.indeterminate = someSelected.value;
});

function toggle(id: number) {
  emit('select', isSelected(id) ? props.selectedIds.filter((other) => other !== id) : [...props.selectedIds, id]);
}
const toggleAll = () => emit('select', allSelected.value ? [] : props.orders.map((order) => order.id));

/** A click anywhere on a row opens it, except on its own controls. */
function onRowClick(event: MouseEvent, order: Order) {
  if ((event.target as HTMLElement).closest('button, input, a, label')) return;
  emit('open', order);
}

const dueText = (order: Order) => (isOpenStatus(order.status) ? describeDue(order.dueDate, props.today) : order.status === 'completed' ? 'Done' : 'Closed');
</script>

<template>
  <table class="stack orders" :class="{ compact }">
    <caption class="vh">Production orders sorted by {{ sortLabel }}. Select a row to open its details.</caption>
    <thead>
      <tr>
        <th class="cbh" scope="col">
          <input ref="selectAllBox" type="checkbox" :checked="allSelected" :disabled="!orders.length" aria-label="Select all orders on this page" @change="toggleAll" />
        </th>
        <th v-for="column in COLUMNS" :key="column.label" :class="column.cls" :aria-sort="ariaSort(column.sort)" scope="col">
          <button
            v-if="column.sort"
            type="button"
            class="th"
            :class="column.sort === sortBy ? sortOrder : ''"
            @click="emit('sort', column.sort)"
          >{{ column.label }}</button>
          <template v-else>{{ column.label }}</template>
        </th>
      </tr>
    </thead>
    <tbody>
      <template v-if="loading && !orders.length">
        <tr v-for="i in 6" :key="`skeleton-${i}`" aria-hidden="true">
          <td class="cb"></td>
          <td><span class="sk" style="width: 110px"></span></td>
          <td><span class="sk" style="width: 160px"></span></td>
          <td><span class="sk" style="width: 50px; margin-left: auto"></span></td>
          <td><span class="sk" style="width: 80px"></span></td>
          <td><span class="sk" style="width: 90px"></span></td>
          <td><span class="sk" style="width: 90px"></span></td>
          <td><span class="sk" style="width: 80px; margin-left: auto"></span></td>
        </tr>
      </template>
      <tr v-for="order in orders" :key="order.id" :class="{ sel: isSelected(order.id) }" @click="onRowClick($event, order)">
        <td class="cb" data-l=""><input type="checkbox" :checked="isSelected(order.id)" :aria-label="`Select ${order.orderNo}`" @change="toggle(order.id)" /></td>
        <td data-l="Order ID">
          <button type="button" class="po" :aria-label="`Open ${order.orderNo}`" @click="emit('open', order)">
            <span v-for="(part, i) in highlight(order.orderNo, searchTerm)" :key="i" :class="{ mk: part.match }">{{ part.text }}</span>
          </button>
        </td>
        <td class="prod" data-l="Product name">
          <span v-for="(part, i) in highlight(order.productName, searchTerm)" :key="i" :class="{ mk: part.match }">{{ part.text }}</span>
        </td>
        <td class="num" data-l="Quantity">{{ formatNumber(order.quantity) }}<span class="unit"> units</span></td>
        <td data-l="Status"><StatusBadge :status="order.status" /></td>
        <td data-l="Due date">
          <span>{{ formatDate(order.dueDate) }}<span class="rel" :class="{ late: order.overdue }">{{ dueText(order) }}</span></span>
        </td>
        <td data-l="Priority"><PriorityMeter :priority="order.priority" /></td>
        <td class="acts" data-l="Actions">
          <template v-if="canWrite">
            <button
              v-for="action in quickActionsFor(order.status)"
              :key="action.to"
              type="button"
              class="btn xs"
              :class="{ dark: action.kind === 'advance' }"
              :disabled="busyIds.has(order.id)"
              :aria-label="`${action.label} ${order.orderNo}`"
              @click="emit('status', order, action.to)"
            >
              <AppIcon :name="action.icon" :size="14" />{{ action.label }}
            </button>
            <button
              v-if="isOpenStatus(order.status)"
              type="button"
              class="btn xs ic"
              :disabled="busyIds.has(order.id)"
              :aria-label="`Edit ${order.orderNo}`"
              title="Edit details"
              @click="emit('edit', order)"
            ><AppIcon name="edit" :size="14" /></button>
            <button
              v-if="canDelete && isDeletableStatus(order.status)"
              type="button"
              class="btn xs ic danger"
              :disabled="busyIds.has(order.id)"
              :aria-label="`Delete ${order.orderNo}`"
              title="Delete order"
              @click="emit('remove', order)"
            ><AppIcon name="trash" :size="14" /></button>
          </template>
          <span v-else class="muted small">View only</span>
        </td>
      </tr>
      <tr v-if="!orders.length && !loading">
        <td v-if="filtered" colspan="8" class="empty">
          <p>No orders match these filters.</p>
          <button type="button" class="btn sm" @click="emit('clear')">Clear filters</button>
        </td>
        <td v-else colspan="8" class="empty">
          <p>No production orders yet.{{ canWrite ? ' Create the first one with New order.' : ' A planner or manager can create them.' }}</p>
        </td>
      </tr>
    </tbody>
  </table>
</template>
