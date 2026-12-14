import { nextTick, onBeforeUnmount, onMounted } from 'vue';

const FOCUSABLE = 'button, input, select, textarea, [href], summary, [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard behaviour shared by every drawer and dialog: focus moves in when it
 * opens, Tab stays inside, Escape closes, and focus returns to whatever opened it.
 */
export function useOverlay(close: () => void, initialFocus: () => HTMLElement | null | undefined) {
  const opener = document.activeElement as HTMLElement | null;

  onMounted(() => nextTick(() => initialFocus()?.focus()));
  onBeforeUnmount(() => {
    if (opener && document.body.contains(opener)) nextTick(() => opener.focus());
  });

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const container = event.currentTarget as HTMLElement;
    const items = [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (element) => !(element as HTMLButtonElement).disabled && element.offsetParent !== null,
    );
    if (!items.length) return;
    const first = items[0]!;
    const last = items[items.length - 1]!;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return { onKeydown };
}
