<script setup lang="ts">
import { computed } from 'vue';
import AppIcon, { type IconName } from '@/components/AppIcon.vue';
import BrandMark from '@/components/BrandMark.vue';
import { formatNumber } from '@/lib/format';
import { useAuthStore } from '@/stores/auth';
import { SAVED_VIEWS, useOrdersStore, type SavedView } from '@/stores/orders';
import { useUiStore } from '@/stores/ui';

/**
 * The side navigation. Expanded, it shows labels and the saved views with
 * their counts; collapsed, it is an icon rail with a label on hover. The
 * choice is remembered (see the ui store).
 */
const auth = useAuthStore();
const store = useOrdersStore();
const ui = useUiStore();

const emit = defineEmits<{ home: [] }>();

const VIEW_ICONS: Record<SavedView, IconName> = {
  all: 'list',
  open: 'box',
  urgent: 'bolt',
  week: 'cal',
  overdue: 'alert',
  large: 'layers',
};

const views = computed(() =>
  SAVED_VIEWS.map((view) => {
    const count = store.summary ? view.count(store.summary) : null;
    return {
      id: view.id,
      label: view.label,
      icon: VIEW_ICONS[view.id],
      count: count === null ? '' : formatNumber(count),
      alert: Boolean(view.alert && count),
      active: store.query.view === view.id && !store.query.day,
    };
  }),
);

function openView(id: SavedView) {
  if (store.query.view !== id) store.setView(id);
  document.getElementById('orders')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
</script>

<template>
  <nav class="rail" :class="{ wide: ui.sidebar === 'expanded' }" aria-label="Sections">
    <span class="logo">
      <BrandMark />
      <span class="lbl"><b>Production orders</b><small>Plant dashboard</small></span>
    </span>

    <a href="#main" aria-current="page" aria-label="Dashboard" @click.prevent="emit('home')">
      <AppIcon name="home" :size="20" /><span class="lbl">Dashboard</span><span class="tip" aria-hidden="true">Dashboard</span>
    </a>

    <template v-if="auth.isSignedIn">
      <p class="sect">Saved views</p>
      <button
        v-for="view in views"
        :key="view.id"
        type="button"
        class="navi"
        :class="{ alert: view.alert }"
        :aria-pressed="view.active"
        :aria-label="view.count ? `${view.label}, ${view.count}` : view.label"
        @click="openView(view.id)"
      >
        <AppIcon :name="view.icon" :size="19" /><span class="lbl">{{ view.label }}</span><span class="cnt">{{ view.count }}</span>
        <span class="tip" aria-hidden="true">{{ view.label }}<template v-if="view.count"> · {{ view.count }}</template></span>
      </button>

      <button v-if="auth.canWrite" type="button" class="navi new" aria-label="New order" @click="ui.openCreate()">
        <AppIcon name="plus" :size="19" /><span class="lbl">New order</span><kbd class="lbl">N</kbd><span class="tip" aria-hidden="true">New order</span>
      </button>
    </template>

    <span class="sp"></span>

    <a v-if="auth.isSignedIn" href="#" aria-label="Keyboard shortcuts" @click.prevent="ui.shortcuts = true">
      <AppIcon name="key" :size="20" /><span class="lbl">Shortcuts</span><kbd class="lbl">?</kbd><span class="tip" aria-hidden="true">Shortcuts</span>
    </a>
    <button
      type="button"
      class="navi"
      :aria-label="ui.sidebar === 'expanded' ? 'Collapse sidebar' : 'Expand sidebar'"
      :aria-expanded="ui.sidebar === 'expanded'"
      @click="ui.toggleSidebar()"
    >
      <AppIcon name="panel" :size="19" /><span class="lbl">Collapse sidebar</span><kbd class="lbl">[</kbd>
      <span class="tip" aria-hidden="true">Expand sidebar</span>
    </button>
  </nav>
</template>
