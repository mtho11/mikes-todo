import { db } from './db';
import type { ID, Rows } from './schema';

export const TABLES = ['tasks', 'projects', 'areas', 'headings', 'tags', 'rules', 'attachments', 'events'] as const;
export type TableName = (typeof TABLES)[number];

interface Change {
  table: TableName;
  id: ID;
  before: unknown;
  after: unknown;
}
interface Entry {
  changes: Change[];
  key?: string;
  at: number;
}

let undoStack: Entry[] = [];
let redoStack: Entry[] = [];
const LIMIT = 100;
const MERGE_MS = 3000;

type Store = Record<TableName, Map<ID, unknown>>;

/**
 * An in-memory view of the data for one action. Actions read and write it
 * synchronously (awaiting between IndexedDB calls can lose the transaction).
 */
export class Tx {
  changes = new Map<string, Change>();
  private store: Store;

  constructor(store: Store) {
    this.store = store;
  }

  get<T extends TableName>(table: T, id: ID): Rows[T] | undefined {
    return this.store[table].get(id) as Rows[T] | undefined;
  }

  all<T extends TableName>(table: T): Rows[T][] {
    return [...this.store[table].values()] as Rows[T][];
  }

  private track(table: TableName, id: ID, after: unknown) {
    const key = `${table}:${id}`;
    const change = this.changes.get(key);
    if (change) change.after = after;
    else this.changes.set(key, { table, id, before: this.store[table].get(id), after });
    if (after === undefined) this.store[table].delete(id);
    else this.store[table].set(id, after);
  }

  put<T extends TableName>(table: T, row: Rows[T]) {
    this.track(table, row.id, row);
  }

  patch<T extends TableName>(table: T, id: ID, patch: Partial<Rows[T]>) {
    const row = this.get(table, id);
    if (row) this.put(table, { ...row, ...patch });
  }

  delete(table: TableName, id: ID) {
    this.track(table, id, undefined);
  }
}

const allTables = () => TABLES.map((t) => db.table(t));

async function write(changes: Change[], side: 'before' | 'after') {
  for (const table of TABLES) {
    const mine = changes.filter((c) => c.table === table);
    const puts = mine.filter((c) => c[side] !== undefined).map((c) => c[side]);
    const deletes = mine.filter((c) => c[side] === undefined).map((c) => c.id);
    if (puts.length) await db.table(table).bulkPut(puts);
    if (deletes.length) await db.table(table).bulkDelete(deletes);
  }
}

export async function mutate<R>(
  fn: (tx: Tx) => R,
  opts: { key?: string; record?: boolean } = {},
): Promise<R> {
  let tx!: Tx;
  let result!: R;
  await db.transaction('rw', allTables(), async () => {
    const rows = await Promise.all(TABLES.map((t) => db.table(t).toArray()));
    tx = new Tx(
      Object.fromEntries(TABLES.map((t, i) => [t, new Map(rows[i].map((r) => [r.id, r]))])) as Store,
    );
    result = fn(tx);
    await write([...tx.changes.values()], 'after');
  });
  if (opts.record !== false && tx.changes.size) push([...tx.changes.values()], opts.key);
  return result;
}

function push(changes: Change[], key?: string) {
  redoStack = [];
  const last = undoStack.at(-1);
  if (key && last?.key === key && Date.now() - last.at < MERGE_MS) {
    for (const c of changes) {
      const existing = last.changes.find((e) => e.table === c.table && e.id === c.id);
      if (existing) existing.after = c.after;
      else last.changes.push(c);
    }
    last.at = Date.now();
    return;
  }
  undoStack.push({ changes, key, at: Date.now() });
  if (undoStack.length > LIMIT) undoStack.shift();
}

function apply(entry: Entry, side: 'before' | 'after') {
  return db.transaction('rw', allTables(), () => write(entry.changes, side));
}

export async function undo(): Promise<boolean> {
  const entry = undoStack.pop();
  if (!entry) return false;
  await apply(entry, 'before');
  entry.key = undefined;
  redoStack.push(entry);
  return true;
}

export async function redo(): Promise<boolean> {
  const entry = redoStack.pop();
  if (!entry) return false;
  await apply(entry, 'after');
  undoStack.push(entry);
  return true;
}

export function clearHistory() {
  undoStack = [];
  redoStack = [];
}

/** Forget the entries that only concern one row (used for abandoned blank to-dos). */
export function forget(id: ID) {
  const keep = (e: Entry) => e.changes.some((c) => c.id !== id);
  undoStack = undoStack.filter(keep);
  redoStack = redoStack.filter(keep);
}
