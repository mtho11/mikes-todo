import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { useEffect, useState, type MouseEvent } from 'react';
import { Dialogs } from './components/Dialogs';
import { collision, draggedIds, onDragEnd } from './components/dnd';
import { ListView } from './components/ListView';
import { PickerHost } from './components/Pickers';
import { AreaView, ProjectView } from './components/ProjectView';
import { Sidebar } from './components/Sidebar';
import { Toolbar } from './components/Toolbar';
import { canAutoSave, watchForChanges } from './db/cloud';
import { useReminders } from './hooks/useReminders';
import { useShortcuts } from './hooks/useShortcuts';
import { useData } from './state/data';
import { close, parseHash, select, showView, useUI } from './state/ui';

export function App() {
  const view = useUI((s) => s.view);
  const { projects, areas, taskMap, projectMap, areaMap } = useData();
  const [dragging, setDragging] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  useShortcuts();
  useReminders();
  useEffect(() => (canAutoSave() ? watchForChanges() : undefined), []);

  useEffect(() => {
    const onNavigate = () => showView(parseHash(location.hash));
    window.addEventListener('popstate', onNavigate);
    return () => window.removeEventListener('popstate', onNavigate);
  }, []);

  // A file dropped beside a note would otherwise replace the app with that file.
  useEffect(() => {
    const block = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files') || e.defaultPrevented) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('dragover', block);
    window.addEventListener('drop', block);
    return () => {
      window.removeEventListener('dragover', block);
      window.removeEventListener('drop', block);
    };
  }, []);

  // Clicking empty space closes the open card and clears the selection.
  function onBackground(e: MouseEvent) {
    if ((e.target as HTMLElement).closest('[data-task-id], [data-event-id], button, input, textarea, select, a, label, dialog, .attachments, .markdown')) return;
    close();
    select([]);
  }

  const count = dragging ? draggedIds(dragging).length : 0;
  const label = dragging
    ? count > 1 ? `${count} to-dos`
      : taskMap.get(dragging)?.title || projectMap.get(dragging)?.title || areaMap.get(dragging)?.title || 'Untitled'
    : null;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={(e) => setDragging(String(e.active.id))}
      onDragCancel={() => setDragging(null)}
      onDragEnd={(e) => {
        setDragging(null);
        onDragEnd(e, projects, areas.map((a) => a.id));
      }}
    >
      <div className="app">
        <Sidebar />
        <div className="main">
          <main className="content" onMouseDown={onBackground}>
            <div className="page">
              {view.type === 'project' ? <ProjectView key={view.id} id={view.id} />
                : view.type === 'area' ? <AreaView key={view.id} id={view.id} />
                : <ListView key={view.type} list={view.type} />}
            </div>
          </main>
          <Toolbar />
        </div>
      </div>
      <DragOverlay dropAnimation={null}>{label && <div className="drag-pill">{label}</div>}</DragOverlay>
      <PickerHost />
      <Dialogs />
    </DndContext>
  );
}
