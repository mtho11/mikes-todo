import { beforeEach, describe, expect, it } from 'vitest';
import * as a from '../db/actions';
import { exportBackup, importBackup, parseBackup } from '../db/backup';
import { db } from '../db/db';
import { seed } from '../db/seed';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('backup', () => {
  it('round-trips everything', async () => {
    await seed();
    const t = await a.createTask({ title: 'repeat me', startDate: '2026-03-10' });
    await a.setRepeat(t.id, { mode: 'schedule', unit: 'week', interval: 1, weekdays: [2] }, '2026-03-10');
    const before = { tasks: await db.tasks.toArray(), rules: await db.rules.toArray() };
    const text = await exportBackup();
    await Promise.all(db.tables.map((x) => x.clear()));
    await importBackup(parseBackup(text));
    expect(await db.tasks.toArray()).toEqual(before.tasks);
    expect(await db.rules.toArray()).toEqual(before.rules);
  });

  it('rejects files that are not a sound backup', async () => {
    await seed();
    const good = JSON.parse(await exportBackup());
    expect(() => parseBackup('nope')).toThrow('not valid JSON');
    expect(() => parseBackup('{}')).toThrow('not a mikes-todo backup');
    good.data.tasks[0].startDate = 'soon';
    expect(() => parseBackup(JSON.stringify(good))).toThrow('"tasks"');
  });

  it('leaves data alone when an import fails part way', async () => {
    await seed();
    const backup = parseBackup(await exportBackup());
    backup.tasks.push(backup.tasks[0]); // duplicate id
    const count = await db.tasks.count();
    await expect(importBackup(backup)).rejects.toThrow();
    expect(await db.tasks.count()).toBe(count);
    expect(await db.projects.count()).toBe(1);
  });

  it('keeps the Markdown choice, and accepts backups without one', async () => {
    const t = await a.createTask({ title: 'notes', notes: '**hi**', markdown: true });
    await a.setRepeat(t.id, { mode: 'schedule', unit: 'day', interval: 1, weekdays: [] }, '2026-03-10');
    const text = await exportBackup();
    expect(parseBackup(text).tasks[0].markdown).toBe(true);
    expect((await db.rules.toArray())[0].template.markdown).toBe(true);

    const file = JSON.parse(text);
    delete file.data.tasks[0].markdown;
    expect(() => parseBackup(JSON.stringify(file))).not.toThrow();
    file.data.tasks[0].markdown = 'yes';
    expect(() => parseBackup(JSON.stringify(file))).toThrow('"tasks"');
  });

  it('seeds only once', async () => {
    await seed();
    await seed();
    expect(await db.projects.count()).toBe(1);
  });
});
