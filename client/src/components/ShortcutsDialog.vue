<script setup lang="ts">
import { ref } from 'vue';
import AppIcon from '@/components/AppIcon.vue';
import { MOD_KEY } from '@/lib/keys';
import { useOverlay } from '@/lib/overlay';
import { useUiStore } from '@/stores/ui';

const ui = useUiStore();
const close = () => (ui.shortcuts = false);
const closeButton = ref<HTMLButtonElement | null>(null);
const { onKeydown } = useOverlay(close, () => closeButton.value);
</script>

<template>
  <div class="dbg" @click="close"></div>
  <div class="modal" role="dialog" aria-modal="true" aria-labelledby="keys-h" @keydown="onKeydown">
    <div class="dhead" style="padding: 18px 22px 0; margin: 0">
      <h2 id="keys-h">Keyboard shortcuts</h2>
      <button ref="closeButton" type="button" class="x" aria-label="Close" @click="close"><AppIcon name="x" /></button>
    </div>
    <div class="keys">
      <kbd>{{ MOD_KEY }} K</kbd><span>Search orders or run a command</span>
      <kbd>/</kbd><span>Jump to the search box</span>
      <kbd>N</kbd><span>New production order</span>
      <kbd>V</kbd><span>Switch between table and board</span>
      <kbd>[</kbd><span>Expand or collapse the sidebar</span>
      <kbd>Esc</kbd><span>Close a panel or dialog</span>
      <kbd>?</kbd><span>Show this list</span>
      <kbd>Tab</kbd><span>Every control, row and card is reachable by keyboard; Enter or Space activates it</span>
    </div>
  </div>
</template>
