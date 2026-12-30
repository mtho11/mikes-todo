import { beforeEach, describe, expect, it } from 'vitest';
import * as a from '../db/actions';
import { parseBackup, readData } from '../db/backup';
import { syncFile, type SyncState } from '../db/cloud';
import { db } from '../db/db';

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

async function firstSave(handle: FileSystemFileHandle) {
  const out = await syncFile(handle, fresh, await readData());
  if (out.result !== 'saved') throw new Error(out.result);
  return out;
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await a.createTask({ title: 'water the plants' });
});

describe('saving to a file', () => {
  it('writes a backup that can be read back', async () => {
    const { file, handle } = fakeFile();
    await firstSave(handle);
    expect(parseBackup(file.contents).tasks.map((t) => t.title)).toEqual(['water the plants']);
  });

  it('writes again only when the data changes', async () => {
    const { file, handle } = fakeFile();
    const first = await firstSave(handle);
    expect((await syncFile(handle, first, await readData())).result).toBe('unchanged');
    await a.createTask({ title: 'second' });
    expect((await syncFile(handle, first, await readData())).result).toBe('saved');
    expect(file.writes).toBe(2);
  });

  it('does not overwrite a file that changed elsewhere', async () => {
    const { file, handle } = fakeFile();
    const first = await firstSave(handle);
    file.contents = 'saved by another Mac';
    await a.createTask({ title: 'second' });
    expect((await syncFile(handle, first, await readData())).result).toBe('changed');
    expect(file.contents).toBe('saved by another Mac');
  });

  it('does not overwrite a file it has never seen', async () => {
    const { file, handle } = fakeFile('something precious');
    expect((await syncFile(handle, fresh, await readData())).result).toBe('changed');
    expect(file.writes).toBe(0);
  });

  it('keeps the old copy when a write fails', async () => {
    const { file, handle } = fakeFile();
    const first = await firstSave(handle);
    const before = file.contents;
    file.fail = true;
    await a.createTask({ title: 'second' });
    await expect(syncFile(handle, first, await readData())).rejects.toThrow('disk full');
    expect(file.contents).toBe(before);
  });
});
