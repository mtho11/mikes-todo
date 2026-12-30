import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import type { DateStr, Task } from '../db/schema';

export const toStr = (d: Date): DateStr => format(d, 'yyyy-MM-dd');
export const fromStr = (s: DateStr) => parseISO(s);
export const todayStr = () => toStr(new Date());
export const plusDays = (s: DateStr, n: number) => toStr(addDays(fromStr(s), n));
export const daysBetween = (from: DateStr, to: DateStr) => differenceInCalendarDays(fromStr(to), fromStr(from));

export function dayLabel(date: DateStr, today: DateStr): string {
  const diff = daysBetween(today, date);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return format(fromStr(date), 'EEEE');
  return format(fromStr(date), date.slice(0, 4) === today.slice(0, 4) ? 'MMM d' : 'MMM d, yyyy');
}

export function deadlineLabel(deadline: DateStr, today: DateStr): string {
  const diff = daysBetween(today, deadline);
  if (diff === 0) return 'today';
  if (diff > 0) return diff > 30 ? dayLabel(deadline, today) : `${diff} day${diff === 1 ? '' : 's'} left`;
  return `${-diff} day${diff === -1 ? '' : 's'} ago`;
}

/** The last day of a to-do's date range, or null when it has a single date or none. */
export function endOf(t: Pick<Task, 'startDate' | 'endDate'>): DateStr | null {
  return t.startDate && t.endDate && t.endDate > t.startDate ? t.endDate : null;
}

const shortDate = (date: DateStr, today: DateStr) =>
  format(fromStr(date), date.slice(0, 4) === today.slice(0, 4) ? 'MMM d' : 'MMM d, yyyy');

export const spanLabel = (start: DateStr, end: DateStr, today: DateStr) =>
  `${shortDate(start, today)} – ${shortDate(end, today)}`;
