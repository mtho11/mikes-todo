import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { db } from '../db/db';
import type { Area, Attachment, CalendarEvent, DateStr, Heading, ID, Project, RepeatRule, Tag, Task } from '../db/schema';
import type { Ctx } from '../domain/lists';
import { useToday } from '../hooks/useToday';
import { useUI } from './ui';

export interface Data {
  today: DateStr;
  tasks: Task[];
  projects: Project[];
  areas: Area[];
  headings: Heading[];
  tags: Tag[];
  rules: RepeatRule[];
  /** Earliest first, including trashed ones. */
  events: CalendarEvent[];
  /** By the to-do or project they belong to, oldest first. */
  attachments: Map<ID, Attachment[]>;
  taskMap: Map<ID, Task>;
  projectMap: Map<ID, Project>;
  areaMap: Map<ID, Area>;
  tagMap: Map<ID, Tag>;
}

const DataContext = createContext<Data | null>(null);
const byOrder = <T extends { order: number }>(rows: T[]) => rows.sort((a, b) => a.order - b.order);
const byId = <T extends { id: ID }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]));

export function DataProvider({ children }: { children: ReactNode }) {
  const today = useToday();
  const rows = useLiveQuery(() =>
    Promise.all([
      db.tasks.toArray(), db.projects.toArray(), db.areas.toArray(),
      db.headings.toArray(), db.tags.toArray(), db.rules.toArray(),
      db.attachments.toArray(), db.events.toArray(),
    ]),
  );
  const data = useMemo<Data | null>(() => {
    if (!rows) return null;
    const [tasks, projects, areas, headings, tags, rules, files, events] = rows;
    events.sort((a, b) => a.startDate.localeCompare(b.startDate) || a.createdAt - b.createdAt);
    const attachments = new Map<ID, Attachment[]>();
    for (const a of files.sort((x, y) => x.createdAt - y.createdAt))
      attachments.set(a.ownerId, [...(attachments.get(a.ownerId) ?? []), a]);
    byOrder(tasks);
    byOrder(projects);
    byOrder(areas);
    byOrder(headings);
    byOrder(tags);
    return {
      today, tasks, projects, areas, headings, tags, rules, attachments, events,
      taskMap: byId(tasks), projectMap: byId(projects), areaMap: byId(areas), tagMap: byId(tags),
    };
  }, [rows, today]);

  if (!data) return null;
  return <DataContext.Provider value={data}>{children}</DataContext.Provider>;
}

export function useData(): Data {
  const data = useContext(DataContext);
  if (!data) throw new Error('useData outside DataProvider');
  return data;
}

/** To-dos as the lists should place them, plus the context to test membership. */
export function usePlaced(): { tasks: Task[]; ctx: Ctx } {
  const { tasks, projectMap, today } = useData();
  const pinned = useUI((s) => s.pinned);
  const lingering = useUI((s) => s.lingering);
  return useMemo(() => {
    const placed = pinned
      ? tasks.map((t) => (t.id === pinned.id ? { ...pinned, trashedAt: t.trashedAt, title: t.title } : t))
      : tasks;
    return { tasks: placed, ctx: { today, projects: projectMap, lingering } };
  }, [tasks, projectMap, today, pinned, lingering]);
}
