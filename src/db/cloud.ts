/**
 * Keeps the data in a file the user chose, normally in iCloud Drive, so that several devices can
 * share it. Changes made elsewhere are merged in, row by row, before the file is written.
 */
import { liveQuery } from 'dexie';
import { create } from 'zustand';
import { backupText, importBackup, parseBackup, readData, type Backup, type Restore } from './backup';
import { db } from './db';
import { clearHistory, TABLES } from './history';
import { fileMeta, merge, parseSync, repair, same, stamp, syncBlock, type Meta, type Side } from './merge';

export type CloudStatus =
  | 'off'
  | 'saved'
  /** The browser needs a click before it lets us write again. */
  | 'paused'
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
/** When each row last changed. Kept once this device has shared its data. */
const META = 'syncMeta';
const WRITE = { mode: 'readwrite' } as const;
const DELAY_MS = 1000;
/** How often to look for changes made by other devices. */
const POLL_MS = 10_000;

/** Only Chrome and Edge let a page keep writing to a file. */
export const canAutoSave = () => 'showSaveFilePicker' in window;

async function hash(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const getMeta = async () => (await db.settings.get(META))?.value as Meta | undefined;
const putMeta = (value: Meta) => db.settings.put({ key: META, value });

/**
 * Note what has changed here and, given another side, merge it in. All in one transaction,
 * so an edit made meanwhile can't be lost.
 */
async function reconcile(theirs?: Side, files: Restore['files'] = []) {
  let incoming = false;
  const result = await db.transaction('rw', [...TABLES.map((t) => db.table(t)), db.files, db.settings], async () => {
    const data = await readData();
    let meta = stamp(data, await getMeta(), Date.now());
    let out: Side = { data, meta };
    if (theirs) {
      const merged = merge(out, theirs);
      const fixed = repair(merged.data);
      meta = stamp(fixed, merged.meta, Date.now());
      out = { data: fixed, meta };
      await db.files.bulkPut(files);
      for (const table of TABLES) {
        const before = new Map(data[table].map((r) => [r.id as string, r]));
        const after = new Set(fixed[table].map((r) => r.id as string));
        const puts = fixed[table].filter((r) => {
          const old = before.get(r.id as string);
          return !old || JSON.stringify(old) !== JSON.stringify(r);
        });
        const gone = [...before.keys()].filter((id) => !after.has(id));
        if (puts.length) await db.table(table).bulkPut(puts);
        if (gone.length) await db.table(table).bulkDelete(gone);
        incoming ||= puts.length + gone.length > 0;
      }
    }
    await putMeta(meta);
    return out;
  });
  // Undoing across another device's changes would throw them away.
  if (incoming) clearHistory();
  return { ...result, incoming };
}

/** Read a shared file's contents as something to merge. Throws if it isn't one. */
function readSide(text: string) {
  const restore = parseBackup(text);
  return { side: { data: restore, meta: fileMeta(restore, parseSync(text)) }, files: restore.files };
}

/** Bring a file's contents together with what is here. */
export async function mergeText(text: string) {
  const { side, files } = readSide(text);
  return reconcile(side, files);
}

/** The data with its change times, for a copy saved by hand. */
export async function sharedText(): Promise<string> {
  const { data, meta } = await reconcile();
  return backupText(data, syncBlock(meta));
}

export interface SyncResult extends SyncState {
  result: 'saved' | 'unchanged';
}

/** Merge in whatever the file holds that is new, then write the file if it is behind. */
export async function syncFile(handle: FileSystemFileHandle, last: SyncState): Promise<SyncResult> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await (await handle.getFile()).text();
    const currentHash = await hash(current);
    const news = !!current && currentHash !== last.fileHash ? readSide(current) : null;
    const { data, meta } = await reconcile(news?.side, news?.files);
    const dataHash = await hash(JSON.stringify([data, syncBlock(meta)]));
    // Rewriting a file that already says the same would make devices answer each other for ever.
    const behind = !current || (news ? !same(meta, news.side.meta) : dataHash !== last.dataHash);
    if (!behind) return { result: 'unchanged', fileHash: currentHash, dataHash };

    const text = await backupText(data as Backup, syncBlock(meta));
    // Someone else may have written while we were working: start again with theirs.
    if ((await hash(await (await handle.getFile()).text())) !== currentHash) continue;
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
  throw new Error('The file keeps changing. Saving will be tried again.');
}

const getLink = async () => (await db.settings.get(KEY))?.value as Link | undefined;
const putLink = (link: Link) => db.settings.put({ key: KEY, value: link });

/** One file operation at a time, across every window of the app. */
const locked = <T>(fn: () => Promise<T>): Promise<T> => navigator.locks.request('mikes-todo-cloud', fn) as Promise<T>;

function describe(e: unknown): string {
  if ((e as Error).name === 'NotFoundError') return 'The file was moved or deleted. Choose it again.';
  return (e as Error).message;
}

/** When the file was last seen to change, to notice other devices cheaply. */
let seenModified = 0;

export function save(): Promise<void> {
  return locked(async () => {
    const link = await getLink();
    if (!link) {
      // Copies are merged by hand here, so changes still need their times noting.
      if (await getMeta()) await reconcile();
      return set({ status: 'off' });
    }
    set({ fileName: link.handle.name, savedAt: link.savedAt });
    try {
      if ((await link.handle.queryPermission(WRITE)) !== 'granted') {
        await reconcile();
        return set({ status: 'paused' });
      }
      const outcome = await syncFile(link.handle, link);
      seenModified = (await link.handle.getFile()).lastModified;
      const savedAt = outcome.result === 'saved' ? Date.now() : link.savedAt;
      if (outcome.fileHash !== link.fileHash || outcome.dataHash !== link.dataHash) {
        await putLink({ handle: link.handle, fileHash: outcome.fileHash, dataHash: outcome.dataHash, savedAt });
      }
      set({ status: 'saved', savedAt, error: '' });
    } catch (e) {
      set({ status: 'error', error: describe(e) });
    }
  });
}

async function poll() {
  const link = await getLink();
  if (!link || (await link.handle.queryPermission(WRITE)) !== 'granted') return;
  const modified = await link.handle.getFile().then((f) => f.lastModified, () => -1);
  if (modified !== seenModified) await save();
}

/** Sync shortly after each change, and watch for others'. Returns a function that stops. */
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
  const polling = canAutoSave() ? window.setInterval(() => void poll(), POLL_MS) : undefined;
  // Coming back to the app is when another device's save is likely to show up; leaving it flushes ours.
  window.addEventListener('focus', now);
  document.addEventListener('visibilitychange', now);
  return () => {
    clearTimeout(timer);
    clearInterval(polling);
    changes.unsubscribe();
    window.removeEventListener('focus', now);
    document.removeEventListener('visibilitychange', now);
  };
}

/**
 * Start sharing this file, whose current contents are `text`. With `restore`, first replace the
 * app's data with it; otherwise the file is written from what is here. Call from a click, which
 * the permission prompt needs.
 */
export async function adoptFile(handle: FileSystemFileHandle, text: string, restore?: Restore) {
  if ((await handle.queryPermission(WRITE)) !== 'granted') await handle.requestPermission(WRITE);
  await locked(async () => {
    await db.settings.delete(META);
    if (restore) {
      await importBackup(restore);
      // Take the file's change times with its rows, so joining changes nothing.
      await putMeta(fileMeta(await readData(), parseSync(text)));
    }
    // A file being overwritten is marked as seen, so it isn't merged back in.
    await putLink({ handle, fileHash: await hash(text), dataHash: null, savedAt: restore ? Date.now() : null });
  });
  await save();
}

export async function resume() {
  const link = await getLink();
  await link?.handle.requestPermission(WRITE);
  await save();
}

export async function stopSaving() {
  await locked(async () => {
    await db.settings.delete(KEY);
    await db.settings.delete(META);
    set({ status: 'off', fileName: '', savedAt: null, error: '' });
  });
}
