<script setup lang="ts">
import { STATUS_LABELS, type OrderStatus } from '@shared/orders';

defineProps<{ status: OrderStatus }>();
</script>

<template>
  <span class="badge" :class="status">{{ STATUS_LABELS[status] }}</span>
</template>
