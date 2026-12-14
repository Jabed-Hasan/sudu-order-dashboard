import { defineStore } from 'pinia';
import { ref } from 'vue';

export interface Toast {
  id: number;
  message: string;
  bad: boolean;
  /** An optional follow-up, such as Undo or Open. */
  action?: { label: string; run: () => void | Promise<void> };
}

const VISIBLE_MS = 6500;

/** Short confirmations and failures, announced to screen readers by ToastStack. */
export const useToastStore = defineStore('toasts', () => {
  const toasts = ref<Toast[]>([]);
  let nextId = 1;

  function dismiss(id: number) {
    toasts.value = toasts.value.filter((toast) => toast.id !== id);
  }

  function show(message: string, options: { bad?: boolean; action?: Toast['action'] } = {}) {
    const id = nextId++;
    toasts.value = [...toasts.value.slice(-2), { id, message, bad: options.bad ?? false, action: options.action }];
    setTimeout(() => dismiss(id), VISIBLE_MS);
  }

  return {
    toasts,
    dismiss,
    success: (message: string, action?: Toast['action']) => show(message, { action }),
    error: (message: string) => show(message, { bad: true }),
  };
});
