import { onMounted, onUnmounted } from 'vue';

/** How often an open dashboard asks whether any order changed. */
export const LIVE_CHECK_MS = 5000;

/**
 * Runs `check` every few seconds while the page is visible, and once straight
 * away when the user comes back to the tab. A hidden tab makes no requests.
 *
 * Polling, not a held-open connection: the API runs as serverless functions,
 * which cannot keep a socket open, and one cheap query every few seconds is
 * enough for a production floor.
 */
export function useLiveUpdates(check: () => Promise<void>, intervalMs = LIVE_CHECK_MS) {
  let timer: ReturnType<typeof setInterval> | undefined;

  const visible = () => document.visibilityState === 'visible';
  const tick = () => {
    if (visible()) void check();
  };
  const onVisibility = () => {
    if (visible()) void check();
  };

  onMounted(() => {
    timer = setInterval(tick, intervalMs);
    document.addEventListener('visibilitychange', onVisibility);
  });

  onUnmounted(() => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisibility);
  });
}
