import { useEffect } from 'react';
import { duplicateTasks, setWhen, trashTasks } from '../db/actions';
import { db } from '../db/db';
import { redo, undo } from '../db/history';
import { newTodo } from '../components/newTodo';
import { visibleIds } from '../components/TaskRow';
import type { ListName } from '../domain/lists';
import {
  changeStatus, close, closeDialog, closePicker, navigate, open, openDialog, openPicker, select, useUI, type PickerKind,
} from '../state/ui';

const LIST_KEYS: ListName[] = ['inbox', 'today', 'upcoming', 'anytime', 'someday', 'logbook', 'trash', 'events'];

const targets = () => {
  const { openId, selected } = useUI.getState();
  return openId ? [openId] : selected;
};

const row = (id: string) => document.querySelector(`[data-task-id="${id}"]`);

function pick(kind: PickerKind) {
  const ids = targets();
  const anchor = ids[0] && row(ids[0]);
  if (anchor) openPicker(kind, ids, anchor);
}

async function toggle(status: 'completed' | 'canceled') {
  const ids = targets();
  const tasks = await db.tasks.bulkGet(ids);
  await changeStatus(ids, tasks.every((t) => t?.status === status) ? 'open' : status);
}

function step(by: number, extend: boolean) {
  const ids = visibleIds();
  const { selected } = useUI.getState();
  if (!ids.length) return;
  const last = selected.at(-1);
  const at = last ? ids.indexOf(last) : -1;
  const next = ids[at < 0 ? (by > 0 ? 0 : ids.length - 1) : Math.max(0, Math.min(ids.length - 1, at + by))];
  select(extend ? [...selected.filter((x) => x !== next), next] : [next]);
  row(next)?.scrollIntoView({ block: 'nearest' });
}

function handle(e: KeyboardEvent) {
  const s = useUI.getState();
  const el = e.target as HTMLElement;
  const typing = el.matches('input, textarea, select, [contenteditable="true"]');
  const meta = e.metaKey || e.ctrlKey;
  const key = e.key.toLowerCase();
  const done = () => e.preventDefault();

  if (s.confirm) {
    if (e.key === 'Escape') s.confirm.done(false);
    return;
  }
  if (s.dialog || s.picker) {
    if (e.key === 'Escape') {
      done();
      if (s.picker) closePicker();
      else closeDialog();
    }
    return;
  }

  if (e.key === 'Escape') {
    if (typing) el.blur();
    if (s.openId || s.openEventId) close();
    else select([]);
    return;
  }
  if (meta && key === 'f') return done(), openDialog('quickFind');
  if (meta && e.code === 'KeyK') return done(), void toggle(e.altKey ? 'canceled' : 'completed');
  if (meta && key === 's') return done(), pick('when');
  if (meta && e.shiftKey && key === 'd') return done(), pick('deadline');
  if (meta && e.shiftKey && key === 'm') return done(), pick('move');
  if (typing) return;

  if (meta && key === 'z') return done(), void (e.shiftKey ? redo() : undo());
  if (meta && key === 'a') return done(), select(visibleIds());
  if (meta && key === 'd') return done(), void duplicateTasks(targets());
  if (meta || e.altKey) return;
  if (el.matches('button, a') && (e.key === 'Enter' || e.key === ' ')) return;

  if (key === 'n' || e.key === ' ') return done(), void newTodo();
  if (key === 'q') return done(), openDialog('quickEntry');
  if (e.key === '?') return done(), openDialog('shortcuts');
  if (e.key === '/') return done(), openDialog('quickFind');
  if (key === 't') return done(), void setWhen(targets(), { type: 'today' });
  if (key === 'e') return done(), void setWhen(targets(), { type: 'evening' });
  if (key === 'g') return done(), pick('tags');
  if (e.key === 'ArrowDown') return done(), step(1, e.shiftKey);
  if (e.key === 'ArrowUp') return done(), step(-1, e.shiftKey);
  if (e.key === 'Backspace' || e.key === 'Delete') {
    done();
    if (s.view.type === 'trash') return;
    const ids = targets();
    if (s.openId) close();
    select([]);
    return void trashTasks(ids);
  }
  if (e.key === 'Enter' && s.selected.length) {
    done();
    return void db.tasks.get(s.selected[0]).then((t) => t && open(t));
  }
  const list = LIST_KEYS[Number(e.key) - 1];
  if (list) navigate({ type: list });
}

/** A button clicked with the mouse shouldn't then swallow Space and Return. */
function releaseClicked(e: MouseEvent) {
  if (e.detail > 0) (e.target as Element).closest('button')?.blur();
}

export function useShortcuts() {
  useEffect(() => {
    window.addEventListener('keydown', handle);
    window.addEventListener('click', releaseClicked);
    return () => {
      window.removeEventListener('keydown', handle);
      window.removeEventListener('click', releaseClicked);
    };
  }, []);
}
