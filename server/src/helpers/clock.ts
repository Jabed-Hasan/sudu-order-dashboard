import { todayIn } from '../../../shared/dates.js';
import config from '../config/index.js';

let fixedDate: string | null = null;

/**
 * "What day is it at the plant?" All business rules ask this instead of reading
 * the system clock, so tests can pin the date and the plant's time zone is honoured.
 */
export const clock = {
  today(): string {
    return fixedDate ?? todayIn(config.plantTimeZone);
  },
  /** Test seam: pin "today" to a date, or pass null to return to the real clock. */
  setFixedDate(date: string | null): void {
    fixedDate = date;
  },
};
