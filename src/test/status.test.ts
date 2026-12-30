import { beforeEach, describe, expect, it } from 'vitest';
import * as a from '../db/actions';
import { exportBackup, parseBackup } from '../db/backup';
import { db } from '../db/db';
import { clearHistory, undo } from '../db/history';
import { doneInList, inList } from '../domain/lists';
import { statusOf } from '../domain/status';

const today = '2026-03-10';
const ctx = { today, projects: new Map() };
const get = async (id: string) => (await db.tasks.get(id))!;

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  clearHistory();
});

describe('status', () => {
  it('is optional, can be set and undone, and Done means completed', async () => {
    const t = await a.createTask({ title: 't' });
    expect(statusOf(t)).toBeNull();
    await a.setProgress([t.id], 'in-progress');
    expect(statusOf(await get(t.id))).toBe('in-progress');
    await a.setStatus([t.id], 'completed');
    expect(statusOf(await get(t.id))).toBe('done');
    await undo();
    expect(statusOf(await get(t.id))).toBe('in-progress');
  });

  it('finds completed to-dos where they were, and only today’s in Today', async () => {
    const t = await a.createTask({ title: 't', startDate: today });
    await a.setStatus([t.id], 'completed');
    const done = { ...(await get(t.id)), completedAt: new Date(2026, 2, 10, 12).getTime() };
    expect(inList('today', done, ctx)).toBe(false);
    expect(doneInList('today', done, ctx)).toBe(true);
    expect(doneInList('anytime', done, ctx)).toBe(true);
    expect(doneInList('inbox', done, ctx)).toBe(false);
    expect(doneInList('today', done, { ...ctx, today: '2026-03-11' })).toBe(false);
  });

  it('survives a backup, and a bad value is rejected', async () => {
    await a.createTask({ title: 't', progress: 'priority' });
    const text = await exportBackup();
    expect(parseBackup(text).tasks[0].progress).toBe('priority');
    expect(() => parseBackup(text.replace('"priority"', '"urgent"'))).toThrow(/damaged/);
  });
});
