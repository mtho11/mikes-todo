import { CalendarDays, CircleCheck, CircleDot, Flag, FolderInput, Heading, Plus, Search, Tag, Trash2 } from 'lucide-react';
import { createHeading, trashTasks } from '../db/actions';
import { changeStatus, openDialog, openPicker, select, useUI, type PickerKind } from '../state/ui';
import { newTodo } from './newTodo';

export function Toolbar() {
  const view = useUI((s) => s.view);
  const selected = useUI((s) => s.selected);
  const pick = (kind: PickerKind) => (e: React.MouseEvent) => openPicker(kind, selected, e.currentTarget);
  const none = !selected.length;
  const inTrash = view.type === 'trash';

  return (
    <div className="toolbar">
      <button className="tool" onClick={() => newTodo()} title={view.type === 'events' ? 'New event (N)' : 'New to-do (N)'}>
        <Plus size={18} /> {view.type === 'events' ? 'New Event' : 'New To-Do'}
      </button>
      {view.type === 'project' && (
        <button className="tool" onClick={() => createHeading(view.id)} title="New heading"><Heading size={16} /></button>
      )}
      <button className="tool" disabled={none || inTrash} onClick={pick('when')} title="When (⌘S)"><CalendarDays size={16} /></button>
      <button className="tool" disabled={none || inTrash} onClick={pick('move')} title="Move (⇧⌘M)"><FolderInput size={16} /></button>
      <button className="tool" disabled={none || inTrash} onClick={pick('status')} title="Status"><CircleDot size={16} /></button>
      {selected.length > 1 && !inTrash && (
        <>
          <button className="tool" onClick={pick('tags')} title="Tags (G)"><Tag size={16} /></button>
          <button className="tool" onClick={pick('deadline')} title="Deadline (⇧⌘D)"><Flag size={16} /></button>
          <button className="tool" onClick={() => changeStatus(selected, 'completed')} title="Complete (⌘K)"><CircleCheck size={16} /></button>
          <button className="tool" onClick={() => { void trashTasks(selected); select([]); }} title="Delete (⌫)"><Trash2 size={16} /></button>
          <span className="meta">{selected.length} selected</span>
        </>
      )}
      <button className="tool" onClick={() => openDialog('quickFind')} title="Quick Find (⌘F)"><Search size={16} /></button>
    </div>
  );
}
