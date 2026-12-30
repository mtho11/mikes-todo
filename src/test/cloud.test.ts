import { beforeEach, describe, expect, it } from 'vitest';
import * as a from '../db/actions';
import { parseBackup } from '../db/backup';
import { syncFile, type SyncState } from '../db/cloud';
import { db } from '../db/db';
import { clearHistory } from '../db/history';

/** Stands in for a file the user picked. */
function fakeFile(contents = '') {
  const file = { contents, writes: 0, fail: false };
  let pending = '';
  const handle = {
    getFile: async () => ({ text: async () => file.contents }),
    createWritable: async () => ({
      write: async (text: string) => {
        if (file.fail) throw new Error('disk full');
        pending = text;
      },
      close: async () => {
        file.contents = pending;
        file.writes++;
      },
      abort: async () => {},
    }),
  } as unknown as FileSystemFileHandle;
  return { file, handle };
}

const fresh: SyncState = { fileHash: null, dataHash: null };

/** Everything one device has stored, so tests can switch between two. */
async function snapshot() {
  return Promise.all(db.tables.map((t) => t.toArray()));
}
async function use(state: unknown[][]) {
  await Promise.all(db.tables.map((t) => t.clear()));
  for (const [i, t] of db.tables.entries()) await t.bulkAdd(state[i] as never[]);
  clearHistory();
}

/** A device with its own data and memory of the shared file. */
function device(handle: FileSystemFileHandle) {
  let state: unknown[][] | undefined;
  let last: SyncState = fresh;
  return async (change?: () => Promise<unknown>) => {
    await use(state ?? db.tables.map(() => []));
    await change?.();
    const out = await syncFile(handle, last);
    last = out;
    state = await snapshot();
    return out.result;
  };
}

const titles = async () => (await db.tasks.toArray()).map((t) => t.title).sort();
const byTitle = async (title: string) => (await db.tasks.toArray()).find((t) => t.title === title)!;
const add = (title: string) => () => a.createTask({ title });
/** Keep changes in different milliseconds, as real ones are. */
const tick = () => new Promise((r) => setTimeout(r, 3));

beforeEach(async () => {
  await use(db.tables.map(() => []));
});

describe('sharing through a file', () => {
  it('writes a backup that can be read back, and only when something changes', async () => {
    const { file, handle } = fakeFile();
    const mac = device(handle);
    expect(await mac(add('water the plants'))).toBe('saved');
    expect(parseBackup(file.contents).tasks.map((t) => t.title)).toEqual(['water the plants']);
    expect(await mac()).toBe('unchanged');
    expect(await mac(add('second'))).toBe('saved');
    expect(file.writes).toBe(2);
  });

  it('merges what two devices add and edit, then settles', async () => {
    const { file, handle } = fakeFile();
    const one = device(handle);
    const two = device(handle);
    await one(async () => { await add('a')(); await add('b')(); });
    await two(add('c'));
    await one(async () => { await tick(); await a.updateTask((await byTitle('a')).id, { title: 'a, edited on one' }); });
    await two(async () => { await tick(); await a.updateTask((await byTitle('b')).id, { notes: 'note from two' }); });
    await one();
    expect(await titles()).toEqual(['a, edited on one', 'b', 'c']);
    expect((await byTitle('b')).notes).toBe('note from two');
    const writes = file.writes;
    expect(await two()).toBe('unchanged');
    expect(await one()).toBe('unchanged');
    expect(file.writes).toBe(writes);
  });

  it('lets the later change win, including a deletion', async () => {
    const { handle } = fakeFile();
    const one = device(handle);
    const two = device(handle);
    await one(add('a'));
    await two();
    await one(async () => { await tick(); await a.updateTask((await byTitle('a')).id, { title: 'first' }); });
    await two(async () => { await tick(); await a.updateTask((await byTitle('a')).id, { title: 'later' }); });
    await one();
    expect(await titles()).toEqual(['later']);
    await two(async () => { await tick(); await a.trashTasks([(await byTitle('later')).id]); await a.emptyTrash(); });
    await one();
    expect(await titles()).toEqual([]);
  });

  it('puts back changes that another writer lost', async () => {
    const { file, handle } = fakeFile();
    const one = device(handle);
    const two = device(handle);
    await one(add('a'));
    await two();
    const old = file.contents;
    await one(add('b'));
    file.contents = old; // iCloud kept the other copy
    await one();
    expect(await titles()).toEqual(['a', 'b']);
    expect(parseBackup(file.contents).tasks).toHaveLength(2);
  });

  it('does not duplicate a repeating to-do made on both devices', async () => {
    const { handle } = fakeFile();
    const one = device(handle);
    const two = device(handle);
    await one(async () => {
      const t = await a.createTask({ title: 'bins', startDate: '2026-03-02' });
      await a.setRepeat(t.id, { mode: 'schedule', unit: 'week', interval: 1, weekdays: [1] }, '2026-03-02');
    });
    await two();
    await one(() => a.runRepeats('2026-03-09'));
    await one(async () => {
      await tick();
      const copy = (await db.tasks.toArray()).find((t) => t.startDate === '2026-03-09')!;
      await a.setStatus([copy.id], 'completed');
    });
    await two(() => a.runRepeats('2026-03-09'));
    const copies = (await db.tasks.toArray()).filter((t) => t.startDate === '2026-03-09');
    expect(copies.map((t) => t.status)).toEqual(['completed']);
  });

  it('leaves a file it cannot read alone', async () => {
    const { file, handle } = fakeFile('something precious');
    await add('a')();
    await expect(syncFile(handle, fresh)).rejects.toThrow('not valid JSON');
    expect(file.contents).toBe('something precious');
  });

  it('keeps the old copy when a write fails', async () => {
    const { file, handle } = fakeFile();
    await add('a')();
    const first = await syncFile(handle, fresh);
    const before = file.contents;
    file.fail = true;
    await add('second')();
    await expect(syncFile(handle, first)).rejects.toThrow('disk full');
    expect(file.contents).toBe(before);
  });
});
