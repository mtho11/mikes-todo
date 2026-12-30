/**
 * Keeps a copy of the data in a file the user chose, normally in iCloud Drive, where macOS
 * uploads it. The app never overwrites a file that something else has changed.
 */
import { liveQuery } from 'dexie';
import { create } from 'zustand';
import { backupText, importBackup, readData, type Backup, type Restore } from './backup';
import { db } from './db';

export type CloudStatus =
  | 'off'
  | 'saved'
  /** The browser needs a click before it lets us write again. */
  | 'paused'
  /** The file is not as we left it, for example another Mac saved to it. */
  | 'changed'
  | 'error';

interface CloudState {
  status: CloudStatus;
  fileName: string;
  savedAt: number | null;
  error: string;
}

export const useCloud = create<CloudState>(() => ({ status: 'off', fileName: '', savedAt: null, error: '' }));
const set = useCloud.setState;

export interface SyncState {
  /** Hash of the file as we last wrote or read it. */
  fileHash: string | null;
  /** Hash of the data in it, so an unchanged list is not written again. */
  dataHash: string | null;
}

interface Link extends SyncState {
  handle: FileSystemFileHandle;
  savedAt: number | null;
}

const KEY = 'cloudFile';
const WRITE = { mode: 'readwrite' } as const;
const DELAY_MS = 1000;

/** Only Chrome and Edge let a page keep writing to a file. */
export const canAutoSave = () => 'showSaveFilePicker' in window;

async function hash(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export type SyncResult =
  | { result: 'changed' }
  | { result: 'saved' | 'unchanged'; fileHash: string; dataHash: string };

/** Write the data to the file, unless the file holds something we did not put there. */
export async function syncFile(handle: FileSystemFileHandle, last: SyncState, data: Backup): Promise<SyncResult> {
  const current = await (await handle.getFile()).text();
  const currentHash = await hash(current);
  if (current && currentHash !== last.fileHash) return { result: 'changed' };

  const dataHash = await hash(JSON.stringify(data));
  if (current && dataHash === last.dataHash) return { result: 'unchanged', fileHash: currentHash, dataHash };

  const text = await backupText(data);
  // The browser writes to a temporary file and swaps it in on close, so a failure leaves the old copy.
  const writer = await handle.createWritable();
  try {
    await writer.write(text);
    await writer.close();
  } catch (e) {
    await writer.abort().catch(() => {});
    throw e;
  }
  return { result: 'saved', fileHash: await hash(text), dataHash };
}

const getLink = async () => (await db.settings.get(KEY))?.value as Link | undefined;
const putLink = (link: Link) => db.settings.put({ key: KEY, value: link });

/** One file operation at a time, across every window of the app. */
const locked = <T>(fn: () => Promise<T>): Promise<T> => navigator.locks.request('mikes-todo-cloud', fn) as Promise<T>;

function describe(e: unknown): string {
  if ((e as Error).name === 'NotFoundError') return 'The file was moved or deleted. Choose it again.';
  return (e as Error).message;
}

export function save(): Promise<void> {
  return locked(async () => {
    const link = await getLink();
    if (!link) return set({ status: 'off' });
    set({ fileName: link.handle.name, savedAt: link.savedAt });
    try {
      if ((await link.handle.queryPermission(WRITE)) !== 'granted') return set({ status: 'paused' });
      const outcome = await syncFile(link.handle, link, await readData());
      if (outcome.result === 'changed') return set({ status: 'changed' });
      const savedAt = outcome.result === 'saved' ? Date.now() : link.savedAt;
      if (outcome.result === 'saved') {
        await putLink({ handle: link.handle, fileHash: outcome.fileHash, dataHash: outcome.dataHash, savedAt });
      }
      set({ status: 'saved', savedAt, error: '' });
    } catch (e) {
      set({ status: 'error', error: describe(e) });
    }
  });
}

/** Save shortly after each change. Returns a function that stops watching. */
export function watchForChanges(): () => void {
  let timer: number | undefined;
  const now = () => {
    clearTimeout(timer);
    void save();
  };
  const changes = liveQuery(readData).subscribe(() => {
    clearTimeout(timer);
    timer = window.setTimeout(now, DELAY_MS);
  });
  // Coming back to the app is when another Mac's save is likely to show up; leaving it flushes ours.
  window.addEventListener('focus', now);
  document.addEventListener('visibilitychange', now);
  return () => {
    clearTimeout(timer);
    changes.unsubscribe();
    window.removeEventListener('focus', now);
    document.removeEventListener('visibilitychange', now);
  };
}

/**
 * Start saving to this file, whose current contents are `text`. With `restore`, first replace
 * the app's data with it. Call from a click, which the permission prompt needs.
 */
export async function adoptFile(handle: FileSystemFileHandle, text: string, restore?: Restore) {
  if ((await handle.queryPermission(WRITE)) !== 'granted') await handle.requestPermission(WRITE);
  await locked(async () => {
    if (restore) await importBackup(restore);
    await putLink({
      handle,
      fileHash: await hash(text),
      dataHash: restore ? await hash(JSON.stringify(await readData())) : null,
      savedAt: restore ? Date.now() : null,
    });
  });
  await save();
}

/** The chosen file and what is in it now. */
export async function readLinkedFile() {
  const link = await getLink();
  if (!link) return null;
  return { handle: link.handle, text: await (await link.handle.getFile()).text() };
}

export async function resume() {
  const link = await getLink();
  await link?.handle.requestPermission(WRITE);
  await save();
}

export async function stopSaving() {
  await locked(async () => {
    await db.settings.delete(KEY);
    set({ status: 'off', fileName: '', savedAt: null, error: '' });
  });
}
