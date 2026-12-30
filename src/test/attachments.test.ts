import { beforeEach, describe, expect, it } from 'vitest';
import * as a from '../db/actions';
import { addAttachments, collectFiles, removeAttachment } from '../db/attachments';
import { exportBackup, importBackup, parseBackup } from '../db/backup';
import { db } from '../db/db';
import { clearHistory, undo } from '../db/history';

const file = (name: string, text = 'hello', type = 'text/plain') => new File([text], name, { type });
const content = async (fileId: string) => new TextDecoder().decode((await db.files.get(fileId))!.bytes);
const names = async () => (await db.attachments.toArray()).map((x) => x.name);

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  clearHistory();
});

describe('attachments', () => {
  it('stores a file and can undo removing it', async () => {
    const task = await a.createTask({ title: 't' });
    await addAttachments(task.id, [file('a.txt')]);
    const [row] = await db.attachments.toArray();
    expect(await content(row.fileId)).toBe('hello');
    await removeAttachment(row.id);
    expect(await names()).toEqual([]);
    await undo();
    expect(await names()).toEqual(['a.txt']);
  });

  it('refuses files over the limit', async () => {
    const task = await a.createTask({ title: 't' });
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.bin');
    expect(await addAttachments(task.id, [big, file('ok.txt')])).toEqual(['big.bin']);
    expect(await names()).toEqual(['ok.txt']);
  });

  it('keeps a to-do that only has an attachment', async () => {
    const task = await a.createTask();
    await addAttachments(task.id, [file('a.txt')]);
    await a.discardIfEmpty(task.id);
    expect(await db.tasks.get(task.id)).toBeDefined();
  });

  it('goes along with a duplicate and with the next repeat', async () => {
    const task = await a.createTask({ title: 't' });
    await addAttachments(task.id, [file('a.txt')]);
    await a.duplicateTasks([task.id]);
    expect(await db.attachments.count()).toBe(2);

    await a.setRepeat(task.id, { mode: 'completion', unit: 'day', interval: 1, weekdays: [] });
    await a.setStatus([task.id], 'completed');
    expect(await db.attachments.count()).toBe(3);
    await a.setStatus([task.id], 'open');
    expect(await db.attachments.count()).toBe(2);
  });

  it('drops the contents once nothing points to them', async () => {
    const task = await a.createTask({ title: 't' });
    await addAttachments(task.id, [file('a.txt')]);
    await collectFiles();
    expect(await db.files.count()).toBe(1);
    await a.trashTasks([task.id]);
    await a.emptyTrash();
    expect(await db.attachments.count()).toBe(0);
    await collectFiles();
    expect(await db.files.count()).toBe(0);
  });

  it('survives a backup round trip, byte for byte', async () => {
    const task = await a.createTask({ title: 't' });
    const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => i % 256);
    await addAttachments(task.id, [new File([bytes], 'p.png', { type: 'image/png' })]);
    const text = await exportBackup();
    expect(JSON.parse(text).version).toBe(2);
    await Promise.all(db.tables.map((t) => t.clear()));
    await importBackup(parseBackup(text));
    const [row] = await db.attachments.toArray();
    expect(new Uint8Array((await db.files.get(row.fileId))!.bytes)).toEqual(bytes);
  });

  it('still reads old backups and rejects ones with a missing file', async () => {
    const task = await a.createTask({ title: 't' });
    const old = JSON.parse(await exportBackup());
    expect(old.version).toBe(1);
    delete old.data.attachments;
    delete old.data.files;
    expect(parseBackup(JSON.stringify(old)).attachments).toEqual([]);

    await addAttachments(task.id, [file('a.txt')]);
    const broken = JSON.parse(await exportBackup());
    broken.data.files = [];
    expect(() => parseBackup(JSON.stringify(broken))).toThrow('"files"');
  });
});
