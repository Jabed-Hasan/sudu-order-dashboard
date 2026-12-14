<script setup lang="ts">
import { canTransition, STATUS_ACTIONS, STATUS_LABELS, type Order, type OrderStatus } from '@shared/orders';
import { computed, ref } from 'vue';
import AppIcon from '@/components/AppIcon.vue';
import PriorityMeter from '@/components/PriorityMeter.vue';
import { describeDue } from '@/lib/dates';
import { formatNumber, highlight } from '@/lib/format';
import { quickActionsFor } from '@/lib/statusActions';

const props = defineProps<{
  orders: Order[];
  canWrite: boolean;
  busyIds: Set<number>;
  searchTerm: string;
  today: string;
}>();

const emit = defineEmits<{
  open: [order: Order];
  status: [order: Order, to: OrderStatus];
}>();

/** The stages work moves through. Rejected and cancelled orders are closed and stay in the table. */
const COLUMNS = ['pending', 'in_progress', 'on_hold', 'quality_check', 'completed'] as const satisfies readonly OrderStatus[];

const columns = computed(() =>
  COLUMNS.map((status) => {
    const items = props.orders.filter((order) => order.status === status);
    return { status, label: STATUS_LABELS[status], items, units: items.reduce((sum, order) => sum + order.quantity, 0) };
  }),
);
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
  <div class="board">
    <section
      v-for="column in columns"
      :key="column.status"
      class="col"
      :class="{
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
        <span class="dot" :class="column.status"></span>
        <h3 :id="`col-${column.status}`">{{ column.label }}</h3>
        <span class="cnt">{{ column.items.length }}</span>
        <span class="units">{{ formatNumber(column.units) }} units</span>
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
          <PriorityMeter :priority="order.priority" compact />
        </div>
        <p class="kp">
          <span v-for="(part, i) in highlight(order.productName, searchTerm)" :key="i" :class="{ mk: part.match }">{{ part.text }}</span>
        </p>
        <div class="km">
          <span>{{ formatNumber(order.quantity) }} units</span>
          <span :class="{ lt: order.overdue }">{{ order.status === 'completed' ? 'Done' : describeDue(order.dueDate, today) }}</span>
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
        </div>
      </article>
      <p v-if="!column.items.length" class="kempty">No orders here</p>
    </section>
  </div>
  <p v-if="hiddenCount" class="boardnote">{{ hiddenCount }} rejected or cancelled {{ hiddenCount === 1 ? 'order is' : 'orders are' }} not on the board. Switch to the table to see them.</p>
</template>
