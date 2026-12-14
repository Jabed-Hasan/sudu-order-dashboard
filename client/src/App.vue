<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import AppIcon from '@/components/AppIcon.vue';
import BrandMark from '@/components/BrandMark.vue';
import CommandPalette from '@/components/CommandPalette.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import OrderDetailDrawer from '@/components/OrderDetailDrawer.vue';
import OrderFormDrawer from '@/components/OrderFormDrawer.vue';
import ShortcutsDialog from '@/components/ShortcutsDialog.vue';
import ToastStack from '@/components/ToastStack.vue';
import { initials } from '@/lib/format';
import { isTyping, MOD_KEY } from '@/lib/keys';
import { applyTheme, savedTheme, type Theme } from '@/lib/theme';
import { useAuthStore } from '@/stores/auth';
import { useOrdersStore } from '@/stores/orders';
import { useUiStore } from '@/stores/ui';
import DashboardView from '@/views/DashboardView.vue';
import LoginView from '@/views/LoginView.vue';

/**
 * The app frame: icon rail, header and the overlays. There is one screen, so the
 * session decides between sign-in and the dashboard; a router would add weight without value.
 */
const auth = useAuthStore();
const ui = useUiStore();
const store = useOrdersStore();

const ROLE_LABELS = { manager: 'Manager', planner: 'Planner', viewer: 'Viewer' } as const;

const now = ref(Date.now());
const minutesLeft = computed(() => Math.max(0, Math.round((auth.expiresAt - now.value) / 60_000)));

function signOut() {
  ui.closeAll();
  auth.logout('You signed out.');
}

const theme = ref<Theme>(savedTheme());
function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark';
  applyTheme(theme.value, true);
}

function openPalette() {
  ui.palette = true;
}

function focusMain() {
  document.getElementById('main')?.focus();
}

/** Global shortcuts. Single keys are ignored while typing or while a panel is open. */
function onKeydown(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    if (!auth.isSignedIn) return;
    event.preventDefault();
    ui.palette = !ui.palette;
    return;
  }
  if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target) || ui.anyOpen() || !auth.isSignedIn) return;
  if (event.key === '?') {
    event.preventDefault();
    ui.shortcuts = true;
  } else if (event.key === '/') {
    event.preventDefault();
    document.getElementById('q')?.focus();
  } else if (event.key.toLowerCase() === 'n' && auth.canWrite) {
    event.preventDefault();
    ui.openCreate();
  } else if (event.key.toLowerCase() === 'v') {
    event.preventDefault();
    store.layout = store.layout === 'board' ? 'table' : 'board';
  }
}

let tick: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  document.addEventListener('keydown', onKeydown);
  tick = setInterval(() => (now.value = Date.now()), 30_000);
});
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown);
  clearInterval(tick);
});
</script>

<template>
  <a class="skip" href="#main" @click.prevent="focusMain">Skip to main content</a>
  <div class="frame">
    <nav class="rail" aria-label="Sections">
      <span class="logo"><BrandMark /></span>
      <a href="#main" aria-current="page" aria-label="Dashboard" @click.prevent="focusMain">
        <AppIcon name="home" :size="21" /><span class="tip" aria-hidden="true">Dashboard</span>
      </a>
      <span class="sp"></span>
      <a v-if="auth.isSignedIn" href="#" aria-label="Keyboard shortcuts" @click.prevent="ui.shortcuts = true">
        <AppIcon name="key" :size="21" /><span class="tip" aria-hidden="true">Shortcuts</span>
      </a>
    </nav>

    <div class="shell">
      <header class="top">
        <div class="top-in">
          <div class="brand">
            <BrandMark :size="30" />
            <span><b>Production orders</b><small>Plant dashboard</small></span>
          </div>
          <nav class="tabs" aria-label="Pages">
            <a href="#main" aria-current="page" @click.prevent="focusMain">Dashboard</a>
          </nav>
          <button
            type="button"
            class="iconbtn"
            :aria-label="theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
            :title="theme === 'dark' ? 'Light theme' : 'Dark theme'"
            @click="toggleTheme"
          ><AppIcon :name="theme === 'dark' ? 'sun' : 'moon'" /></button>
          <template v-if="auth.isSignedIn && auth.user">
            <button type="button" class="cmdk" aria-label="Search or run a command" @click="openPalette">
              <AppIcon name="search" :size="16" /><span>Search or jump to…</span><kbd>{{ MOD_KEY }} K</kbd>
            </button>
            <div class="who">
              <span class="avatar" aria-hidden="true">{{ initials(auth.user.name) }}</span>
              <span class="who-t">
                <b>{{ auth.user.name }}</b>
                <small>{{ ROLE_LABELS[auth.user.role] }} · session {{ minutesLeft }} min left</small>
              </span>
              <button type="button" class="iconbtn" aria-label="Sign out" title="Sign out" @click="signOut"><AppIcon name="out" /></button>
            </div>
          </template>
        </div>
      </header>

      <main id="main" tabindex="-1">
        <DashboardView v-if="auth.isSignedIn" />
        <LoginView v-else />
      </main>
    </div>
  </div>

  <template v-if="auth.isSignedIn">
    <OrderFormDrawer v-if="ui.form" :key="ui.form.mode === 'edit' ? `edit-${ui.form.order.id}` : 'create'" :order="ui.form.mode === 'edit' ? ui.form.order : undefined" />
    <OrderDetailDrawer v-if="ui.detailId !== null && !ui.form" :order-id="ui.detailId" />
    <ConfirmDialog v-if="ui.confirmation" :confirmation="ui.confirmation" />
    <CommandPalette v-if="ui.palette" />
    <ShortcutsDialog v-if="ui.shortcuts" />
  </template>
  <ToastStack />
</template>
