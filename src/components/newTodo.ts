import { createEvent, createTask, whenPatch } from '../db/actions';
import { db } from '../db/db';
import type { Task } from '../db/schema';
import { plusDays, todayStr } from '../domain/dates';
import { navigate, open, openEvent, useUI } from '../state/ui';

/** A new to-do that belongs to whatever you're looking at; in Events, a new event. */
export async function newTodo() {
  if (useUI.getState().view.type === 'events') return openEvent((await createEvent()).id);
  if (['logbook', 'trash'].includes(useUI.getState().view.type)) navigate({ type: 'inbox' });
  const { view, tagFilter, statusFilter, selected } = useUI.getState();
  const today = todayStr();
  let fields: Partial<Task> = {};

  if (view.type === 'today') fields = whenPatch({ type: 'today' }, today);
  else if (view.type === 'upcoming') fields = whenPatch({ type: 'date', date: plusDays(today, 1) }, today);
  else if (view.type === 'anytime' || view.type === 'someday') fields = { bucket: view.type };
  else if (view.type === 'area') fields = { areaId: view.id };
  else if (view.type === 'project') {
    const near = selected[0] ? await db.tasks.get(selected[0]) : undefined;
    fields = { projectId: view.id, headingId: near?.projectId === view.id ? near.headingId : null };
  }
  if (tagFilter) fields.tagIds = [tagFilter];
  if (statusFilter === 'done') useUI.setState({ statusFilter: null });
  else if (statusFilter) fields.progress = statusFilter;
  open(await createTask(fields));
}
