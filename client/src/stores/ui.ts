import type { Order, OrderStatus } from '@shared/orders';
import { defineStore } from 'pinia';
import { ref } from 'vue';

/** A question that needs an answer before a change is sent: a reason, or a delete confirmation. */
export type Confirmation = { kind: 'status'; order: Order; to: OrderStatus } | { kind: 'delete'; order: Order };

/** Which drawers and dialogs are open. Only one of each kind at a time. */
export const useUiStore = defineStore('ui', () => {
  /** `null` closed; otherwise create a new order, or edit the given one. */
  const form = ref<{ mode: 'create' } | { mode: 'edit'; order: Order } | null>(null);
  const detailId = ref<number | null>(null);
  const confirmation = ref<Confirmation | null>(null);
  const palette = ref(false);
  const shortcuts = ref(false);

  const anyOpen = () => form.value !== null || detailId.value !== null || confirmation.value !== null || palette.value || shortcuts.value;

  function closeAll() {
    form.value = null;
    detailId.value = null;
    confirmation.value = null;
    palette.value = false;
    shortcuts.value = false;
  }

  return {
    form,
    detailId,
    confirmation,
    palette,
    shortcuts,
    anyOpen,
    closeAll,
    openCreate: () => (form.value = { mode: 'create' }),
    openEdit: (order: Order) => (form.value = { mode: 'edit', order }),
    openDetail: (id: number) => (detailId.value = id),
  };
});
