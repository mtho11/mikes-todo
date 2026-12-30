import type { Task } from '../db/schema';
import { useData } from '../state/data';
import { setTagFilter, useUI } from '../state/ui';

export const filterByTag = (tasks: Task[], tag: string | null) =>
  tag ? tasks.filter((t) => t.tagIds.includes(tag)) : tasks;

export function TagBar({ tasks }: { tasks: Task[] }) {
  const { tags } = useData();
  const active = useUI((s) => s.tagFilter);
  const used = tags.filter((tag) => tag.id === active || tasks.some((t) => t.tagIds.includes(tag.id)));
  if (!used.length) return null;
  return (
    <div className="tag-bar">
      <button className={`tag-filter ${active ? '' : 'on'}`} onClick={() => setTagFilter(null)}>All</button>
      {used.map((t) => (
        <button key={t.id} className={`tag-filter ${active === t.id ? 'on' : ''}`} onClick={() => setTagFilter(active === t.id ? null : t.id)}>
          {t.title}
        </button>
      ))}
    </div>
  );
}
