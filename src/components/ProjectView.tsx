import { ArrowDown, ArrowUp, Box, CalendarDays, Ellipsis, Flag, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  completeProject, createHeading, deleteArea, deleteHeading, moveTasks, reorder, trashProject, updateArea, updateHeading, updateProject,
} from '../db/actions';
import type { Heading, Task } from '../db/schema';
import { dayLabel, deadlineLabel } from '../domain/dates';
import { useDraft } from '../hooks/useDraft';
import { useData, usePlaced } from '../state/data';
import { ask, navigate, openPicker, useUI } from '../state/ui';
import { attach, AttachButton, Attachments, DropZone } from './Attachments';
import { Empty, ProgressCircle } from './common';
import { ProjectLink } from './ListView';
import { TaskSection } from './sections';
import { TagBar, useFilters } from './TagBar';
import { MarkdownToggle, Notes } from './Notes';

function TitleInput({ value, placeholder, onSave, className = 'title-input' }: {
  value: string; placeholder: string; onSave: (v: string) => void; className?: string;
}) {
  const [draft, setDraft, flush] = useDraft(value, onSave);
  return (
    <input
      className={className}
      value={draft}
      placeholder={placeholder}
      aria-label={placeholder}
      autoFocus={!value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={flush}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}

export function ProjectView({ id }: { id: string }) {
  const { projectMap, headings, areaMap, tagMap, today } = useData();
  const { tasks, ctx } = usePlaced();
  const statusFilter = useUI((s) => s.statusFilter);
  const [showLogged, setShowLogged] = useState(false);
  const mine = tasks.filter((t) => t.projectId === id && t.trashedAt == null);
  const open = mine.filter((t) => t.status === 'open' || ctx.lingering?.has(t.id));
  const logged = mine.filter((t) => !open.includes(t)).sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
  const { shown, all } = useFilters(open, logged.filter((t) => t.status === 'completed'));
  const project = projectMap.get(id);
  if (!project || project.trashedAt != null) return <Empty>This project is in the Trash or no longer exists.</Empty>;

  const own = headings.filter((h) => h.projectId === id);
  const done = project.status !== 'open';

  const section = (headingId: string | null, list: Task[], header?: React.ReactNode, empty?: boolean) => (
    <TaskSection
      key={headingId ?? 'top'}
      section={{
        id: `heading:${headingId ?? id}`,
        tasks: list,
        order: 'order',
        accept: (ids) => moveTasks(ids, { type: 'heading', id: headingId, projectId: id }),
      }}
      header={header}
      show={{ showWhen: true }}
      extra={empty && <Empty>No to-dos yet. Press N to add one.</Empty>}
    />
  );

  const move = (h: Heading, by: number) => {
    const ids = own.map((x) => x.id);
    const i = ids.indexOf(h.id);
    if (i + by < 0 || i + by >= ids.length) return;
    [ids[i], ids[i + by]] = [ids[i + by], ids[i]];
    void reorder('headings', ids);
  };

  async function finish() {
    const left = mine.filter((t) => t.status === 'open').length;
    if (done) return completeProject(id, false);
    if (!left || (await ask('Complete this project?', `${left} open to-do${left === 1 ? '' : 's'} will be marked completed too.`, 'Complete')))
      await completeProject(id, true);
  }

  return (
    <>
      <header className="view-head">
        <button className="plain" title={done ? 'Reopen project' : 'Complete project'} onClick={finish}>
          <ProgressCircle project={project} size={22} />
        </button>
        <TitleInput key={id} value={project.title} placeholder="New Project" onSave={(title) => updateProject(id, { title }, `ptitle:${id}`)} />
        <button className="icon-btn" title="Project options" onClick={(e) => openPicker('menu', [id], e.currentTarget, 'project')}>
          <Ellipsis size={18} />
        </button>
      </header>
      <div className="card-chips project-chips">
        {project.areaId && <span className="meta">{areaMap.get(project.areaId)?.title}</span>}
        {project.bucket === 'someday' && <span className="pill">Someday</span>}
        {project.startDate && project.startDate > today && <span className="pill"><CalendarDays size={13} /> {dayLabel(project.startDate, today)}</span>}
        {project.deadline && <span className={`pill ${project.deadline <= today ? 'due' : ''}`}><Flag size={13} /> {deadlineLabel(project.deadline, today)}</span>}
        {project.tagIds.map((t) => <span key={t} className="chip">{tagMap.get(t)?.title}</span>)}
        {done && <span className="pill">Completed</span>}
      </div>
      <DropZone ownerId={id} className="project-notes">
        <Notes
          key={id}
          label="Project notes"
          value={project.notes}
          markdown={!!project.markdown}
          onSave={(notes) => updateProject(id, { notes }, `pnotes:${id}`)}
        />
        <Attachments ownerId={id} />
        <MarkdownToggle on={!!project.markdown} onChange={(markdown) => updateProject(id, { markdown })} />
        <AttachButton size={14} onFiles={(files) => void attach(id, files)} />
      </DropZone>
      <TagBar tasks={all} />

      {section(null, shown.filter((t) => !own.some((h) => h.id === t.headingId)), undefined, !open.length && !own.length && !logged.length)}
      {own.map((h, i) =>
        section(h.id, shown.filter((t) => t.headingId === h.id), (
          <div className="heading">
            <TitleInput className="heading-input" value={h.title} placeholder="New Heading" onSave={(v) => updateHeading(h.id, v)} />
            <button className="icon-btn" title="Move heading up" disabled={i === 0} onClick={() => move(h, -1)}><ArrowUp size={14} /></button>
            <button className="icon-btn" title="Move heading down" disabled={i === own.length - 1} onClick={() => move(h, 1)}><ArrowDown size={14} /></button>
            <button className="icon-btn" title="Remove heading (keeps to-dos)" onClick={() => deleteHeading(h.id)}><Trash2 size={14} /></button>
          </div>
        )),
      )}
      <button className="link add-heading" onClick={() => createHeading(id)}>+ New Heading</button>

      {logged.length > 0 && statusFilter !== 'done' && (
        <>
          <button className="link logged-toggle" onClick={() => setShowLogged(!showLogged)}>
            {showLogged ? 'Hide' : 'Show'} {logged.length} logged item{logged.length === 1 ? '' : 's'}
          </button>
          {showLogged && <TaskSection section={{ id: `logged:${id}`, tasks: logged }} />}
        </>
      )}
    </>
  );
}

export async function confirmTrashProject(id: string) {
  await trashProject(id);
  navigate({ type: 'today' });
}

export function AreaView({ id }: { id: string }) {
  const { areaMap, projects } = useData();
  const { tasks, ctx } = usePlaced();
  const own = tasks.filter((t) => t.areaId === id && t.trashedAt == null);
  const mine = own.filter((t) => t.status === 'open' || ctx.lingering?.has(t.id));
  const { shown, all } = useFilters(mine, own.filter((t) => t.status === 'completed'));
  const area = areaMap.get(id);
  if (!area) return <Empty>This area no longer exists.</Empty>;

  const inside = projects.filter((p) => p.areaId === id && p.status === 'open' && p.trashedAt == null);

  async function remove() {
    if (await ask('Delete this area?', 'Its projects and to-dos move to the Trash.', 'Delete Area')) {
      await deleteArea(id);
      navigate({ type: 'today' });
    }
  }

  return (
    <>
      <header className="view-head">
        <Box size={22} className="area-icon" />
        <TitleInput key={id} value={area.title} placeholder="New Area" onSave={(title) => updateArea(id, { title }, `atitle:${id}`)} />
        <button className="icon-btn" title="Delete area" onClick={remove}><Trash2 size={16} /></button>
      </header>
      {inside.map((p) => <ProjectLink key={p.id} project={p} note={p.bucket === 'someday' ? 'Someday' : undefined} />)}
      <TagBar tasks={all} />
      <TaskSection
        section={{ id: `area:${id}`, tasks: shown, order: 'order', accept: (ids) => moveTasks(ids, { type: 'area', id }) }}
        show={{ showWhen: true }}
        extra={!mine.length && !inside.length && <Empty>Press N to add a to-do to this area.</Empty>}
      />
    </>
  );
}
