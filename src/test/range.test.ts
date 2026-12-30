import { beforeEach, describe, expect, it } from 'vitest';
import * as a from '../db/actions';
import { exportBackup, parseBackup } from '../db/backup';
import { db } from '../db/db';
import { clearHistory } from '../db/history';
import { endOf } from '../domain/dates';
import { isDueToday, upcomingDate } from '../domain/lists';

const today = '2026-03-10';
const get = async (id: string) => (await db.tasks.get(id))!;
const ranged = () => a.createTask({ title: 't', startDate: '2026-03-12', endDate: '2026-03-15' });
const dates = async (id: string) => { const t = await get(id); return [t.startDate, t.endDate]; };

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  clearHistory();
});

describe('date ranges', () => {
  it('waits in Upcoming, then stays in Today from the first day on', async () => {
    const t = await ranged();
    expect(upcomingDate(t, today)).toBe('2026-03-12');
    for (const day of ['2026-03-12', '2026-03-14', '2026-03-20']) expect(isDueToday(t, day)).toBe(true);
  });

  it('sets a range, and ignores an end that is not after the start', async () => {
    const t = await a.createTask({ title: 't' });
    await a.setWhen([t.id], { type: 'date', date: '2026-03-12', end: '2026-03-14' }, today);
    expect(await dates(t.id)).toEqual(['2026-03-12', '2026-03-14']);
    await a.setWhen([t.id], { type: 'date', date: '2026-03-12', end: '2026-03-12' }, today);
    expect(await dates(t.id)).toEqual(['2026-03-12', null]);
    expect(endOf({ startDate: '2026-03-20', endDate: '2026-03-15' })).toBeNull();
  });

  it('moves the whole range when dragged, and drops it when a single day is picked', async () => {
    const t = await ranged();
    await a.setWhen([t.id], { type: 'date', date: '2026-03-20' }, today);
    expect(await dates(t.id)).toEqual(['2026-03-20', '2026-03-23']);
    await a.setWhen([t.id], { type: 'date', date: '2026-03-21', end: null }, today);
    expect(await dates(t.id)).toEqual(['2026-03-21', null]);
  });

  it('keeps a running range when moved to the evening, and clears it with the date', async () => {
    const t = await ranged();
    await a.setWhen([t.id], { type: 'evening' }, '2026-03-13');
    expect(await dates(t.id)).toEqual(['2026-03-13', '2026-03-15']);
    await a.setWhen([t.id], { type: 'today' }, '2026-03-14');
    expect(await dates(t.id)).toEqual(['2026-03-13', '2026-03-15']);
    await a.setWhen([t.id], { type: 'someday' }, today);
    expect(await dates(t.id)).toEqual([null, null]);
  });

  it('keeps its length when it repeats', async () => {
    const t = await ranged();
    await a.setRepeat(t.id, { mode: 'completion', unit: 'week', interval: 1, weekdays: [] }, today);
    await a.setStatus([t.id], 'completed', '2026-03-15');
    const copy = (await db.tasks.toArray()).find((x) => x.status === 'open')!;
    expect([copy.startDate, copy.endDate]).toEqual(['2026-03-22', '2026-03-25']);
  });

  it('survives a backup', async () => {
    await ranged();
    expect(parseBackup(await exportBackup()).tasks[0].endDate).toBe('2026-03-15');
  });
});
