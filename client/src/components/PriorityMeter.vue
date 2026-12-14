<script setup lang="ts">
import type { Priority } from '@shared/orders';

/** `compact` drops the bar, for narrow places such as board cards; the score and band still show. */
defineProps<{ priority: Priority | null; compact?: boolean }>();

const BAND_LABELS = { high: 'High', medium: 'Medium', low: 'Low' } as const;
</script>

<template>
  <span v-if="!priority" class="prio" aria-label="No priority: the order is closed">—</span>
  <span
    v-else
    class="prio"
    :class="[priority.band, { compact }]"
    :title="priority.reasons.join('\n')"
    :aria-label="`Priority ${priority.score}, ${BAND_LABELS[priority.band]}`"
  >
    <span class="pb" aria-hidden="true"><i :style="{ width: `${priority.score}%` }"></i></span>
    <b aria-hidden="true">{{ priority.score }}</b><span aria-hidden="true">{{ BAND_LABELS[priority.band] }}</span>
  </span>
</template>
