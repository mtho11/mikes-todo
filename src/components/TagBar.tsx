import type { Task } from '../db/schema';
import { STATUSES, statusOf } from '../domain/status';
import { useData } from '../state/data';
import { setStatusFilter, setTagFilter, useUI } from '../state/ui';
import { STATUS_META, StatusIcon } from './status';

/**
 * The tag and status filters together. `done` holds the completed to-dos of this view,
 * which are only shown when filtering by Done.
 */
export function useFilters(tasks: Task[], done: Task[] = []) {
  const tag = useUI((s) => s.tagFilter);
  const status = useUI((s) => s.statusFilter);
  const openId = useUI((s) => s.openId);
  const byTag = (list: Task[]) => (tag ? list.filter((t) => t.tagIds.includes(tag)) : list);
  const all = [...tasks, ...done.filter((t) => !tasks.some((o) => o.id === t.id))];
  // The open card stays put while its status is being changed.
  const shown = byTag(status ? all.filter((t) => statusOf(t) === status || t.id === openId) : tasks);
  return { shown, all };
}

export function TagBar({ tasks }: { tasks: Task[] }) {
  const { tags } = useData();
  const active = useUI((s) => s.tagFilter);
  const status = useUI((s) => s.statusFilter);
  const used = tags.filter((tag) => tag.id === active || tasks.some((t) => t.tagIds.includes(tag.id)));
  const statuses = STATUSES.filter((s) => s === status || tasks.some((t) => statusOf(t) === s));
  if (!used.length && !statuses.length) return null;
  return (
    <div className="filters">
      {statuses.length > 0 && (
        <div className="tag-bar" role="group" aria-label="Filter by status">
          <button className={`tag-filter ${status ? '' : 'on'}`} aria-pressed={!status} onClick={() => setStatusFilter(null)}>Any status</button>
          {statuses.map((s) => (
            <button key={s} className={`tag-filter ${status === s ? 'on' : ''}`} aria-pressed={status === s} onClick={() => setStatusFilter(status === s ? null : s)}>
              <StatusIcon status={s} size={12} /> {STATUS_META[s].label}
            </button>
          ))}
        </div>
      )}
      {used.length > 0 && (
        <div className="tag-bar" role="group" aria-label="Filter by tag">
          <button className={`tag-filter ${active ? '' : 'on'}`} onClick={() => setTagFilter(null)}>All tags</button>
          {used.map((t) => (
            <button key={t.id} className={`tag-filter ${active === t.id ? 'on' : ''}`} onClick={() => setTagFilter(active === t.id ? null : t.id)}>
              {t.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
