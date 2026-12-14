<script setup lang="ts">
/** Stroke icons drawn from one path each, so they inherit colour and size from the text around them. */
const PATHS = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3',
  plus: 'M12 5v14M5 12h14',
  play: 'M8 5.5v13l10-6.5z',
  pause: 'M9 5v14M15 5v14',
  check: 'M5 12.5l4.5 4.5L19 7',
  undo: 'M4 10h11a5 5 0 0 1 0 10H9M4 10l4-4M4 10l4 4',
  board: 'M4 4h4v16H4zM10 4h4v11h-4zM16 4h4v14h-4z',
  table: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14',
  x: 'M6 6l12 12M18 6L6 18',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  key: 'M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  box: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  alert: 'M12 4l9 16H3zM12 10v4M12 17h.01',
  out: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  rows: 'M4 6h16M4 12h16M4 18h16',
  dense: 'M4 5h16M4 9h16M4 13h16M4 17h16',
  filter: 'M4 5h16l-6 8v6l-4-2v-4z',
  bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
  flask: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7.5 14h9',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v6M14 11v6',
  ban: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM6.3 6.3l11.4 11.4',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
  moon: 'M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z',
  panel: 'M4 4h16v16H4zM9 4v16',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  layers: 'M12 4l9 5-9 5-9-5zM3 14l9 5 9-5',
} as const;

export type IconName = keyof typeof PATHS;

withDefaults(defineProps<{ name: IconName; size?: number }>(), { size: 18 });
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path :d="PATHS[name]" />
  </svg>
</template>
