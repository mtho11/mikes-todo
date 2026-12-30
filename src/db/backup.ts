import { isValid, parseISO } from 'date-fns';
import { db } from './db';
import { clearHistory, TABLES, type TableName } from './history';
import type { StoredFile } from './schema';

type Check = (v: unknown) => boolean;
type Shape = Record<string, Check>;

const str: Check = (v) => typeof v === 'string';
const num: Check = (v) => typeof v === 'number' && Number.isFinite(v);
const bool: Check = (v) => typeof v === 'boolean';
const nullable = (c: Check): Check => (v) => v === null || c(v);
const oneOf = (...values: unknown[]): Check => (v) => values.includes(v);
const optional = (c: Check): Check => (v) => v === undefined || c(v);
const list = (c: Check): Check => (v) => Array.isArray(v) && v.every(c);
const date: Check = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && isValid(parseISO(v));
const time: Check = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const shape = (s: Shape): Check => (v) =>
  !!v && typeof v === 'object' && Object.entries(s).every(([k, c]) => c((v as Record<string, unknown>)[k]));

const status = oneOf('open', 'completed', 'canceled');
const progress = oneOf('in-progress', 'priority');
const checklist = list(shape({ id: str, title: str, done: bool }));
const filing: Shape = { areaId: nullable(str), projectId: nullable(str), headingId: nullable(str) };
const repeat: Shape = {
  mode: oneOf('schedule', 'completion'),
  unit: oneOf('day', 'week', 'month', 'year'),
  interval: (v) => Number.isInteger(v) && (v as number) >= 1,
  weekdays: list(oneOf(0, 1, 2, 3, 4, 5, 6)),
};

const SHAPES: Record<TableName, Shape> = {
  tasks: {
    id: str, title: str, notes: str, markdown: optional(bool), status, progress: optional(nullable(progress)), completedAt: nullable(num), trashedAt: nullable(num),
    bucket: oneOf('inbox', 'anytime', 'someday'), startDate: nullable(date), evening: bool, endDate: optional(nullable(date)), deadline: nullable(date),
    reminder: nullable(time), remindedAt: nullable(str), ...filing, tagIds: list(str), checklist,
    repeatId: nullable(str), spawnedFrom: nullable(str), order: num, todayOrder: num, createdAt: num,
  },
  projects: {
    id: str, title: str, notes: str, markdown: optional(bool), areaId: nullable(str), status, completedAt: nullable(num), trashedAt: nullable(num),
    bucket: oneOf('anytime', 'someday'), startDate: nullable(date), deadline: nullable(date), tagIds: list(str),
    order: num, createdAt: num,
  },
  areas: { id: str, title: str, order: num },
  headings: { id: str, projectId: str, title: str, order: num },
  tags: { id: str, title: str, order: num },
  rules: {
    id: str, ...repeat, anchor: date, nextDate: nullable(date),
    template: shape({
      title: str, notes: str, markdown: optional(bool), progress: optional(nullable(progress)), ...filing, tagIds: list(str), checklist, evening: bool,
      reminder: nullable(time), deadlineOffset: nullable(num), endOffset: optional(nullable(num)),
    }),
  },
  attachments: { id: str, ownerId: str, fileId: str, name: str, type: str, size: num, createdAt: num },
  events: {
    id: str, title: str, notes: str, markdown: optional(bool), startDate: date, endDate: nullable(date),
    trashedAt: nullable(num), createdAt: num,
  },
};

export type Backup = Record<TableName, Record<string, unknown>[]>;
/** A backup as read from a file, with the contents of its attachments. */
export type Restore = Backup & { files: StoredFile[] };

/** Every row of every table, in a stable order. Attached files are listed, not loaded. */
export async function readData(): Promise<Backup> {
  return db.transaction('r', TABLES.map((t) => db.table(t)), async () => {
    const rows = await Promise.all(TABLES.map((t) => db.table(t).toArray()));
    return Object.fromEntries(TABLES.map((t, i) => [t, rows[i]])) as Backup;
  });
}

function toBase64(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < view.length; i += 0x8000) binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
  return btoa(binary);
}

const fromBase64 = (text: string): ArrayBuffer => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer;

/** The contents of a backup file. */
export async function backupText(data: Backup, sync?: unknown): Promise<string> {
  const ids = [...new Set(data.attachments.map((a) => a.fileId as string))];
  const files = (await db.files.bulkGet(ids)).flatMap((f) => (f ? [{ id: f.id, data: toBase64(f.bytes) }] : []));
  // Raised only when the file holds something, so an older copy of the app refuses rather than drops it.
  const version = data.events.length ? 3 : files.length ? 2 : 1;
  return JSON.stringify(
    { app: 'mikes-todo', version, exportedAt: new Date().toISOString(), data: { ...data, files }, sync },
    null,
    2,
  );
}

export async function exportBackup(): Promise<string> {
  return backupText(await readData());
}

/** Read a backup file, throwing a readable error if anything in it is wrong. */
export function parseBackup(text: string): Restore {
  let file: { app?: unknown; version?: unknown; data?: Record<string, unknown> };
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (file?.app !== 'mikes-todo' || !file.data) throw new Error('That is not a mikes-todo backup.');
  if (file.version !== 1 && file.version !== 2 && file.version !== 3) throw new Error('That backup was made by a newer version of mikes-todo.');

  const damaged = (table: string) => new Error(`The backup is damaged: "${table}" has missing or invalid entries.`);
  const backup = {} as Restore;
  for (const table of TABLES) {
    // Backups made before attachments or events existed have none.
    const added = (table === 'attachments' && file.version === 1) || (table === 'events' && file.version !== 3);
    const rows = file.data[table] ?? (added ? [] : undefined);
    if (!Array.isArray(rows) || !rows.every(shape(SHAPES[table]))) throw damaged(table);
    backup[table] = rows as Record<string, unknown>[];
  }

  const files = file.data.files ?? [];
  if (!Array.isArray(files) || !files.every(shape({ id: str, data: str }))) throw damaged('files');
  try {
    backup.files = (files as { id: string; data: string }[]).map((f) => ({ id: f.id, bytes: fromBase64(f.data) }));
  } catch {
    throw damaged('files');
  }
  const found = new Set(backup.files.map((f) => f.id));
  if (!backup.attachments.every((a) => found.has(a.fileId as string))) throw damaged('files');
  return backup;
}

/** Replace everything with the backup. All or nothing. */
export async function importBackup(backup: Restore) {
  await db.transaction('rw', [...TABLES.map((t) => db.table(t)), db.files], async () => {
    for (const table of TABLES) {
      await db.table(table).clear();
      await db.table(table).bulkAdd(backup[table]);
    }
    // Files only ever accumulate here; unused ones are cleared at the next start.
    await db.files.bulkPut(backup.files);
  });
  clearHistory();
}
