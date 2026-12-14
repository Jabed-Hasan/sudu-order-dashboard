<script setup lang="ts">
import { useToastStore, type Toast } from '@/stores/toasts';

const toasts = useToastStore();

async function run(toast: Toast) {
  toasts.dismiss(toast.id);
  await toast.action?.run();
}
</script>

<template>
  <div class="toasts" role="status" aria-live="polite">
    <div v-for="toast in toasts.toasts" :key="toast.id" class="toast" :class="{ bad: toast.bad }">
      <span>{{ toast.message }}</span>
      <button v-if="toast.action" type="button" class="btn sm" @click="run(toast)">{{ toast.action.label }}</button>
    </div>
  </div>
</template>
