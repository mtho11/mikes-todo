import type { CalendarEvent, DateStr } from '../db/schema';
import { daysBetween, endOf, plusDays } from './dates';

/** The part of an event that falls in one week. */
export interface Bar {
  event: CalendarEvent;
  /** First and last column, 0 to 6. */
  from: number;
  to: number;
  /** Row within the week, so that bars never overlap. */
  lane: number;
  /** The event carries on into the neighbouring week. */
  before: boolean;
  after: boolean;
}

export function weekBars(events: CalendarEvent[], weekStart: DateStr): Bar[] {
  const weekEnd = plusDays(weekStart, 6);
  /** The last column taken in each lane. */
  const taken: number[] = [];
  return events
    .map((event) => ({ event, end: endOf(event) ?? event.startDate }))
    .filter(({ event, end }) => event.startDate <= weekEnd && end >= weekStart)
    // Earlier first, and of those the longer, which keeps long events on top.
    .sort((a, b) => a.event.startDate.localeCompare(b.event.startDate) || b.end.localeCompare(a.end))
    .map(({ event, end }) => {
      const before = event.startDate < weekStart;
      const after = end > weekEnd;
      const from = before ? 0 : daysBetween(weekStart, event.startDate);
      const to = after ? 6 : daysBetween(weekStart, end);
      let lane = taken.findIndex((last) => last < from);
      if (lane < 0) lane = taken.length;
      taken[lane] = to;
      return { event, from, to, lane, before, after };
    });
}
