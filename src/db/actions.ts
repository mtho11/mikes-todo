import { daysBetween, endOf, plusDays, todayStr } from '../domain/dates';
import { afterCompletion, nextOccurrence } from '../domain/repeat';
import { clearHistory, forget, mutate, type Tx } from './history';
import type {
  Area, CalendarEvent, DateStr, Heading, ID, Progress, Project, RepeatConfig, RepeatRule, Status, Tag, Task, TaskTemplate,
} from './schema';

export const newId = () => crypto.randomUUID();

let lastOrder = 0;
export const nextOrder = () => (lastOrder = Math.max(Date.now(), lastOrder + 1));

export function blankTask(fields: Partial<Task> = {}): Task {
  const order = nextOrder();
  const task: Task = {
    id: newId(), title: '', notes: '', status: 'open', completedAt: null, trashedAt: null,
    bucket: 'inbox', startDate: null, evening: false, deadline: null, reminder: null, remindedAt: null,
    areaId: null, projectId: null, headingId: null, tagIds: [], checklist: [], repeatId: null,
    spawnedFrom: null, order, todayOrder: order, createdAt: Date.now(),
    ...fields,
  };
  // Anything scheduled or filed has left the Inbox.
  if (task.bucket === 'inbox' && (task.startDate || task.projectId || task.areaId)) task.bucket = 'anytime';
  return task;
}

/** Give a copy of a to-do the same attached files. */
function copyAttachments(tx: Tx, from: ID, to: ID) {
  for (const a of tx.all('attachments'))
    // A repeat copy gets predictable ids, so two devices making it make the same one.
    if (a.ownerId === from) tx.put('attachments', { ...a, id: to.includes(':') ? `${to}:${a.fileId}` : newId(), ownerId: to });
}

/** Forget the attachments of to-dos and projects that no longer exist. */
function dropOrphans(tx: Tx) {
  for (const a of tx.all('attachments'))
    if (!tx.get('tasks', a.ownerId) && !tx.get('projects', a.ownerId) && !tx.get('events', a.ownerId)) tx.delete('attachments', a.id);
}

function patchTasks(tx: Tx, ids: ID[], patch: (t: Task) => Partial<Task>) {
  for (const id of ids) {
    const t = tx.get('tasks', id);
    if (t) tx.put('tasks', { ...t, ...patch(t) });
  }
}

export async function createTask(fields: Partial<Task> = {}): Promise<Task> {
  const task = blankTask(fields);
  await mutate((tx) => tx.put('tasks', task));
  return task;
}

export function updateTask(id: ID, patch: Partial<Task>, key?: string) {
  return mutate((tx) => tx.patch('tasks', id, patch), { key });
}

/** Remove a to-do that was opened and left completely empty. */
export async function discardIfEmpty(id: ID) {
  const removed = await mutate((tx) => {
    const t = tx.get('tasks', id);
    if (!t || t.title.trim() || t.notes.trim() || t.checklist.some((c) => c.title.trim())) return false;
    if (tx.all('attachments').some((a) => a.ownerId === id)) return false;
    tx.delete('tasks', id);
    return true;
  }, { record: false });
  if (removed) forget(id);
}

export type When =
  | { type: 'today' } | { type: 'evening' } | { type: 'anytime' } | { type: 'someday' }
  /** `end`: a date makes a range, null a single day, and left out keeps the to-do's range length. */
  | { type: 'date'; date: DateStr; end?: DateStr | null };

export function whenPatch(when: When, today = todayStr()): Partial<Task> {
  switch (when.type) {
    case 'today':
      return { bucket: 'anytime', startDate: today, endDate: null, evening: false };
    case 'evening':
      return { bucket: 'anytime', startDate: today, endDate: null, evening: true };
    case 'date': {
      const startDate = when.date < today ? today : when.date;
      return { bucket: 'anytime', startDate, endDate: when.end && when.end > startDate ? when.end : null, evening: false };
    }
    case 'anytime':
      return { bucket: 'anytime', startDate: null, endDate: null, evening: false, reminder: null };
    case 'someday':
      return { bucket: 'someday', startDate: null, endDate: null, evening: false, reminder: null };
  }
}

/** `whenPatch`, adjusted so that moving a to-do around does not lose its range by accident. */
function whenFor(t: Task, when: When, today: DateStr): Partial<Task> {
  const patch = whenPatch(when, today);
  const end = endOf(t);
  if (!end) return patch;
  // Dragged to another day: the whole range moves.
  if (when.type === 'date' && when.end === undefined)
    return { ...patch, endDate: plusDays(patch.startDate!, daysBetween(t.startDate!, end)) };
  // Moved within today, between the day and the evening, while the range is running.
  if ((when.type === 'today' || when.type === 'evening') && t.startDate! <= today && end >= today)
    return { ...patch, endDate: end, startDate: when.type === 'today' ? t.startDate : today };
  return patch;
}

export function setWhen(ids: ID[], when: When, today = todayStr()) {
  return mutate((tx) => patchTasks(tx, ids, (t) => whenFor(t, when, today)));
}

export function setDeadline(ids: ID[], deadline: DateStr | null) {
  return mutate((tx) => patchTasks(tx, ids, () => ({ deadline })));
}

/** A reminder needs a day, so an unscheduled to-do is scheduled for today. */
export function setReminder(ids: ID[], reminder: string | null) {
  return mutate((tx) =>
    patchTasks(tx, ids, (t) =>
      reminder && !t.startDate ? { ...whenPatch({ type: 'today' }), reminder } : { reminder },
    ),
  );
}

export type Destination =
  | { type: 'inbox' } | { type: 'none' }
  | { type: 'project'; id: ID } | { type: 'area'; id: ID } | { type: 'heading'; id: ID | null; projectId: ID };

export function moveTasks(ids: ID[], to: Destination) {
  return mutate((tx) =>
    patchTasks(tx, ids, (t) => {
      const filed = t.bucket === 'inbox' ? 'anytime' : t.bucket;
      const nowhere = { areaId: null, projectId: null, headingId: null };
      switch (to.type) {
        case 'inbox':
          return { ...nowhere, bucket: 'inbox', startDate: null, endDate: null, evening: false, reminder: null };
        case 'none':
          return nowhere;
        case 'project':
          return t.projectId === to.id ? {} : { ...nowhere, projectId: to.id, bucket: filed };
        case 'area':
          return { ...nowhere, areaId: to.id, bucket: filed };
        case 'heading':
          return { ...nowhere, projectId: to.projectId, headingId: to.id, bucket: filed };
      }
    }),
  );
}

function templateFrom(t: Task): TaskTemplate {
  return {
    title: t.title, notes: t.notes, markdown: t.markdown,
    // Priority carries to the next copy; being part-way through does not.
    progress: t.progress === 'priority' ? t.progress : null, areaId: t.areaId, projectId: t.projectId, headingId: t.headingId,
    tagIds: t.tagIds, evening: t.evening, reminder: t.reminder,
    checklist: t.checklist.map((c) => ({ ...c, done: false })),
    deadlineOffset: t.deadline && t.startDate ? daysBetween(t.startDate, t.deadline) : null,
    endOffset: endOf(t) ? daysBetween(t.startDate!, t.endDate!) : null,
  };
}

function fromTemplate(rule: RepeatRule, template: TaskTemplate, date: DateStr, spawnedFrom: ID | null): Task {
  const { deadlineOffset, endOffset, ...fields } = template;
  return blankTask({
    ...fields,
    // The same on every device that makes this copy.
    id: `${rule.id}:${spawnedFrom ? `after:${spawnedFrom.split(':').pop()}` : date}`,
    bucket: 'anytime',
    startDate: date,
    endDate: endOffset ? plusDays(date, endOffset) : null,
    deadline: deadlineOffset == null ? null : plusDays(date, deadlineOffset),
    repeatId: rule.id,
    spawnedFrom,
  });
}

export function setStatus(ids: ID[], status: Status, today = todayStr()) {
  return mutate((tx) => {
    for (const id of ids) {
      const t = tx.get('tasks', id);
      if (!t || t.status === status) continue;
      const wasOpen = t.status === 'open';
      tx.put('tasks', { ...t, status, completedAt: status === 'open' ? null : Date.now() });

      const rule = t.repeatId ? tx.get('rules', t.repeatId) : undefined;
      if (rule?.mode !== 'completion') continue;
      const all = tx.all('tasks');
      if (status === 'open') {
        // Reopening takes back the copy that completing created.
        for (const copy of all)
          if (copy.spawnedFrom === id && copy.status === 'open') tx.delete('tasks', copy.id);
        dropOrphans(tx);
      } else if (wasOpen && !all.some((o) => o.repeatId === rule.id && o.id !== id && o.status === 'open')) {
        const copy = fromTemplate(rule, templateFrom(t), afterCompletion(rule, today), id);
        tx.put('tasks', copy);
        copyAttachments(tx, id, copy.id);
      }
    }
  });
}

export function setProgress(ids: ID[], progress: Progress | null) {
  return mutate((tx) => patchTasks(tx, ids, () => ({ progress })));
}

export function toggleTag(ids: ID[], tagId: ID) {
  return mutate((tx) => {
    const tasks = (tx.all('tasks')).filter((t) => ids.includes(t.id));
    const remove = tasks.every((t) => t.tagIds.includes(tagId));
    patchTasks(tx, ids, (t) => ({
      tagIds: remove ? t.tagIds.filter((x) => x !== tagId) : [...new Set([...t.tagIds, tagId])],
    }));
  });
}

export function trashTasks(ids: ID[]) {
  return mutate((tx) => patchTasks(tx, ids, () => ({ trashedAt: Date.now() })));
}

export function restoreTasks(ids: ID[]) {
  return mutate((tx) => {
    for (const id of ids) {
      const t = tx.get('tasks', id);
      if (!t) continue;
      const project = t.projectId ? tx.get('projects', t.projectId) : undefined;
      const orphaned = t.projectId && (!project || project.trashedAt != null);
      tx.put('tasks', { ...t, trashedAt: null, ...(orphaned ? { projectId: null, headingId: null } : {}) });
    }
  });
}

export async function emptyTrash() {
  await mutate((tx) => {
    const projects = (tx.all('projects')).filter((p) => p.trashedAt != null);
    const gone = new Set(projects.map((p) => p.id));
    for (const p of projects) tx.delete('projects', p.id);
    for (const h of tx.all('headings')) if (gone.has(h.projectId)) tx.delete('headings', h.id);
    for (const t of tx.all('tasks'))
      if (t.trashedAt != null || (t.projectId && gone.has(t.projectId))) tx.delete('tasks', t.id);
    for (const e of tx.all('events')) if (e.trashedAt != null) tx.delete('events', e.id);
    dropOrphans(tx);
    const used = new Set((tx.all('tasks')).map((t) => t.repeatId));
    for (const r of tx.all('rules'))
      if (r.mode === 'completion' && !used.has(r.id)) tx.delete('rules', r.id);
  }, { record: false });
  clearHistory();
}

export function duplicateTasks(ids: ID[]) {
  return mutate((tx) => {
    for (const id of ids) {
      const t = tx.get('tasks', id);
      if (!t) continue;
      const copyId = newId();
      copyAttachments(tx, id, copyId);
      tx.put('tasks', {
        ...t, id: copyId, order: t.order + 0.001, todayOrder: t.todayOrder + 0.001, createdAt: Date.now(),
        repeatId: null, spawnedFrom: null, checklist: t.checklist.map((c) => ({ ...c, id: newId() })),
      });
    }
  });
}

/** Give rows the same set of order values, rearranged to match `ids`. */
export function reorder(table: 'tasks' | 'projects' | 'areas' | 'headings', ids: ID[], field: 'order' | 'todayOrder' = 'order') {
  return mutate((tx) => {
    const rows: Record<string, unknown>[] = [];
    for (const id of ids) {
      const row = tx.get(table, id);
      if (row) rows.push(row as unknown as Record<string, unknown>);
    }
    const values = rows.map((r) => r[field] as number).sort((a, b) => a - b);
    for (let i = 1; i < values.length; i++) if (values[i] <= values[i - 1]) values[i] = values[i - 1] + 0.001;
    for (let i = 0; i < rows.length; i++)
      tx.patch(table, rows[i].id as ID, { [field]: values[i] });
  });
}

// Projects, areas, headings, tags

export async function createProject(fields: Partial<Project> = {}): Promise<Project> {
  const project: Project = {
    id: newId(), title: '', notes: '', areaId: null, status: 'open', completedAt: null, trashedAt: null,
    bucket: 'anytime', startDate: null, deadline: null, tagIds: [], order: nextOrder(), createdAt: Date.now(),
    ...fields,
  };
  await mutate((tx) => tx.put('projects', project));
  return project;
}

export function updateProject(id: ID, patch: Partial<Project>, key?: string) {
  return mutate((tx) => tx.patch('projects', id, patch), { key });
}

export function completeProject(id: ID, done: boolean) {
  return mutate((tx) => {
    const completedAt = done ? Date.now() : null;
    tx.patch('projects', id, { status: done ? 'completed' : 'open', completedAt });
    if (!done) return;
    for (const t of tx.all('tasks'))
      if (t.projectId === id && t.status === 'open' && t.trashedAt == null)
        tx.put('tasks', { ...t, status: 'completed', completedAt });
  });
}

export const trashProject = (id: ID) => updateProject(id, { trashedAt: Date.now() });
export const restoreProject = (id: ID) => updateProject(id, { trashedAt: null });

export async function createArea(title = ''): Promise<Area> {
  const area = { id: newId(), title, order: nextOrder() };
  await mutate((tx) => tx.put('areas', area));
  return area;
}

export function updateArea(id: ID, patch: Partial<Area>, key?: string) {
  return mutate((tx) => tx.patch('areas', id, patch), { key });
}

/** The area goes away; its projects and to-dos move to the Trash. */
export function deleteArea(id: ID) {
  return mutate((tx) => {
    const trashedAt = Date.now();
    for (const p of tx.all('projects'))
      if (p.areaId === id) tx.put('projects', { ...p, areaId: null, trashedAt: p.trashedAt ?? trashedAt });
    for (const t of tx.all('tasks'))
      if (t.areaId === id) tx.put('tasks', { ...t, areaId: null, trashedAt: t.trashedAt ?? trashedAt });
    tx.delete('areas', id);
  });
}

export async function createHeading(projectId: ID, title = ''): Promise<Heading> {
  const heading = { id: newId(), projectId, title, order: nextOrder() };
  await mutate((tx) => tx.put('headings', heading));
  return heading;
}

export function updateHeading(id: ID, title: string) {
  return mutate((tx) => tx.patch('headings', id, { title }), { key: `heading:${id}` });
}

/** Its to-dos stay in the project. */
export function deleteHeading(id: ID) {
  return mutate((tx) => {
    for (const t of tx.all('tasks')) if (t.headingId === id) tx.put('tasks', { ...t, headingId: null });
    tx.delete('headings', id);
  });
}

export async function createTag(title: string): Promise<Tag> {
  const tag = { id: newId(), title: title.trim(), order: nextOrder() };
  await mutate((tx) => tx.put('tags', tag));
  return tag;
}

export function updateTag(id: ID, title: string) {
  return mutate((tx) => tx.patch('tags', id, { title }), { key: `tag:${id}` });
}

export function deleteTag(id: ID) {
  return mutate((tx) => {
    const without = (ids: ID[]) => ids.filter((x) => x !== id);
    for (const t of tx.all('tasks'))
      if (t.tagIds.includes(id)) tx.put('tasks', { ...t, tagIds: without(t.tagIds) });
    for (const p of tx.all('projects'))
      if (p.tagIds.includes(id)) tx.put('projects', { ...p, tagIds: without(p.tagIds) });
    tx.delete('tags', id);
  });
}

// Repeating

export function setRepeat(taskId: ID, config: RepeatConfig, today = todayStr()) {
  return mutate((tx) => {
    const t = tx.get('tasks', taskId);
    if (!t) return;
    const anchor = t.startDate ?? today;
    const rule: RepeatRule = {
      ...config,
      id: t.repeatId ?? newId(),
      template: templateFrom({ ...t, startDate: anchor }),
      anchor,
      nextDate: config.mode === 'schedule' ? nextOccurrence({ ...config, anchor }, anchor > today ? anchor : today) : null,
    };
    tx.put('rules', rule);
    tx.put('tasks', { ...t, ...(t.startDate ? {} : whenPatch({ type: 'today' }, today)), repeatId: rule.id });
  });
}

export function stopRepeat(ruleId: ID) {
  return mutate((tx) => {
    for (const t of tx.all('tasks')) if (t.repeatId === ruleId) tx.put('tasks', { ...t, repeatId: null });
    tx.delete('rules', ruleId);
  });
}

/** Create the copies that scheduled rules owe. Missed dates collapse into one. */
export function runRepeats(today = todayStr()) {
  return mutate((tx) => {
    const rules = tx.all('rules');
    for (const rule of rules) {
      if (rule.mode !== 'schedule' || !rule.nextDate || rule.nextDate > today) continue;
      let date = rule.nextDate;
      for (let next = nextOccurrence(rule, date); next <= today; next = nextOccurrence(rule, date)) date = next;

      // Edits to the newest copy carry forward.
      const latest = (tx.all('tasks'))
        .filter((t) => t.repeatId === rule.id && t.trashedAt == null)
        .sort((a, b) => b.createdAt - a.createdAt)[0];
      let template = latest ? templateFrom(latest) : rule.template;
      // Don't create copies inside a deleted or finished project.
      const project = template.projectId ? tx.get('projects', template.projectId) : undefined;
      if (template.projectId && (!project || project.trashedAt != null || project.status !== 'open')) continue;

      template = { ...template, deadlineOffset: template.deadlineOffset ?? null };
      const copy = fromTemplate(rule, template, date, null);
      // Another device may have made this one already.
      if (!tx.get('tasks', copy.id)) {
        tx.put('tasks', copy);
        if (latest) copyAttachments(tx, latest.id, copy.id);
      }
      tx.put('rules', { ...rule, template, nextDate: nextOccurrence(rule, date) });
    }
  }, { record: false });
}

// Events

export async function createEvent(fields: Partial<CalendarEvent> = {}): Promise<CalendarEvent> {
  const event: CalendarEvent = {
    id: newId(), title: '', notes: '', startDate: todayStr(), endDate: null, trashedAt: null, createdAt: Date.now(),
    ...fields,
  };
  await mutate((tx) => tx.put('events', event));
  return event;
}

export function updateEvent(id: ID, patch: Partial<CalendarEvent>, key?: string) {
  return mutate((tx) => tx.patch('events', id, patch), { key });
}

/** Set the first and last day. Moving the first day past the last keeps the length. */
export function setEventDates(id: ID, change: { startDate: DateStr } | { endDate: DateStr | null }) {
  return mutate((tx) => {
    const event = tx.get('events', id);
    if (!event) return;
    const end = endOf(event);
    let { startDate, endDate } = { ...event, endDate: end, ...change };
    if ('startDate' in change && end && endDate! <= startDate)
      endDate = plusDays(startDate, daysBetween(event.startDate, end));
    tx.put('events', { ...event, startDate, endDate: endDate && endDate > startDate ? endDate : null });
  });
}

export const trashEvent = (id: ID) => updateEvent(id, { trashedAt: Date.now() });
export const restoreEvent = (id: ID) => updateEvent(id, { trashedAt: null });

/** Remove an event that was opened and left completely empty. */
export async function discardEventIfEmpty(id: ID) {
  const removed = await mutate((tx) => {
    const e = tx.get('events', id);
    if (!e || e.title.trim() || e.notes.trim() || tx.all('attachments').some((a) => a.ownerId === id)) return false;
    tx.delete('events', id);
    return true;
  }, { record: false });
  if (removed) forget(id);
}
