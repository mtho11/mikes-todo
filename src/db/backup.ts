import { isValid, parseISO } from 'date-fns';
import { db } from './db';
import { clearHistory, TABLES, type TableName } from './history';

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
    id: str, title: str, notes: str, markdown: optional(bool), status, completedAt: nullable(num), trashedAt: nullable(num),
    bucket: oneOf('inbox', 'anytime', 'someday'), startDate: nullable(date), evening: bool, deadline: nullable(date),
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
      title: str, notes: str, markdown: optional(bool), ...filing, tagIds: list(str), checklist, evening: bool,
      reminder: nullable(time), deadlineOffset: nullable(num),
    }),
  },
};

export type Backup = Record<TableName, Record<string, unknown>[]>;

/** Every row of every table, in a stable order. */
export async function readData(): Promise<Backup> {
  return db.transaction('r', TABLES.map((t) => db.table(t)), async () => {
    const rows = await Promise.all(TABLES.map((t) => db.table(t).toArray()));
    return Object.fromEntries(TABLES.map((t, i) => [t, rows[i]])) as Backup;
  });
}

/** The contents of a backup file. */
export function backupText(data: Backup): string {
  return JSON.stringify({ app: 'mikes-todo', version: 1, exportedAt: new Date().toISOString(), data }, null, 2);
}

export async function exportBackup(): Promise<string> {
  return backupText(await readData());
}

/** Read a backup file, throwing a readable error if anything in it is wrong. */
export function parseBackup(text: string): Backup {
  let file: { app?: unknown; version?: unknown; data?: Record<string, unknown> };
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (file?.app !== 'mikes-todo' || !file.data) throw new Error('That is not a mikes-todo backup.');
  if (file.version !== 1) throw new Error('That backup was made by a newer version of mikes-todo.');

  const backup = {} as Backup;
  for (const table of TABLES) {
    const rows = file.data[table];
    if (!Array.isArray(rows) || !rows.every(shape(SHAPES[table])))
      throw new Error(`The backup is damaged: "${table}" has missing or invalid entries.`);
    backup[table] = rows as Record<string, unknown>[];
  }
  return backup;
}

/** Replace everything with the backup. All or nothing. */
export async function importBackup(backup: Backup) {
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const table of TABLES) {
      await db.table(table).clear();
      await db.table(table).bulkAdd(backup[table]);
    }
  });
  clearHistory();
}
