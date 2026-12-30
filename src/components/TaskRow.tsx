import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Bell, FileText, Flag, ListChecks, Moon, Paperclip, Repeat, Star } from 'lucide-react';
import type { MouseEvent } from 'react';
import type { Task } from '../db/schema';
import { dayLabel, deadlineLabel, endOf, spanLabel } from '../domain/dates';
import { statusOf } from '../domain/status';
import { useData } from '../state/data';
import { changeStatus, open, openPicker, select, useUI } from '../state/ui';
import { Checkbox } from './common';
import type { Section } from './sections';
import { StatusIcon } from './status';

export interface RowOptions {
  /** Show the When date (or Today star) before the title. */
  showWhen?: boolean;
  /** Show which project or area the to-do belongs to. */
  showParent?: boolean;
}

export function visibleIds(): string[] {
  return [...document.querySelectorAll<HTMLElement>('[data-task-id]')].map((el) => el.dataset.taskId!);
}

function clickSelect(e: MouseEvent, id: string) {
  const { selected, openId } = useUI.getState();
  if (openId) useUI.setState({ openId: null, pinned: null });
  if (e.metaKey || e.ctrlKey) {
    select(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  } else if (e.shiftKey && selected.length) {
    const ids = visibleIds();
    const [a, b] = [ids.indexOf(selected[0]), ids.indexOf(id)].sort((x, y) => x - y);
    const range = ids.slice(a, b + 1);
    select([selected[0], ...range.filter((x) => x !== selected[0])]);
  } else select([id]);
}

export function TaskRow({ task, section, show }: { task: Task; section: Section; show: RowOptions }) {
  const { today, projectMap, areaMap, tagMap, attachments } = useData();
  const selected = useUI((s) => s.selected.includes(task.id));
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: { type: 'task', section },
  });

  const parent = task.projectId ? projectMap.get(task.projectId) : task.areaId ? areaMap.get(task.areaId) : undefined;
  const end = endOf(task);
  const progress = statusOf(task);
  const overdue = !!task.deadline && task.deadline <= today;

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      data-task-id={task.id}
      className={`row ${selected ? 'selected' : ''} ${task.status !== 'open' ? 'done' : ''}`}
      style={{ transform: CSS.Translate.toString(transform), transition, opacity: isDragging ? 0.3 : 1 }}
      onClick={(e) => clickSelect(e, task.id)}
      onDoubleClick={() => open(task)}
      onContextMenu={(e) => {
        e.preventDefault();
        const ids = useUI.getState().selected.includes(task.id) ? useUI.getState().selected : [task.id];
        select(ids);
        openPicker('menu', ids, { x: e.clientX, y: e.clientY });
      }}
    >
      <Checkbox
        status={task.status}
        onClick={(alt) => changeStatus([task.id], task.status !== 'open' ? 'open' : alt ? 'canceled' : 'completed')}
      />
      <div className="row-main">
        <div className="row-line">
          {show.showWhen && !end && task.startDate && task.startDate > today && <span className="when">{dayLabel(task.startDate, today)}</span>}
          {show.showWhen && task.startDate && task.startDate <= today &&
            (task.evening && task.startDate === today
              ? <Moon className="moon" size={13} />
              : <Star className="star" size={13} />)}
          {end && <span className="when">{spanLabel(task.startDate!, end, today)}</span>}
          {progress && <StatusIcon status={progress} />}
          <span className={`row-title ${task.title ? '' : 'placeholder'}`}>{task.title || 'New To-Do'}</span>
          {task.repeatId && <Repeat className="meta" size={12} />}
          {task.reminder && <Bell className="meta" size={12} />}
          {task.notes && <FileText className="meta" size={12} />}
          {attachments.has(task.id) && <Paperclip className="meta" size={12} />}
          {task.checklist.length > 0 && <ListChecks className="meta" size={13} />}
          {task.tagIds.map((id) => <span key={id} className="chip">{tagMap.get(id)?.title}</span>)}
        </div>
        {show.showParent && parent && <div className="row-parent">{parent.title || 'Untitled'}</div>}
      </div>
      {task.deadline && (
        <span className={`deadline ${overdue ? 'due' : ''}`}>
          <Flag size={12} /> {deadlineLabel(task.deadline, today)}
        </span>
      )}
    </div>
  );
}
