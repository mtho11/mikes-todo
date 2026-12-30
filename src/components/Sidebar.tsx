import { useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Box, Plus, Settings } from 'lucide-react';
import { useState } from 'react';
import { createArea, createProject } from '../db/actions';
import type { Area, Project } from '../db/schema';
import { inList, isDueToday, isVisible, type ListName } from '../domain/lists';
import { useData } from '../state/data';
import { navigate, openDialog, useUI } from '../state/ui';
import { ProgressCircle } from './common';
import { CloudIndicator, CloudWarning } from './ICloud';
import { LIST_META } from './ListView';

export function Sidebar() {
  const { projects, areas } = useData();
  const [adding, setAdding] = useState(false);
  const active = projects.filter((p) => p.status === 'open' && p.trashedAt == null);
  const loose = active.filter((p) => !areas.some((a) => a.id === p.areaId));
  // Sortable ids in the order they appear on screen.
  const order = [
    ...loose.map((p) => p.id),
    ...areas.flatMap((a) => [a.id, ...active.filter((p) => p.areaId === a.id).map((p) => p.id)]),
  ];

  async function add(kind: 'project' | 'area') {
    setAdding(false);
    const { view } = useUI.getState();
    if (kind === 'area') navigate({ type: 'area', id: (await createArea()).id });
    else navigate({ type: 'project', id: (await createProject({ areaId: view.type === 'area' ? view.id : null })).id });
  }

  return (
    <nav className="sidebar">
      <div className="side-scroll">
        <ListItem list="inbox" />
        <div className="gap" />
        <ListItem list="today" />
        <ListItem list="upcoming" />
        <ListItem list="events" />
        <ListItem list="anytime" />
        <ListItem list="someday" />
        <div className="gap" />
        <ListItem list="logbook" />
        <ListItem list="trash" />
        <div className="gap" />
        <SortableContext items={order} strategy={verticalListSortingStrategy}>
          {loose.map((p) => <ProjectItem key={p.id} project={p} />)}
          {areas.map((a) => (
            <div key={a.id} className="area-group">
              <AreaItem area={a} />
              {active.filter((p) => p.areaId === a.id).map((p) => <ProjectItem key={p.id} project={p} />)}
            </div>
          ))}
        </SortableContext>
      </div>
      <CloudWarning />
      <footer className="side-foot">
        <button className="link" onClick={() => setAdding(!adding)}><Plus size={15} /> New List</button>
        <span className="foot-end">
          <CloudIndicator />
          <button className="icon-btn" title="Settings" onClick={() => openDialog('settings')}><Settings size={16} /></button>
        </span>
        {adding && (
          <>
            <div className="overlay clear" onMouseDown={() => setAdding(false)} />
            <div className="popover new-list">
              <button className="menu-item" onClick={() => add('project')}>New Project</button>
              <button className="menu-item" onClick={() => add('area')}>New Area</button>
            </div>
          </>
        )}
      </footer>
    </nav>
  );
}

function ListItem({ list }: { list: ListName }) {
  const { tasks, projectMap, today } = useData();
  const current = useUI((s) => s.view.type === list);
  const { setNodeRef, isOver } = useDroppable({ id: `side:${list}`, data: { type: 'sidebar', list } });
  const meta = LIST_META[list];
  const Icon = meta.icon;

  const ctx = { today, projects: projectMap };
  const count = list === 'inbox' || list === 'today' ? tasks.filter((t) => inList(list, t, ctx)).length : 0;
  const due = list === 'today'
    ? tasks.filter((t) => isVisible(t, ctx) && isDueToday({ startDate: null, deadline: t.deadline }, today)).length
    : 0;

  return (
    <button ref={setNodeRef} className={`side-item ${current ? 'current' : ''} ${isOver ? 'over' : ''}`} onClick={() => navigate({ type: list })}>
      <Icon size={17} style={{ color: meta.color }} />
      <span className="side-title">{meta.title}</span>
      {due > 0 && <span className="badge">{due}</span>}
      {count > 0 && <span className="count">{count}</span>}
    </button>
  );
}

function ProjectItem({ project }: { project: Project }) {
  const current = useUI((s) => s.view.type === 'project' && s.view.id === project.id);
  const { setNodeRef, listeners, transform, transition, isOver } = useSortable({
    id: project.id,
    data: { type: 'project', id: project.id },
  });
  return (
    <button
      ref={setNodeRef}
      {...listeners}
      className={`side-item ${current ? 'current' : ''} ${isOver ? 'over' : ''} ${project.bucket === 'someday' ? 'dim' : ''}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      onClick={() => navigate({ type: 'project', id: project.id })}
    >
      <ProgressCircle project={project} size={15} />
      <span className="side-title">{project.title || 'New Project'}</span>
    </button>
  );
}

function AreaItem({ area }: { area: Area }) {
  const current = useUI((s) => s.view.type === 'area' && s.view.id === area.id);
  const { setNodeRef, listeners, transform, transition, isOver } = useSortable({
    id: area.id,
    data: { type: 'area', id: area.id },
  });
  return (
    <button
      ref={setNodeRef}
      {...listeners}
      className={`side-item area ${current ? 'current' : ''} ${isOver ? 'over' : ''}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      onClick={() => navigate({ type: 'area', id: area.id })}
    >
      <Box size={16} />
      <span className="side-title">{area.title || 'New Area'}</span>
    </button>
  );
}
