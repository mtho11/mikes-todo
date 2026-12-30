import type { DateStr, ID, Project, Task } from '../db/schema';
import { toStr } from './dates';

export type ListName = 'inbox' | 'today' | 'upcoming' | 'events' | 'anytime' | 'someday' | 'logbook' | 'trash';

export interface Ctx {
  today: DateStr;
  projects: Map<ID, Project>;
  /** Just-completed to-dos that stay on screen for a moment. */
  lingering?: ReadonlySet<ID>;
}

const projectOf = (t: Task, ctx: Ctx) => (t.projectId ? ctx.projects.get(t.projectId) : undefined);

export function isVisible(t: Task, ctx: Ctx): boolean {
  if (t.trashedAt != null || projectOf(t, ctx)?.trashedAt != null) return false;
  return t.status === 'open' || !!ctx.lingering?.has(t.id);
}

export function isDueToday(t: Pick<Task, 'startDate' | 'deadline'>, today: DateStr): boolean {
  return (!!t.startDate && t.startDate <= today) || (!!t.deadline && t.deadline <= today);
}

/** The Upcoming day a to-do sits under, if any. */
export function upcomingDate(t: Task, today: DateStr): DateStr | null {
  if (t.startDate) return t.startDate > today ? t.startDate : null;
  return t.deadline && t.deadline > today ? t.deadline : null;
}

/**
 * The completed to-dos a list would hold if they were still open, for filtering by Done.
 * Today only counts what was finished today.
 */
export function doneInList(list: ListName, t: Task, ctx: Ctx): boolean {
  if (t.status !== 'completed') return false;
  if (list === 'logbook' || list === 'trash') return inList(list, t, ctx);
  if (list === 'today' && (t.completedAt == null || toStr(new Date(t.completedAt)) !== ctx.today)) return false;
  return inList(list, { ...t, status: 'open' }, ctx);
}

export function inList(list: ListName, t: Task, ctx: Ctx): boolean {
  // Events are not to-dos.
  if (list === 'events') return false;
  if (list === 'trash') return t.trashedAt != null;
  if (list === 'logbook')
    return t.status !== 'open' && t.trashedAt == null && projectOf(t, ctx)?.trashedAt == null;
  if (!isVisible(t, ctx)) return false;

  const project = projectOf(t, ctx);
  const dormant = !!project && (project.bucket === 'someday' || (!!project.startDate && project.startDate > ctx.today));

  switch (list) {
    case 'inbox':
      return t.bucket === 'inbox';
    case 'today':
      return isDueToday(t, ctx.today);
    case 'upcoming':
      return upcomingDate(t, ctx.today) != null;
    case 'anytime':
      return t.bucket === 'anytime' && !(t.startDate && t.startDate > ctx.today) && !dormant;
    case 'someday':
      return t.bucket === 'someday' && !t.startDate && !isDueToday(t, ctx.today) && project?.bucket !== 'someday';
  }
}
