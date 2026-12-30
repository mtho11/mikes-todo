import type { CalendarEvent, DateStr } from '../db/schema';
import { daysBetween, endOf, plusDays } from './dates';

export const HORIZON = 90;
const SHORTEST = 14;
const MOST = 8;

export interface Span {
  event: CalendarEvent;
  /** Days from today to the first day; 0 if it has already begun. */
  start: number;
  /** Days from today to the day after the last one shown. */
  end: number;
  /** It runs past the end of the timeline. */
  goesOn: boolean;
}

export interface Timeline {
  /** How many days the scale covers, today included. */
  days: number;
  spans: Span[];
  /** Coming events that did not fit. */
  more: number;
}

/** What is happening now and starts within the horizon, soonest first. */
export function timeline(events: CalendarEvent[], today: DateStr): Timeline {
  const horizon = plusDays(today, HORIZON - 1);
  const coming = events
    .filter((e) => e.startDate <= horizon && (endOf(e) ?? e.startDate) >= today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.createdAt - b.createdAt);
  const spans = coming.slice(0, MOST).map((event) => {
    const last = daysBetween(today, endOf(event) ?? event.startDate);
    return { event, start: Math.max(0, daysBetween(today, event.startDate)), end: Math.min(HORIZON, last + 1), goesOn: last >= HORIZON };
  });
  return { days: Math.max(SHORTEST, ...spans.map((s) => s.end)), spans, more: coming.length - spans.length };
}
