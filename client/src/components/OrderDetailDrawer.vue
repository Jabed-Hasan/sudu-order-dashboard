<script setup lang="ts">
import {
  EDITABLE_FIELDS,
  FIELD_LABELS,
  isDeletableStatus,
  isOpenStatus,
  STATUS_LABELS,
  statusAction,
  type EditableField,
  type OrderDetail,
  type OrderEvent,
  type OrderStatus,
} from '@shared/orders';
import { computed, ref, watch } from 'vue';
import { ApiRequestError } from '@/api/http';
import { ordersApi } from '@/api/orders.api';
import AppIcon, { type IconName } from '@/components/AppIcon.vue';
import StatusBadge from '@/components/StatusBadge.vue';
import { describeDue, formatDate, formatStamp } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import { useOverlay } from '@/lib/overlay';
import { actionIcon, actionsFor } from '@/lib/statusActions';
import { useAuthStore } from '@/stores/auth';
import { useOrdersStore } from '@/stores/orders';
import { useUiStore } from '@/stores/ui';

const props = defineProps<{ orderId: number }>();

const auth = useAuthStore();
const store = useOrdersStore();
const ui = useUiStore();

const order = ref<OrderDetail | null>(null);
const loadError = ref('');

async function load() {
  const id = props.orderId;
  try {
    const { data } = await ordersApi.get(id);
    if (props.orderId !== id) return;
    order.value = data;
    loadError.value = '';
  } catch (error) {
    if (props.orderId !== id) return;
    order.value = null;
    loadError.value = error instanceof ApiRequestError ? error.message : 'Could not load this order.';
  }
}
watch(() => [props.orderId, store.revision], load, { immediate: true });

const close = () => (ui.detailId = null);
const closeButton = ref<HTMLButtonElement | null>(null);
const { onKeydown } = useOverlay(close, () => closeButton.value);

/** The main path through production. Hold, reject and cancel are shown as a note beside it. */
const PATH = ['pending', 'in_progress', 'quality_check', 'completed'] as const satisfies readonly OrderStatus[];

const lastMove = computed(() => [...(order.value?.events ?? [])].reverse().find((event) => event.kind === 'status_changed'));

const steps = computed(() => {
  if (!order.value) return [];
  const status = order.value.status;
  // Off the main path, show progress up to where the order left it.
  const position = (PATH as readonly OrderStatus[]).includes(status) ? status : (lastMove.value?.fromStatus ?? 'pending');
  const reached = PATH.indexOf(position as (typeof PATH)[number]);
  const onPath = position === status;
  return PATH.map((step, index) => ({
    step,
    label: STATUS_LABELS[step],
    cls: index < reached || (index === reached && (step === 'completed' || !onPath)) ? 'done' : index === reached ? 'cur' : '',
  }));
});

const offPathNote = computed(() => {
  const status = order.value?.status;
  if (!status || !['on_hold', 'rejected', 'cancelled'].includes(status)) return null;
  return { status: STATUS_LABELS[status], reason: lastMove.value?.note ?? null };
});

const actions = computed(() => (order.value && auth.canWrite ? actionsFor(order.value.status) : []));
const canEdit = computed(() => !!order.value && auth.canWrite && isOpenStatus(order.value.status));
const canDelete = computed(() => !!order.value && auth.canDelete && isDeletableStatus(order.value.status));

function runAction(to: OrderStatus) {
  if (!order.value) return;
  if (statusAction(order.value.status, to)?.kind === 'stop') ui.confirmation = { kind: 'status', order: order.value, to };
  else void store.changeStatus(order.value, to);
}

const BAND_LABELS = { high: 'High', medium: 'Medium', low: 'Low' } as const;

const PAST_TENSE: Record<string, string> = {
  Start: 'Started',
  Hold: 'Put on hold',
  'Send to QC': 'Sent to quality check',
  'Pass QC': 'Passed quality check',
  Rework: 'Sent back for rework',
  Reject: 'Rejected',
  'Cancel order': 'Cancelled',
  Resume: 'Resumed',
  'Back to queue': 'Moved back to the queue',
  Reopen: 'Reopened',
  Restore: 'Restored',
};

function describeEvent(event: OrderEvent): { title: string; icon: IconName } {
  if (event.kind === 'created') return { title: 'Created as Pending', icon: 'plus' };
  if (event.kind === 'updated') return { title: 'Details edited', icon: 'edit' };
  if (event.kind === 'deleted') return { title: 'Deleted', icon: 'trash' };
  const action = event.fromStatus ? statusAction(event.fromStatus, event.toStatus) : undefined;
  return action
    ? { title: PAST_TENSE[action.label] ?? STATUS_LABELS[event.toStatus], icon: actionIcon(action) }
    : { title: `Moved to ${STATUS_LABELS[event.toStatus]}`, icon: 'right' };
}

const showValue = (field: EditableField, value: string | number) =>
  field === 'quantity' ? formatNumber(Number(value)) : field === 'dueDate' ? formatDate(String(value)) : String(value);

const changeLines = (event: OrderEvent) =>
  EDITABLE_FIELDS.filter((field) => event.changes?.[field]).map((field) => ({
    label: FIELD_LABELS[field],
    from: showValue(field, event.changes![field]!.from),
    to: showValue(field, event.changes![field]!.to),
  }));

const dueText = computed(() => {
  if (!order.value) return '';
  if (isOpenStatus(order.value.status)) return describeDue(order.value.dueDate, store.today);
  return order.value.completedOn ? `completed ${formatDate(order.value.completedOn)}` : 'closed';
});
</script>

<template>
  <div class="dbg" @click="close"></div>
  <aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="dt-h" @keydown="onKeydown">
    <div class="dhead">
      <div>
        <p class="mono muted">{{ order ? order.orderNo : 'Loading…' }}</p>
        <h2 id="dt-h">{{ order ? order.productName : 'Order' }}</h2>
      </div>
      <button ref="closeButton" type="button" class="x" aria-label="Close order details" @click="close"><AppIcon name="x" /></button>
    </div>

    <p v-if="loadError" class="alert" role="alert">{{ loadError }}</p>

    <template v-if="order">
      <ol class="stepper" aria-label="Progress">
        <li v-for="step in steps" :key="step.step" :class="step.cls" :aria-current="step.cls === 'cur' ? 'step' : undefined">{{ step.label }}</li>
      </ol>
      <p v-if="offPathNote" class="stepnote">
        <b>{{ offPathNote.status }}.</b> {{ offPathNote.reason ?? 'No reason was recorded.' }}
      </p>

      <div v-if="actions.length" class="dacts">
        <button
          v-for="action in actions"
          :key="action.to"
          type="button"
          class="btn"
          :class="{ dark: action.kind === 'advance', danger: action.kind === 'stop' }"
          :disabled="store.busyIds.has(order.id)"
          @click="runAction(action.to)"
        >
          <AppIcon :name="action.icon" />{{ action.label }}
        </button>
      </div>

      <dl class="facts">
        <div><dt>Status</dt><dd><StatusBadge :status="order.status" /></dd></div>
        <div><dt>Quantity</dt><dd>{{ formatNumber(order.quantity) }} units</dd></div>
        <div><dt>Due date</dt><dd>{{ formatDate(order.dueDate) }} <span class="rel" :class="{ late: order.overdue }">{{ dueText }}</span></dd></div>
        <div><dt>Created</dt><dd>{{ formatStamp(order.createdAt) }}<span v-if="order.createdBy" class="rel">by {{ order.createdBy }}</span></dd></div>
        <div><dt>Last changed</dt><dd>{{ formatStamp(order.updatedAt) }}</dd></div>
        <div><dt>Version</dt><dd>{{ order.version }} <span class="rel">sent with each change</span></dd></div>
      </dl>

      <div v-if="canEdit || canDelete" class="dsplit">
        <button v-if="canEdit" type="button" class="btn" @click="ui.openEdit(order)"><AppIcon name="edit" />Edit details</button>
        <span class="sp"></span>
        <button v-if="canDelete" type="button" class="btn danger" @click="ui.confirmation = { kind: 'delete', order }"><AppIcon name="trash" />Delete</button>
      </div>
      <p v-else-if="auth.canWrite" class="lockhint">
        {{ STATUS_LABELS[order.status] }} orders are locked. {{ order.status === 'cancelled' || order.status === 'rejected' ? 'Restore or reopen it' : 'Reopen it' }} to edit the details.
      </p>
      <p v-if="auth.canDelete && !canDelete && isOpenStatus(order.status)" class="lockhint">
        Work already in production cannot be deleted. Cancel it instead, which keeps its history.
      </p>

      <section class="dsec" aria-labelledby="pr-h">
        <h3 id="pr-h">{{ order.priority ? `Priority ${order.priority.score}, ${BAND_LABELS[order.priority.band]}` : 'No priority score' }}</h3>
        <template v-if="order.priority">
          <div class="split" aria-hidden="true">
            <i class="u" :style="{ width: `${order.priority.urgencyPoints}%` }"></i><i class="v" :style="{ width: `${order.priority.volumePoints}%` }"></i>
          </div>
          <ul class="why">
            <li><i style="background: var(--mag)"></i>{{ order.priority.reasons[0] }}</li>
            <li><i style="background: var(--brown)"></i>{{ order.priority.reasons[1] }}</li>
          </ul>
          <p class="hint">A transparent rule, not a trained model. It recalculates every day as the due date gets closer.</p>
        </template>
        <p v-else class="muted">Closed orders drop out of the priority ranking.</p>
      </section>

      <section class="dsec" aria-labelledby="ac-h">
        <h3 id="ac-h">Activity</h3>
        <ol class="tl">
          <li v-for="event in order.events" :key="event.id">
            <span class="tdot"><AppIcon :name="describeEvent(event).icon" :size="13" /></span>
            <div>
              <b>{{ describeEvent(event).title }}</b>
              <small>{{ event.actor ?? 'Former user' }} · {{ formatStamp(event.at) }}</small>
              <span v-for="line in changeLines(event)" :key="line.label" class="chg">{{ line.label }}: <s>{{ line.from }}</s> → {{ line.to }}</span>
              <span v-if="event.note" class="nt">{{ event.note }}</span>
            </div>
          </li>
        </ol>
      </section>
    </template>

    <div v-else-if="!loadError" aria-hidden="true">
      <span class="sk" style="width: 60%; height: 18px; margin-bottom: 14px"></span>
      <span class="sk" style="height: 60px; margin-bottom: 14px"></span>
      <span class="sk" style="height: 120px"></span>
    </div>
  </aside>
</template>
