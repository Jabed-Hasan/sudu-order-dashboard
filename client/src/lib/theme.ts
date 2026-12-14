import { readPreference, writePreference } from '@/lib/preferences';

/** Light (after the SuDu operations screens) is the default; dark is a choice, remembered between visits. */
export type Theme = 'light' | 'dark';

export function savedTheme(): Theme {
  return readPreference('theme') === 'dark' ? 'dark' : 'light';
}

/** Sets the theme on <html>, where the stylesheet's dark token overrides key off it. */
export function applyTheme(theme: Theme, remember = false): void {
  document.documentElement.dataset.theme = theme;
  if (remember) writePreference('theme', theme);
}
