<script setup lang="ts">
import { createOrderSchema, fieldErrors, ORDER_LIMITS, type CreateOrderInput, type Order } from '@shared/orders';
import { computePriority } from '@shared/priority';
import { computed, nextTick, reactive, ref, watch } from 'vue';
import { ApiRequestError } from '@/api/http';
import AppIcon from '@/components/AppIcon.vue';
import { addDays, endOfMonth, formatDate } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import { useOverlay } from '@/lib/overlay';
import { readPreference, writePreference } from '@/lib/preferences';
import { useOrdersStore } from '@/stores/orders';
import { useToastStore } from '@/stores/toasts';
import { useUiStore } from '@/stores/ui';

/**
 * Slide-over form for a new order, or for editing one (`order` given). Field rules
 * come from the shared schema the API also enforces, so the messages match.
 */
const props = defineProps<{ order?: Order }>();

const store = useOrdersStore();
const ui = useUiStore();
const toasts = useToastStore();

const editing = computed(() => props.order !== undefined);
const today = computed(() => store.today);

type Field = keyof CreateOrderInput;
const FIELD_IDS: Record<Field, string> = { productName: 'f-product', quantity: 'f-qty', dueDate: 'f-due' };

const initial = () => ({
  productName: props.order?.productName ?? '',
  quantity: props.order ? String(props.order.quantity) : '',
  dueDate: props.order?.dueDate ?? addDays(today.value, 14),
});
const values = reactive(initial());
const errors = reactive<Record<Field, string>>({ productName: '', quantity: '', dueDate: '' });
const formError = ref('');
const saving = ref(false);
const another = ref(readPreference('another') === 'true');
watch(another, (next) => writePreference('another', String(next)));

const QUICK_QUANTITIES = [100, 500, 1000, 2500, 5000];
const quickDates = computed(() => [
  { label: 'In 3 days', date: addDays(today.value, 3) },
  { label: 'In 1 week', date: addDays(today.value, 7) },
  { label: 'In 2 weeks', date: addDays(today.value, 14) },
  { label: 'End of month', date: endOfMonth(today.value) },
]);
/** Products already on screen, offered as suggestions. */
const knownProducts = computed(() => [...new Set(store.orders.map((order) => order.productName))].sort());

// A number input's v-model yields a number once typed in, and '' when empty.
const quantityText = () => String(values.quantity ?? '').trim();

const payload = () => ({
  productName: values.productName,
  quantity: quantityText() === '' ? Number.NaN : Number(quantityText()),
  dueDate: values.dueDate,
});

/** Field messages from the shared schema. An overdue order may keep its unchanged past due date. */
function validate(): Record<Field, string> {
  const result = createOrderSchema(today.value).safeParse(payload());
  const found = result.success ? {} : fieldErrors(result.error);
  if (editing.value && values.dueDate === props.order?.dueDate && found.dueDate === 'Due date cannot be in the past.') delete found.dueDate;
  return { productName: found.productName ?? '', quantity: found.quantity ?? '', dueDate: found.dueDate ?? '' };
}

const checkField = (field: Field) => (errors[field] = validate()[field]);

const preview = computed(() => {
  const quantity = Number(quantityText());
  if (!quantityText() || !Number.isInteger(quantity) || quantity < 1 || !/^\d{4}-\d{2}-\d{2}$/.test(values.dueDate)) return null;
  return computePriority({ quantity, dueDate: values.dueDate, status: props.order?.status ?? 'pending' }, today.value);
});
const RING = 2 * Math.PI * 38;
const ringColour = computed(() => (!preview.value ? 'var(--line)' : preview.value.band === 'high' ? 'var(--mag)' : preview.value.band === 'medium' ? 'var(--brown)' : 'var(--faint)'));
const BAND_LABELS = { high: 'High', medium: 'Medium', low: 'Low' } as const;

/** In edit mode, only the fields that differ from the saved order. */
const changes = computed(() => {
  if (!props.order) return {};
  const next = payload();
  const diff: Partial<CreateOrderInput> = {};
  if (next.productName.trim() !== props.order.productName) diff.productName = next.productName.trim();
  if (next.quantity !== props.order.quantity) diff.quantity = next.quantity;
  if (next.dueDate !== props.order.dueDate) diff.dueDate = next.dueDate;
  return diff;
});
const unchanged = computed(() => editing.value && Object.keys(changes.value).length === 0);

function close() {
  ui.form = null;
}

function clearForm() {
  Object.assign(values, { productName: '', quantity: '', dueDate: addDays(today.value, 14) });
  Object.assign(errors, { productName: '', quantity: '', dueDate: '' });
  formError.value = '';
}

function showServerError(error: unknown) {
  if (!(error instanceof ApiRequestError)) {
    formError.value = 'Something went wrong. Please try again.';
    return;
  }
  const details = error.errorDetails;
  for (const field of Object.keys(FIELD_IDS) as Field[]) errors[field] = details[field] ?? '';
  formError.value = Object.keys(details).length ? 'The server did not accept these values. Fix the marked fields.' : error.message;
}

async function submit() {
  formError.value = '';
  Object.assign(errors, validate());
  const firstInvalid = (Object.keys(FIELD_IDS) as Field[]).find((field) => errors[field]);
  if (firstInvalid) {
    document.getElementById(FIELD_IDS[firstInvalid])?.focus();
    return;
  }

  saving.value = true;
  try {
    if (props.order) {
      const saved = await store.editOrder(props.order, changes.value);
      toasts.success(`${saved.orderNo} saved.`);
      close();
      return;
    }
    const input = payload();
    const created = await store.createOrder({ ...input, productName: input.productName.trim() });
    const priority = created.priority ? ` with priority ${created.priority.score}` : '';
    toasts.success(`${created.orderNo} created as Pending${priority}.`, { label: 'Open', run: () => void ui.openDetail(created.id) });
    if (another.value) {
      const keepDate = values.dueDate;
      clearForm();
      values.dueDate = keepDate;
      await nextTick();
      document.getElementById(FIELD_IDS.productName)?.focus();
    } else close();
  } catch (error) {
    showServerError(error);
  } finally {
    saving.value = false;
  }
}

const { onKeydown } = useOverlay(close, () => document.getElementById(FIELD_IDS.productName));
</script>

<template>
  <div class="dbg" @click="close"></div>
  <div class="drawer" role="dialog" aria-modal="true" aria-labelledby="form-h" @keydown="onKeydown">
    <form novalidate @submit.prevent="submit">
      <div class="dhead">
        <div>
          <h2 id="form-h">{{ order ? `Edit ${order.orderNo}` : 'New production order' }}</h2>
          <p class="sub small">
            {{ order ? 'Changes are saved as a new version and recorded in the activity.' : 'It starts as Pending. The server assigns the order number.' }}
          </p>
        </div>
        <button type="button" class="x" aria-label="Close" @click="close"><AppIcon name="x" /></button>
      </div>

      <div class="field">
        <label for="f-product">Product name</label>
        <input
          id="f-product"
          v-model="values.productName"
          list="f-products"
          autocomplete="off"
          :maxlength="ORDER_LIMITS.productNameMax + 20"
          placeholder="e.g. Hydraulic valve HV-12"
          :aria-invalid="!!errors.productName"
          aria-describedby="f-product-e"
          @blur="checkField('productName')"
        />
        <datalist id="f-products"><option v-for="name in knownProducts" :key="name" :value="name"></option></datalist>
        <p v-if="errors.productName" id="f-product-e" class="err">{{ errors.productName }}</p>
      </div>

      <div class="field">
        <label for="f-qty">Quantity</label>
        <input
          id="f-qty"
          v-model="values.quantity"
          type="number"
          inputmode="numeric"
          :min="ORDER_LIMITS.quantityMin"
          :max="ORDER_LIMITS.quantityMax"
          step="1"
          placeholder="Units, 1 to 1,000,000"
          :aria-invalid="!!errors.quantity"
          aria-describedby="f-qty-e"
          @blur="checkField('quantity')"
        />
        <div class="qchips" role="group" aria-label="Quick quantities">
          <button
            v-for="quantity in QUICK_QUANTITIES"
            :key="quantity"
            type="button"
            :aria-pressed="Number(quantityText()) === quantity"
            @click="values.quantity = String(quantity); errors.quantity = ''"
          >{{ formatNumber(quantity) }}</button>
        </div>
        <p v-if="errors.quantity" id="f-qty-e" class="err">{{ errors.quantity }}</p>
      </div>

      <div class="field">
        <label for="f-due">Due date</label>
        <input
          id="f-due"
          v-model="values.dueDate"
          type="date"
          :min="order && order.dueDate < today ? order.dueDate : today"
          :aria-invalid="!!errors.dueDate"
          aria-describedby="f-due-e f-due-h"
          @blur="checkField('dueDate')"
        />
        <div class="qchips" role="group" aria-label="Quick due dates">
          <button
            v-for="quick in quickDates"
            :key="quick.label"
            type="button"
            :aria-pressed="values.dueDate === quick.date"
            @click="values.dueDate = quick.date; errors.dueDate = ''"
          >{{ quick.label }}</button>
        </div>
        <p v-if="order && order.dueDate < today" id="f-due-h" class="hint">Currently due {{ formatDate(order.dueDate) }}, which has passed. You can keep it or move it to today or later.</p>
        <p v-if="errors.dueDate" id="f-due-e" class="err">{{ errors.dueDate }}</p>
      </div>

      <div class="gauge" aria-live="polite">
        <svg width="88" height="88" viewBox="0 0 96 96" aria-hidden="true">
          <circle cx="48" cy="48" r="38" fill="none" stroke="var(--line)" stroke-width="9" />
          <circle
            cx="48"
            cy="48"
            r="38"
            fill="none"
            :stroke="ringColour"
            stroke-width="9"
            stroke-linecap="round"
            :stroke-dasharray="RING"
            :stroke-dashoffset="RING * (1 - (preview?.score ?? 0) / 100)"
            transform="rotate(-90 48 48)"
            style="transition: stroke-dashoffset 0.35s"
          />
          <text x="48" y="55" text-anchor="middle" font-size="22" font-weight="700" fill="currentColor">{{ preview ? preview.score : '–' }}</text>
        </svg>
        <div>
          <template v-if="preview">
            <p class="gv">{{ BAND_LABELS[preview.band] }} priority</p>
            <ul><li v-for="reason in preview.reasons" :key="reason">{{ reason }}</li></ul>
          </template>
          <p v-else class="muted small">Enter a quantity and due date to see the priority this order will get. Larger and sooner orders rank higher.</p>
        </div>
      </div>

      <label v-if="!order" class="check"><input v-model="another" type="checkbox" /> Keep this panel open to add another</label>
      <p v-if="formError" class="err" role="alert">{{ formError }}</p>

      <div class="frow">
        <button type="submit" class="btn primary" :disabled="saving || unchanged">
          <AppIcon :name="order ? 'check' : 'plus'" />{{ saving ? (order ? 'Saving…' : 'Creating…') : order ? 'Save changes' : 'Create order' }}
        </button>
        <button v-if="!order" type="button" class="btn" @click="clearForm">Clear</button>
        <button type="button" class="btn ghost" @click="close">Cancel</button>
      </div>
    </form>
  </div>
</template>
