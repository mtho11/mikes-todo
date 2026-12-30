import { beforeEach, describe, expect, it } from 'vitest';
import * as a from '../db/actions';
import { addAttachments } from '../db/attachments';
import { exportBackup, importBackup, parseBackup } from '../db/backup';
import { db } from '../db/db';
import { clearHistory, undo } from '../db/history';
import { timeline } from '../domain/timeline';
import { weekBars } from '../domain/weeks';

const dates = async (id: string) => { const e = (await db.events.get(id))!; return [e.startDate, e.endDate]; };

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  clearHistory();
});

describe('events', () => {
  it('keeps the first day before the last', async () => {
    const e = await a.createEvent({ startDate: '2026-03-10' });
    await a.setEventDates(e.id, { endDate: '2026-03-12' });
    await a.setEventDates(e.id, { startDate: '2026-03-20' });
    expect(await dates(e.id)).toEqual(['2026-03-20', '2026-03-22']);
    await a.setEventDates(e.id, { startDate: '2026-03-18' });
    expect(await dates(e.id)).toEqual(['2026-03-18', '2026-03-22']);
    await a.setEventDates(e.id, { endDate: '2026-03-01' });
    expect(await dates(e.id)).toEqual(['2026-03-18', null]);
  });

  it('is trashed, restored by undo and removed with its files', async () => {
    const e = await a.createEvent({ title: 'trip' });
    await addAttachments(e.id, [new File(['x'], 'a.txt')]);
    await a.trashEvent(e.id);
    await undo();
    expect((await db.events.get(e.id))!.trashedAt).toBeNull();
    await a.trashEvent(e.id);
    await a.emptyTrash();
    expect([await db.events.count(), await db.attachments.count()]).toEqual([0, 0]);
  });

  it('discards only a blank one', async () => {
    const blank = await a.createEvent();
    const noted = await a.createEvent({ notes: 'keep' });
    await a.discardEventIfEmpty(blank.id);
    await a.discardEventIfEmpty(noted.id);
    expect((await db.events.toArray()).map((e) => e.id)).toEqual([noted.id]);
  });

  it('is in the backup, and older backups still load', async () => {
    const before = JSON.parse(await exportBackup());
    delete before.data.events;
    expect(parseBackup(JSON.stringify(before)).events).toEqual([]);

    await a.createEvent({ title: 'trip', startDate: '2026-03-10', endDate: '2026-03-12' });
    const text = await exportBackup();
    expect(JSON.parse(text).version).toBe(3);
    await db.events.clear();
    await importBackup(parseBackup(text));
    expect((await db.events.toArray())[0].title).toBe('trip');
  });
});

describe('month calendar', () => {
  const event = (id: string, startDate: string, endDate: string | null = null) =>
    ({ id, title: id, notes: '', startDate, endDate, trashedAt: null, createdAt: 0 });

  it('cuts events at the edges of a week and stacks the ones that overlap', () => {
    const bars = weekBars([
      event('later', '2026-03-12'),
      event('long', '2026-03-05', '2026-03-10'),
      event('mid', '2026-03-09', '2026-03-20'),
      event('gone', '2026-03-01', '2026-03-07'),
    ], '2026-03-08');
    expect(bars.map((b) => [b.event.id, b.from, b.to, b.lane, b.before, b.after])).toEqual([
      ['long', 0, 2, 0, true, false],
      ['mid', 1, 6, 1, false, true],
      ['later', 4, 4, 0, false, false],
    ]);
  });
});

describe('timeline', () => {
  const event = (id: string, startDate: string, endDate: string | null = null) =>
    ({ id, title: id, notes: '', startDate, endDate, trashedAt: null, createdAt: 0 });

  it('shows what is running or coming, soonest first', () => {
    const t = timeline([
      event('far', '2026-07-01'),
      event('next', '2026-03-13', '2026-03-15'),
      event('over', '2026-03-01', '2026-03-09'),
      event('running', '2026-03-05', '2026-03-10'),
    ], '2026-03-10');
    expect(t.spans.map((s) => [s.event.id, s.start, s.end, s.goesOn])).toEqual([
      ['running', 0, 1, false],
      ['next', 3, 6, false],
    ]);
    expect(t.days).toBe(14);
  });

  it('stops at 90 days and counts what does not fit', () => {
    const long = timeline([event('long', '2026-03-10', '2026-12-01')], '2026-03-10');
    expect([long.days, long.spans[0].goesOn]).toEqual([90, true]);
    const many = timeline(Array.from({ length: 10 }, (_, i) => event(`e${i}`, '2026-03-12')), '2026-03-10');
    expect([many.spans.length, many.more]).toEqual([8, 2]);
  });
});
