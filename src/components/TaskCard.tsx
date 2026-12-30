import { Bell, CalendarDays, Circle, CircleCheck, Flag, FolderInput, ListChecks, Repeat, Tag, Trash2, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import Markdown from 'react-markdown';
import { discardIfEmpty, newId, trashTasks, updateTask } from '../db/actions';
import type { ChecklistItem, Task } from '../db/schema';
import { dayLabel, deadlineLabel } from '../domain/dates';
import { describeRepeat } from '../domain/repeat';
import { useDraft } from '../hooks/useDraft';
import { useData } from '../state/data';
import { changeStatus, close, openPicker, useUI, type PickerKind } from '../state/ui';
import { Checkbox } from './common';

export function AutoTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [props.value]);
  return <textarea ref={ref} rows={1} {...props} />;
}

function Notes({ task }: { task: Task }) {
  const [notes, setNotes, flush] = useDraft(task.notes, (v) => updateTask(task.id, { notes: v }, `notes:${task.id}`));
  const [editing, setEditing] = useState(false);

  if (!editing && notes)
    return (
      <div className="notes markdown" tabIndex={0} onFocus={() => setEditing(true)} onClick={(e) => {
        if (!(e.target as HTMLElement).closest('a')) setEditing(true);
      }}>
        <Markdown
          disallowedElements={['img']}
          components={{ a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer" /> }}
        >
          {notes}
        </Markdown>
      </div>
    );

  return (
    <AutoTextarea
      className="notes"
      placeholder="Notes"
      aria-label="Notes"
      autoFocus={editing}
      value={notes}
      onFocus={() => setEditing(true)}
      onChange={(e) => setNotes(e.target.value)}
      onBlur={() => {
        flush();
        setEditing(false);
      }}
    />
  );
}

function Checklist({ task, adding }: { task: Task; adding: number }) {
  const [items, setItems, flush] = useDraft<ChecklistItem[]>(task.checklist, (v) =>
    updateTask(task.id, { checklist: v }, `checklist:${task.id}`),
  );
  const [focus, setFocus] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);

  const insert = (index: number) => {
    const item = { id: newId(), title: '', done: false };
    setItems([...items.slice(0, index), item, ...items.slice(index)]);
    setFocus(item.id);
  };

  useEffect(() => {
    if (adding) insert(items.length);
    // Only the button press should add a row.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adding]);

  useEffect(() => {
    if (focus) root.current?.querySelector<HTMLInputElement>(`[data-item="${focus}"]`)?.focus();
  }, [focus, items]);

  function onKey(e: KeyboardEvent, i: number) {
    if (e.key === 'Enter' && !e.metaKey) {
      e.preventDefault();
      insert(i + 1);
    } else if (e.key === 'Backspace' && !items[i].title) {
      e.preventDefault();
      setItems(items.filter((_, j) => j !== i));
      setFocus(items[i - 1]?.id ?? null);
    } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const j = i + (e.key === 'ArrowUp' ? -1 : 1);
      if (j < 0 || j >= items.length) return;
      const next = [...items];
      [next[i], next[j]] = [next[j], next[i]];
      setItems(next);
      setFocus(items[i].id);
    }
  }

  if (!items.length) return null;
  const update = (i: number, patch: Partial<ChecklistItem>) =>
    setItems(items.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  return (
    <div className="checklist" ref={root}>
      {items.map((c, i) => (
        <div key={c.id} className={`check-item ${c.done ? 'done' : ''}`}>
          <button className="icon-btn accent" aria-label="Toggle item" onClick={() => update(i, { done: !c.done })}>
            {c.done ? <CircleCheck size={14} /> : <Circle size={14} />}
          </button>
          <input
            data-item={c.id}
            aria-label="Checklist item"
            value={c.title}
            onChange={(e) => update(i, { title: e.target.value })}
            onKeyDown={(e) => onKey(e, i)}
            onBlur={flush}
          />
          <button className="icon-btn remove" aria-label="Remove item" onClick={() => setItems(items.filter((_, j) => j !== i))}>
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function TaskCard({ id }: { id: string }) {
  const { taskMap, today, tagMap, rules } = useData();
  const task = taskMap.get(id);
  if (!task) return null;
  return <Card task={task} today={today} tagNames={task.tagIds.map((t) => tagMap.get(t)?.title)} rule={rules.find((r) => r.id === task.repeatId)} />;
}

function Card({ task, today, tagNames, rule }: {
  task: Task;
  today: string;
  tagNames: (string | undefined)[];
  rule: ReturnType<typeof useData>['rules'][number] | undefined;
}) {
  const [title, setTitle, flush] = useDraft(task.title, (v) => updateTask(task.id, { title: v }, `title:${task.id}`));
  const [adding, setAdding] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!task.title) input.current?.focus();
    input.current?.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A card closed while still blank is thrown away (after the drafts have saved).
  useEffect(() => () => {
    queueMicrotask(() => {
      if (useUI.getState().openId !== task.id) void discardIfEmpty(task.id);
    });
  }, [task.id]);

  const pick = (kind: PickerKind) => (e: React.MouseEvent) => openPicker(kind, [task.id], e.currentTarget);
  const whenText = task.startDate
    ? task.evening && task.startDate === today ? 'This Evening' : dayLabel(task.startDate, today)
    : task.bucket === 'someday' ? 'Someday' : null;

  return (
    <div className="card" data-task-id={task.id}>
      <div className="card-top">
        <Checkbox
          status={task.status}
          onClick={(alt) => changeStatus([task.id], task.status !== 'open' ? 'open' : alt ? 'canceled' : 'completed')}
        />
        <input
          ref={input}
          className="card-title"
          placeholder="New To-Do"
          aria-label="Title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={flush}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              flush();
              close();
            }
          }}
        />
      </div>
      <div className="card-body">
        <Notes task={task} />
        <Checklist task={task} adding={adding} />
        <div className="card-foot">
          <div className="card-chips">
            {whenText && <button className="pill" onClick={pick('when')}><CalendarDays size={13} /> {whenText}</button>}
            {task.reminder && <button className="pill" onClick={pick('when')}><Bell size={13} /> {task.reminder}</button>}
            {task.deadline && (
              <button className={`pill ${task.deadline <= today ? 'due' : ''}`} onClick={pick('deadline')}>
                <Flag size={13} /> {dayLabel(task.deadline, today)} · {deadlineLabel(task.deadline, today)}
              </button>
            )}
            {tagNames.map((n, i) => <button key={i} className="chip" onClick={pick('tags')}>{n}</button>)}
            {rule && <button className="pill" onClick={pick('repeat')}><Repeat size={13} /> {describeRepeat(rule)}</button>}
          </div>
          <div className="card-tools">
            <button className="icon-btn" title="When (⌘S)" onClick={pick('when')}><CalendarDays size={16} /></button>
            <button className="icon-btn" title="Tags" onClick={pick('tags')}><Tag size={16} /></button>
            <button className="icon-btn" title="Add checklist item" onClick={() => setAdding((n) => n + 1)}><ListChecks size={16} /></button>
            <button className="icon-btn" title="Deadline (⇧⌘D)" onClick={pick('deadline')}><Flag size={16} /></button>
            <button className="icon-btn" title="Repeat" onClick={pick('repeat')}><Repeat size={16} /></button>
            <button className="icon-btn" title="Move (⇧⌘M)" onClick={pick('move')}><FolderInput size={16} /></button>
            <button className="icon-btn" title="Delete" onClick={() => { flush(); close(); void trashTasks([task.id]); }}><Trash2 size={16} /></button>
          </div>
        </div>
      </div>
    </div>
  );
}
