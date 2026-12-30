import { newId } from './actions';
import { db } from './db';
import { mutate } from './history';
import type { Attachment, ID } from './schema';

export const MAX_FILE_MB = 10;

/**
 * Attach files to a to-do or project. Returns the names of those that were too big.
 * The contents are stored first, so an attachment never points at nothing.
 */
export async function addAttachments(ownerId: ID, files: File[]): Promise<string[]> {
  const tooBig = files.filter((f) => f.size > MAX_FILE_MB * 1024 * 1024);
  const rows: Attachment[] = [];
  for (const file of files.filter((f) => !tooBig.includes(f))) {
    const fileId = newId();
    await db.files.add({ id: fileId, bytes: await file.arrayBuffer() });
    rows.push({
      id: newId(), ownerId, fileId, name: file.name || 'Pasted file', type: file.type,
      size: file.size, createdAt: Date.now() + rows.length,
    });
  }
  if (rows.length) {
    await mutate((tx) => {
      if (!tx.get('tasks', ownerId) && !tx.get('projects', ownerId) && !tx.get('events', ownerId)) return;
      for (const row of rows) tx.put('attachments', row);
    });
  }
  return tooBig.map((f) => f.name);
}

export function removeAttachment(id: ID) {
  return mutate((tx) => tx.delete('attachments', id));
}

const OPEN_LOCK = 'mikes-todo-open';

/**
 * Removing an attachment keeps its contents so that it can be undone. Delete the ones nothing
 * points to, but only while no other window is open: its undo history may still need them.
 */
export async function collectFiles() {
  await db.transaction('rw', db.attachments, db.files, async () => {
    const used = new Set((await db.attachments.toArray()).map((a) => a.fileId));
    const unused = (await db.files.toCollection().primaryKeys()).filter((id) => !used.has(id));
    await db.files.bulkDelete(unused);
  });
}

/** Call once at startup. */
export async function tidyFiles() {
  await navigator.locks.request(OPEN_LOCK, { ifAvailable: true }, async (lock) => {
    if (lock) await collectFiles();
  });
  // Held until the window closes.
  void navigator.locks.request(OPEN_LOCK, { mode: 'shared' }, () => new Promise(() => {}));
}
