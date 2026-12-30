import { beforeEach, describe, expect, it } from 'vitest';
import * as a from '../db/actions';
import { db } from '../db/db';
import { clearHistory, redo, undo } from '../db/history';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  clearHistory();
});

const get = async (id: string) => (await db.tasks.get(id))!;

describe('actions', () => {
  it('moves a scheduled to-do out of the Inbox and can undo and redo it', async () => {
    const t = await a.createTask({ title: 'x' });
    await a.setWhen([t.id], { type: 'someday' });
    expect((await get(t.id)).bucket).toBe('someday');
    await undo();
    expect((await get(t.id)).bucket).toBe('inbox');
    await redo();
    expect((await get(t.id)).bucket).toBe('someday');
  });

  it('discards a blank to-do without leaving undo history', async () => {
    const t = await a.createTask();
    await a.discardIfEmpty(t.id);
    expect(await db.tasks.count()).toBe(0);
    expect(await undo()).toBe(false);
  });

  it('merges quick successive edits into one undo step', async () => {
    const t = await a.createTask({ title: 'a' });
    await a.updateTask(t.id, { title: 'ab' }, 'title');
    await a.updateTask(t.id, { title: 'abc' }, 'title');
    await undo();
    expect((await get(t.id)).title).toBe('a');
  });

  it('completes open to-dos along with their project', async () => {
    const p = await a.createProject({ title: 'p' });
    const t = await a.createTask({ projectId: p.id });
    await a.completeProject(p.id, true);
    expect((await get(t.id)).status).toBe('completed');
  });

  it('empties the Trash for good', async () => {
    const t = await a.createTask({ title: 'x' });
    await a.trashTasks([t.id]);
    await a.emptyTrash();
    expect(await db.tasks.count()).toBe(0);
    expect(await undo()).toBe(false);
  });
});

describe('repeating', () => {
  it('creates the next copy on completion and takes it back on reopen', async () => {
    const t = await a.createTask({ title: 'water plants', startDate: '2026-03-10', deadline: '2026-03-11' });
    await a.setRepeat(t.id, { mode: 'completion', unit: 'day', interval: 3, weekdays: [] }, '2026-03-10');
    await a.setStatus([t.id], 'completed', '2026-03-12');
    const copy = (await db.tasks.toArray()).find((x) => x.id !== t.id)!;
    expect(copy).toMatchObject({ startDate: '2026-03-15', deadline: '2026-03-16', status: 'open' });
    await a.setStatus([t.id], 'open');
    expect(await db.tasks.count()).toBe(1);
  });

  it('creates one catch-up copy for missed scheduled dates', async () => {
    const t = await a.createTask({ title: 'standup', startDate: '2026-03-10' });
    await a.setRepeat(t.id, { mode: 'schedule', unit: 'day', interval: 1, weekdays: [] }, '2026-03-10');
    await a.runRepeats('2026-03-20');
    await a.runRepeats('2026-03-20');
    const tasks = await db.tasks.toArray();
    expect(tasks).toHaveLength(2);
    expect(tasks.map((x) => x.startDate).sort()).toEqual(['2026-03-10', '2026-03-20']);
    expect((await db.rules.toArray())[0].nextDate).toBe('2026-03-21');
  });
});
