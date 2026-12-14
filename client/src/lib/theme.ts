import { readPreference, writePreference } from '@/lib/preferences';

/** Dark is the approved default; light follows the SuDu operations screens. The choice is remembered. */
export type Theme = 'dark' | 'light';

export function savedTheme(): Theme {
  return readPreference('theme') === 'light' ? 'light' : 'dark';
}

/** Sets the theme on <html>, where the stylesheet's token overrides key off it. */
export function applyTheme(theme: Theme, remember = false): void {
  document.documentElement.dataset.theme = theme;
  if (remember) writePreference('theme', theme);
}
