/**
 * Small, non-sensitive UI preferences (layout, density) kept between visits.
 * Storage can be unavailable (private browsing, blocked cookies); then the defaults simply apply.
 */
const PREFIX = 'production-orders.';

export function readPreference(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

export function writePreference(key: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    // Not stored; the preference lasts until the page closes.
  }
}
