<script setup lang="ts">
import { canTransition, isDeletableStatus, isOpenStatus, STATUS_ACTIONS, STATUS_LABELS, type Order, type OrderStatus } from '@shared/orders';
import { computed, ref } from 'vue';
import AppIcon from '@/components/AppIcon.vue';
import { describeDue, formatDayMonth } from '@/lib/dates';
import { formatNumber, highlight } from '@/lib/format';
import { quickActionsFor } from '@/lib/statusActions';

const props = defineProps<{
  orders: Order[];
  canWrite: boolean;
  canDelete: boolean;
  busyIds: Set<number>;
  searchTerm: string;
  today: string;
}>();

const emit = defineEmits<{
  open: [order: Order];
  status: [order: Order, to: OrderStatus];
  edit: [order: Order];
  remove: [order: Order];
}>();

/** The stages work moves through. Rejected and cancelled orders are closed and stay in the table. */
const COLUMNS = ['pending', 'in_progress', 'on_hold', 'quality_check', 'completed'] as const satisfies readonly OrderStatus[];

const columns = computed(() =>
  COLUMNS.map((status) => {
    const items = props.orders.filter((order) => order.status === status);
    return { status, label: STATUS_LABELS[status], items, units: items.reduce((sum, order) => sum + order.quantity, 0) };
  }),
);
/** On narrow screens one column shows at a time, picked from the tabs; the first column with orders by default. */
const picked = ref<OrderStatus | null>(null);
const current = computed(() => picked.value ?? columns.value.find((column) => column.items.length)?.status ?? COLUMNS[0]);

const BAND_LABELS = { high: 'High', medium: 'Medium', low: 'Low' } as const;

/** "16 Dec, in 1 day" for open orders, "3 days late" once overdue, "Done" when completed. */
function dueText(order: Order): string {
  if (order.status === 'completed') return 'Done';
  if (order.overdue) return describeDue(order.dueDate, props.today);
  const when = describeDue(order.dueDate, props.today);
  return `${formatDayMonth(order.dueDate)}, ${when === 'Due today' ? 'today' : when}`;
}

const hiddenCount = computed(() => props.orders.filter((order) => !(COLUMNS as readonly OrderStatus[]).includes(order.status)).length);

const dragged = ref<Order | null>(null);
const overColumn = ref<OrderStatus | null>(null);

const canDrop = (status: OrderStatus) => !!dragged.value && canTransition(dragged.value.status, status);

/** Why a column refuses the card, naming the moves that are allowed instead. */
function refusal(status: OrderStatus): string {
  if (!dragged.value) return '';
  const next = STATUS_ACTIONS[dragged.value.status].filter((action) => action.kind !== 'stop').map((action) => action.label);
  return `Not a next step from ${STATUS_LABELS[dragged.value.status]}.${next.length ? ` Try: ${next.join(', ')}.` : ''}${status === 'completed' ? ' Orders pass quality check first.' : ''}`;
}

function onDragStart(event: DragEvent, order: Order) {
  if (!props.canWrite) return;
  dragged.value = order;
  event.dataTransfer?.setData('text/plain', String(order.id));
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
}

function onDragEnd() {
  dragged.value = null;
  overColumn.value = null;
}

function onDragOver(event: DragEvent, status: OrderStatus) {
  if (!canDrop(status)) return;
  event.preventDefault();
  overColumn.value = status;
}

function onDrop(event: DragEvent, status: OrderStatus) {
  event.preventDefault();
  const order = dragged.value;
  onDragEnd();
  if (order && order.status !== status && canTransition(order.status, status)) emit('status', order, status);
}
</script>

<template>
  <div class="ktabs" aria-label="Board column">
    <button
      v-for="column in columns"
      :key="column.status"
      type="button"
      class="ktab"
      :aria-pressed="current === column.status"
      @click="picked = column.status"
    >
      <span class="dot" :class="column.status"></span>{{ column.label }}<b>{{ column.items.length }}</b>
    </button>
  </div>
  <div class="board">
    <section
      v-for="column in columns"
      :key="column.status"
      class="col"
      :class="{
        cur: current === column.status,
        can: dragged && canDrop(column.status),
        no: dragged && !canDrop(column.status) && dragged.status !== column.status,
        over: overColumn === column.status,
      }"
      :aria-labelledby="`col-${column.status}`"
      @dragover="onDragOver($event, column.status)"
      @dragleave="overColumn === column.status && (overColumn = null)"
      @drop="onDrop($event, column.status)"
    >
      <header>
        <div class="ch">
          <span class="dot" :class="column.status"></span>
          <h3 :id="`col-${column.status}`">{{ column.label }}</h3>
          <span class="cnt">{{ column.items.length }}</span>
        </div>
        <p class="units">{{ column.items.length }} {{ column.items.length === 1 ? 'order' : 'orders' }} · {{ formatNumber(column.units) }} units</p>
      </header>
      <p v-if="dragged && dragged.status !== column.status" class="drophint">
        {{ canDrop(column.status) ? 'Drop here to move it' : refusal(column.status) }}
      </p>
      <article
        v-for="order in column.items"
        :key="order.id"
        class="kcard"
        :class="{ dragging: dragged?.id === order.id }"
        :draggable="canWrite"
        @dragstart="onDragStart($event, order)"
        @dragend="onDragEnd"
      >
        <div class="kt">
          <button type="button" class="po" :aria-label="`Open ${order.orderNo}`" @click="emit('open', order)">
            <span v-for="(part, i) in highlight(order.orderNo, searchTerm)" :key="i" :class="{ mk: part.match }">{{ part.text }}</span>
          </button>
          <span v-if="order.priority" class="pchip" :class="order.priority.band" :title="order.priority.reasons.join('\n')"><span class="vh">Priority </span>{{ order.priority.score }} {{ BAND_LABELS[order.priority.band] }}</span>
          <span v-if="canWrite" class="kx">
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
          </span>
        </div>
        <p class="kp">
          <span v-for="(part, i) in highlight(order.productName, searchTerm)" :key="i" :class="{ mk: part.match }">{{ part.text }}</span>
        </p>
        <div class="km">
          <span v-if="order.priority" class="pchip" :class="order.priority.band" :title="order.priority.reasons.join('\n')"><span class="vh">Priority </span>{{ order.priority.score }} {{ BAND_LABELS[order.priority.band] }}</span>
          <span>{{ formatNumber(order.quantity) }} units</span>
          <span :class="{ lt: order.overdue }">{{ dueText(order) }}</span>
        </div>
        <div v-if="canWrite" class="ka">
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
          <span class="kx m">
            <button
              v-if="isOpenStatus(order.status)"
              type="button"
              class="btn ic"
              :disabled="busyIds.has(order.id)"
              :aria-label="`Edit ${order.orderNo}`"
              @click="emit('edit', order)"
            ><AppIcon name="edit" :size="18" /></button>
            <button
              v-if="canDelete && isDeletableStatus(order.status)"
              type="button"
              class="btn ic danger"
              :disabled="busyIds.has(order.id)"
              :aria-label="`Delete ${order.orderNo}`"
              @click="emit('remove', order)"
            ><AppIcon name="trash" :size="18" /></button>
          </span>
        </div>
      </article>
      <p v-if="!column.items.length" class="kempty">No orders here</p>
    </section>
  </div>
  <p v-if="hiddenCount" class="boardnote">{{ hiddenCount }} rejected or cancelled {{ hiddenCount === 1 ? 'order is' : 'orders are' }} not on the board. Switch to the table to see them.</p>
</template>
