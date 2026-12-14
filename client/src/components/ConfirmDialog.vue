<script setup lang="ts">
import { ORDER_LIMITS, STATUS_LABELS, transitionLabel } from '@shared/orders';
import { computed, ref } from 'vue';
import AppIcon from '@/components/AppIcon.vue';
import { formatNumber } from '@/lib/format';
import { useOverlay } from '@/lib/overlay';
import { useOrdersStore } from '@/stores/orders';
import { useUiStore, type Confirmation } from '@/stores/ui';

/**
 * Asks before a change that ends work or removes it: rejecting or cancelling
 * needs a written reason (kept in the order's history); deleting needs a yes.
 */
const props = defineProps<{ confirmation: Confirmation }>();

const store = useOrdersStore();
const ui = useUiStore();

const reason = ref('');
const reasonError = ref('');
const busy = ref(false);

const order = computed(() => props.confirmation.order);
const isDelete = computed(() => props.confirmation.kind === 'delete');
const verb = computed(() => (props.confirmation.kind === 'status' ? transitionLabel(order.value.status, props.confirmation.to) : 'Delete'));

const close = () => (ui.confirmation = null);
const reasonBox = ref<HTMLTextAreaElement | null>(null);
const cancelButton = ref<HTMLButtonElement | null>(null);
const { onKeydown } = useOverlay(close, () => reasonBox.value ?? cancelButton.value);

async function confirm() {
  const confirmation = props.confirmation;
  if (confirmation.kind === 'delete') {
    busy.value = true;
    const deleted = await store.deleteOrder(confirmation.order);
    busy.value = false;
    if (deleted) {
      if (ui.detailId === confirmation.order.id) ui.detailId = null;
      close();
    }
    return;
  }

  const note = reason.value.trim();
  if (!note) {
    reasonError.value = 'Write a short reason. It is kept in the order history.';
    reasonBox.value?.focus();
    return;
  }
  busy.value = true;
  const updated = await store.changeStatus(confirmation.order, confirmation.to, { note });
  busy.value = false;
  if (updated) close();
}
</script>

<template>
  <div class="dbg" style="z-index: 69" @click="close"></div>
  <div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="cf-h" aria-describedby="cf-d" @keydown="onKeydown">
    <form class="confirm" novalidate @submit.prevent="confirm">
      <h2 id="cf-h">{{ verb }} {{ order.orderNo }}?</h2>
      <p v-if="isDelete" id="cf-d" class="sub">
        {{ order.productName }}, {{ formatNumber(order.quantity) }} units, leaves every list. Its history is kept for the record. This cannot be undone from the dashboard.
      </p>
      <p v-else-if="confirmation.kind === 'status'" id="cf-d" class="sub">
        {{ order.productName }} moves to {{ STATUS_LABELS[confirmation.to] }} and leaves the open work. You can
        {{ confirmation.to === 'cancelled' ? 'restore' : 'reopen' }} it later.
      </p>

      <div v-if="!isDelete" class="field">
        <label for="cf-reason">Reason</label>
        <textarea
          id="cf-reason"
          ref="reasonBox"
          v-model="reason"
          :maxlength="ORDER_LIMITS.noteMax"
          :aria-invalid="!!reasonError"
          aria-describedby="cf-reason-e"
          placeholder="What happened, in a sentence"
          @input="reasonError = ''"
        ></textarea>
        <p v-if="reasonError" id="cf-reason-e" class="err">{{ reasonError }}</p>
      </div>

      <div class="frow">
        <button ref="cancelButton" type="button" class="btn ghost" @click="close">Keep it</button>
        <button type="submit" class="btn danger solid" :disabled="busy">
          <AppIcon :name="isDelete ? 'trash' : 'ban'" />{{ busy ? 'Working…' : verb }}
        </button>
      </div>
    </form>
  </div>
</template>
