import {
  closestCenter, pointerWithin, type CollisionDetection, type DragEndEvent,
} from '@dnd-kit/core';
import { moveTasks, reorder, setStatus, setWhen, trashProject, trashTasks, updateProject } from '../db/actions';
import type { Project } from '../db/schema';
import { plusDays, todayStr } from '../domain/dates';
import type { ListName } from '../domain/lists';
import { select, useUI } from '../state/ui';
import type { Section } from './sections';

export const collision: CollisionDetection = (args) => {
  const within = pointerWithin(args);
  if (!within.length) return closestCenter(args);
  // A row is more specific than the section around it.
  return [...within].sort((a, b) => Number(String(a.id).startsWith('section:')) - Number(String(b.id).startsWith('section:')));
};

export const draggedIds = (id: string) => {
  const { selected } = useUI.getState();
  return selected.includes(id) ? selected : [id];
};

function dropOnList(list: ListName, ids: string[]) {
  switch (list) {
    case 'inbox': return moveTasks(ids, { type: 'inbox' });
    case 'today': return setWhen(ids, { type: 'today' });
    case 'upcoming': return setWhen(ids, { type: 'date', date: plusDays(todayStr(), 1) });
    case 'anytime': return setWhen(ids, { type: 'anytime' });
    case 'someday': return setWhen(ids, { type: 'someday' });
    case 'logbook': return setStatus(ids, 'completed');
    case 'trash': return trashTasks(ids);
  }
}

function dropProject(id: string, over: { type: string; id: string; list?: ListName }, projects: Project[]) {
  if (over.type === 'area') return updateProject(id, { areaId: over.id });
  if (over.type === 'sidebar') {
    if (over.list === 'trash') return trashProject(id);
    if (over.list === 'someday') return updateProject(id, { bucket: 'someday', startDate: null });
    if (over.list === 'anytime') return updateProject(id, { bucket: 'anytime', startDate: null });
    return;
  }
  const target = projects.find((p) => p.id === over.id);
  const moved = projects.find((p) => p.id === id);
  if (!target || !moved) return;
  const ids = projects.map((p) => p.id);
  ids.splice(ids.indexOf(target.id), 0, ...ids.splice(ids.indexOf(id), 1));
  void updateProject(id, { areaId: target.areaId });
  return reorder('projects', ids);
}

export function onDragEnd({ active, over }: DragEndEvent, projects: Project[], areaIds: string[]) {
  const from = active.data.current;
  const to = over?.data.current;
  if (!from || !to || active.id === over!.id) return;

  if (from.type === 'project') return void dropProject(String(active.id), to as never, projects);
  if (from.type === 'area') {
    if (to.type !== 'area') return;
    const ids = [...areaIds];
    ids.splice(ids.indexOf(String(over!.id)), 0, ...ids.splice(ids.indexOf(String(active.id)), 1));
    return void reorder('areas', ids);
  }

  const ids = draggedIds(String(active.id));
  if (to.type === 'sidebar') void dropOnList(to.list, ids);
  else if (to.type === 'project') void moveTasks(ids, { type: 'project', id: to.id });
  else if (to.type === 'area') void moveTasks(ids, { type: 'area', id: to.id });
  else {
    const source = from.section as Section;
    const target = to.section as Section;
    const moved = source.id !== target.id;
    if (moved) {
      if (!target.accept) return;
      void target.accept(ids);
    }
    if (!target.order) return;
    const overId = to.type === 'task' ? String(over!.id) : null;
    if (overId && ids.includes(overId)) return;
    const current = target.tasks.map((t) => t.id);
    const rest = current.filter((id) => !ids.includes(id));
    let at = overId ? rest.indexOf(overId) : rest.length;
    // Dragging downward within a list drops after the row under the pointer.
    if (!moved && overId && current.indexOf(String(active.id)) < current.indexOf(overId)) at += 1;
    rest.splice(at, 0, ...ids);
    void reorder('tasks', rest, target.order);
  }
  select(ids);
}
