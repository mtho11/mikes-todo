import { describe, expect, it } from 'vitest';
import { blankTask } from '../db/actions';
import { deadlineLabel, dayLabel } from '../domain/dates';
import { inList, upcomingDate, type Ctx } from '../domain/lists';
import { dueReminders, reminderKey } from '../domain/reminders';
import { afterCompletion, nextOccurrence } from '../domain/repeat';

const today = '2026-03-10'; // a Tuesday
const ctx: Ctx = { today, projects: new Map() };
const lists = (t: ReturnType<typeof blankTask>) =>
  (['inbox', 'today', 'upcoming', 'anytime', 'someday', 'logbook', 'trash'] as const).filter((l) => inList(l, t, ctx));

describe('list placement', () => {
  it('puts a new to-do in the Inbox only', () => expect(lists(blankTask())).toEqual(['inbox']));
  it('shows a to-do dated today in Today and Anytime', () =>
    expect(lists(blankTask({ startDate: today }))).toEqual(['today', 'anytime']));
  it('shows a future to-do in Upcoming only', () =>
    expect(lists(blankTask({ startDate: '2026-03-20' }))).toEqual(['upcoming']));
  it('keeps someday to-dos out of Anytime', () =>
    expect(lists(blankTask({ bucket: 'someday' }))).toEqual(['someday']));
  it('pulls a someday to-do into Today when its deadline arrives', () =>
    expect(lists(blankTask({ bucket: 'someday', deadline: '2026-03-09' }))).toEqual(['today']));
  it('puts finished to-dos in the Logbook and deleted ones in the Trash', () => {
    expect(lists(blankTask({ status: 'completed', completedAt: 1 }))).toEqual(['logbook']);
    expect(lists(blankTask({ trashedAt: 1 }))).toEqual(['trash']);
  });
  it('lists a deadline-only to-do under its deadline in Upcoming', () =>
    expect(upcomingDate(blankTask({ bucket: 'anytime', deadline: '2026-04-01' }), today)).toBe('2026-04-01'));
});

describe('repeat dates', () => {
  const base = { interval: 1, weekdays: [] as number[] };
  it('steps by days', () =>
    expect(nextOccurrence({ ...base, unit: 'day', interval: 3, anchor: today }, '2026-03-14')).toBe('2026-03-16'));
  it('handles chosen weekdays every other week', () => {
    const rule = { unit: 'week' as const, interval: 2, weekdays: [1, 5], anchor: today };
    expect(nextOccurrence(rule, today)).toBe('2026-03-13');
    expect(nextOccurrence(rule, '2026-03-13')).toBe('2026-03-23');
  });
  it('keeps the 31st after a short month', () => {
    const rule = { ...base, unit: 'month' as const, anchor: '2026-01-31' };
    expect(nextOccurrence(rule, '2026-01-31')).toBe('2026-02-28');
    expect(nextOccurrence(rule, '2026-02-28')).toBe('2026-03-31');
  });
  it('handles leap day yearly', () => {
    const rule = { ...base, unit: 'year' as const, anchor: '2028-02-29' };
    expect(nextOccurrence(rule, '2028-02-29')).toBe('2029-02-28');
    expect(nextOccurrence(rule, '2031-03-01')).toBe('2032-02-29');
  });
  it('counts from completion', () => expect(afterCompletion({ unit: 'week', interval: 2 }, today)).toBe('2026-03-24'));
});

describe('labels and reminders', () => {
  it('words dates relative to today', () => {
    expect(dayLabel('2026-03-11', today)).toBe('Tomorrow');
    expect(dayLabel('2027-01-02', today)).toBe('Jan 2, 2027');
    expect(deadlineLabel('2026-03-13', today)).toBe('3 days left');
    expect(deadlineLabel('2026-03-09', today)).toBe('1 day ago');
  });
  it('fires a passed reminder only once', () => {
    const t = blankTask({ startDate: today, reminder: '09:00' });
    const now = new Date('2026-03-10T09:30');
    expect(dueReminders([t], now)).toHaveLength(1);
    expect(dueReminders([{ ...t, remindedAt: reminderKey(t) }], now)).toHaveLength(0);
    expect(dueReminders([t], new Date('2026-03-10T08:59'))).toHaveLength(0);
  });
});
