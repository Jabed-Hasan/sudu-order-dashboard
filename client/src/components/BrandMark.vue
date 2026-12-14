<script setup lang="ts">
withDefaults(defineProps<{ size?: number }>(), { size: 34 });
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 38 38" aria-hidden="true" focusable="false">
    <rect width="38" height="38" rx="11" fill="#3ee39e" />
    <path d="M9 27V16l6.5 4.2V16l6.5 4.2V16L29 20.2V27z" fill="#032116" />
    <rect x="24.5" y="8" width="4.5" height="9" rx="1.2" fill="#032116" opacity=".55" />
  </svg>
</template>
