import { addMonths, addYears, differenceInCalendarDays, getDay, startOfWeek } from 'date-fns';
import type { DateStr, RepeatConfig } from '../db/schema';
import { fromStr, plusDays, toStr } from './dates';

type Schedule = Pick<RepeatConfig, 'unit' | 'interval' | 'weekdays'> & { anchor: DateStr };

/** The first date of the schedule strictly after `after` (never before the anchor). */
export function nextOccurrence(rule: Schedule, after: DateStr): DateStr {
  const every = Math.max(1, Math.floor(rule.interval));
  const anchor = fromStr(rule.anchor);

  if (rule.unit === 'day') {
    const passed = differenceInCalendarDays(fromStr(after), anchor);
    const k = passed < 0 ? 0 : Math.floor(passed / every) + 1;
    return plusDays(rule.anchor, k * every);
  }

  if (rule.unit === 'week') {
    const days = rule.weekdays.length ? rule.weekdays : [getDay(anchor)];
    let date = after < rule.anchor ? rule.anchor : plusDays(after, 1);
    for (let i = 0; i <= 7 * (every + 1); i++, date = plusDays(date, 1)) {
      const d = fromStr(date);
      const week = Math.round(differenceInCalendarDays(startOfWeek(d), startOfWeek(anchor)) / 7);
      if (week % every === 0 && days.includes(getDay(d))) return date;
    }
    return date;
  }

  // Count from the anchor so a 31st stays a 31st after a short month.
  const add = rule.unit === 'month' ? addMonths : addYears;
  for (let k = 0; ; k++) {
    const date = toStr(add(anchor, k * every));
    if (date > after) return date;
  }
}

/** When an "after completion" to-do finished on `done` comes back. */
export function afterCompletion(rule: Pick<RepeatConfig, 'unit' | 'interval'>, done: DateStr): DateStr {
  return nextOccurrence({ ...rule, weekdays: [], anchor: done }, done);
}

export function describeRepeat(r: RepeatConfig): string {
  const every = r.interval === 1 ? r.unit : `${r.interval} ${r.unit}s`;
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const on = r.mode === 'schedule' && r.unit === 'week' && r.weekdays.length
    ? ` on ${[...r.weekdays].sort().map((d) => names[d]).join(', ')}`
    : '';
  return `Every ${every}${on}${r.mode === 'completion' ? ' after completion' : ''}`;
}
