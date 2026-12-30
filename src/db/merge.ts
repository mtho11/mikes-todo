/**
 * Combines the data here with the data in a shared file. Every row carries the time it last
 * changed, and a deleted row leaves that time behind, so the newer side wins row by row.
 * Nothing counts as deleted just because one side doesn't have it.
 */
import type { Backup } from './backup';
import { TABLES, type TableName } from './history';
import type { ID } from './schema';

export interface Stamp {
  at: number;
  /** Fingerprint of the row; null once it is deleted. */
  h: string | null;
}
export type Meta = Record<TableName, Record<ID, Stamp>>;

/** The times as stored in a file, beside the rows themselves. */
export interface SyncBlock {
  at: Partial<Record<TableName, Record<ID, number>>>;
  gone: Partial<Record<TableName, Record<ID, number>>>;
}

type Row = Record<string, unknown>;

const stable = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(stable).join()}]`;
  if (v && typeof v === 'object')
    return `{${Object.keys(v).sort().filter((k) => (v as Row)[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stable((v as Row)[k])}`).join()}}`;
  return JSON.stringify(v) ?? 'null';
};

/** A short synchronous hash: this runs inside database transactions, which can't wait. */
export function fingerprint(row: unknown): string {
  const text = stable(row);
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${(b >>> 0).toString(36)}.${(a >>> 0).toString(36)}`;
}

const emptyMeta = () => Object.fromEntries(TABLES.map((t) => [t, {}])) as Meta;

/**
 * Note when each row last changed, by comparing with what was noted before. With nothing noted
 * yet, rows date from when they were made, so an old list doesn't override newer edits.
 */
export function stamp(data: Backup, before: Meta | undefined, now: number): Meta {
  const meta = emptyMeta();
  for (const table of TABLES) {
    const old = before?.[table] ?? {};
    for (const row of data[table]) {
      const id = row.id as ID;
      const h = fingerprint(row);
      const prev = old[id];
      let at: number;
      if (prev) at = prev.h === h ? prev.at : Math.max(now, prev.at + 1);
      // Repeat copies (ids with a colon) are made by every device; a real edit or deletion beats them.
      else if (id.includes(':')) at = 1;
      else at = before ? now : ((row.createdAt as number | undefined) ?? 0);
      meta[table][id] = { at, h };
    }
    for (const [id, prev] of Object.entries(old))
      if (!meta[table][id]) meta[table][id] = prev.h === null ? prev : { at: Math.max(now, prev.at + 1), h: null };
  }
  return meta;
}

/** The stamps for data read from a file. */
export function fileMeta(data: Backup, sync: SyncBlock): Meta {
  const meta = emptyMeta();
  for (const table of TABLES) {
    for (const row of data[table]) meta[table][row.id as ID] = { at: sync.at[table]?.[row.id as ID] ?? 0, h: fingerprint(row) };
    for (const [id, at] of Object.entries(sync.gone[table] ?? {})) meta[table][id] ??= { at, h: null };
  }
  return meta;
}

export function syncBlock(meta: Meta): SyncBlock {
  const block: SyncBlock = { at: {}, gone: {} };
  for (const table of TABLES) {
    const entries = Object.entries(meta[table]).sort(([a], [b]) => a.localeCompare(b));
    block.at[table] = Object.fromEntries(entries.filter(([, s]) => s.h !== null).map(([id, s]) => [id, s.at]));
    block.gone[table] = Object.fromEntries(entries.filter(([, s]) => s.h === null).map(([id, s]) => [id, s.at]));
  }
  return block;
}

/** The stamps in a backup file. Files without any (plain backups) count as oldest. */
export function parseSync(text: string): SyncBlock {
  const sync = (JSON.parse(text) as { sync?: Partial<SyncBlock> }).sync;
  const clean = (part: SyncBlock['at'] | undefined) =>
    Object.fromEntries(TABLES.map((t) => [t, Object.fromEntries(
      Object.entries(part?.[t] ?? {}).filter(([, at]) => typeof at === 'number' && Number.isFinite(at)),
    )])) as SyncBlock['at'];
  return { at: clean(sync?.at), gone: clean(sync?.gone) };
}

export interface Side {
  data: Backup;
  meta: Meta;
}

export function merge(mine: Side, theirs: Side): Side {
  const meta = emptyMeta();
  const data = {} as Backup;
  for (const table of TABLES) {
    const rows = [mine, theirs].map((side) => new Map(side.data[table].map((r) => [r.id as ID, r])));
    data[table] = [];
    const ids = [...new Set([...Object.keys(mine.meta[table]), ...Object.keys(theirs.meta[table])])].sort();
    for (const id of ids) {
      const a = mine.meta[table][id];
      const b = theirs.meta[table][id];
      // On a tie both devices must choose alike, or they would keep rewriting the file.
      const useTheirs = !a || (!!b && (b.at > a.at || (b.at === a.at && String(b.h) > String(a.h))));
      const winner = useTheirs ? b : a;
      meta[table][id] = winner;
      const row = rows[useTheirs ? 1 : 0].get(id);
      if (winner.h !== null && row) data[table].push(row);
    }
  }
  return { data, meta };
}

/** Unfile anything left pointing at something another device deleted. */
export function repair(data: Backup): Backup {
  const ids = (table: TableName) => new Set(data[table].map((r) => r.id as ID));
  const [projects, areas, headings, tags] = [ids('projects'), ids('areas'), ids('headings'), ids('tags')];
  const fix = (row: Row) => {
    const patch: Row = {};
    for (const [key, known] of [['projectId', projects], ['areaId', areas], ['headingId', headings]] as const)
      if (row[key] && !known.has(row[key] as ID)) patch[key] = null;
    if (patch.projectId === null) patch.headingId = null;
    const kept = (row.tagIds as ID[]).filter((t) => tags.has(t));
    if (kept.length !== (row.tagIds as ID[]).length) patch.tagIds = kept;
    return Object.keys(patch).length ? { ...row, ...patch } : row;
  };
  return { ...data, tasks: data.tasks.map(fix), projects: data.projects.map(fix) };
}

/** Whether two sides hold the same rows, changed at the same times. */
export const same = (a: Meta, b: Meta) => stable(syncBlock(a)) === stable(syncBlock(b))
  && TABLES.every((t) => Object.entries(a[t]).every(([id, s]) => b[t][id]?.h === s.h));
