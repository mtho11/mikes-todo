import { create } from 'zustand';
import { setProgress, setStatus } from '../db/actions';
import type { ID, Status, Task } from '../db/schema';
import type { ListName } from '../domain/lists';
import type { TaskStatus } from '../domain/status';

export type View = { type: ListName } | { type: 'project' | 'area'; id: ID };
export type PickerKind = 'when' | 'deadline' | 'status' | 'tags' | 'move' | 'repeat' | 'menu';
export interface Picker {
  kind: PickerKind;
  target: 'tasks' | 'project';
  ids: ID[];
  x: number;
  y: number;
}
export type DialogName = 'quickEntry' | 'quickFind' | 'settings' | 'shortcuts';
export interface Toast {
  id: number;
  title: string;
  body?: string;
  taskId?: ID;
}

const LISTS: ListName[] = ['inbox', 'today', 'upcoming', 'events', 'anytime', 'someday', 'logbook', 'trash'];

export function parseHash(hash: string): View {
  const [type, id] = hash.replace(/^#\/?/, '').split('/');
  if ((type === 'project' || type === 'area') && id) return { type, id };
  return { type: LISTS.find((l) => l === type) ?? 'today' };
}

interface State {
  view: View;
  selected: ID[];
  openId: ID | null;
  openEventId: ID | null;
  /** The open to-do as it was when opened, so editing doesn't make it jump lists. */
  pinned: Task | null;
  lingering: ReadonlySet<ID>;
  tagFilter: ID | null;
  statusFilter: TaskStatus | null;
  picker: Picker | null;
  dialog: DialogName | null;
  toasts: Toast[];
  confirm: { title: string; detail: string; action: string; done: (ok: boolean) => void } | null;
}

export const useUI = create<State>(() => ({
  view: parseHash(location.hash),
  selected: [],
  openId: null,
  openEventId: null,
  pinned: null,
  lingering: new Set<ID>(),
  tagFilter: null,
  statusFilter: null,
  picker: null,
  dialog: null,
  toasts: [],
  confirm: null,
}));

const set = useUI.setState;
const get = useUI.getState;

export function showView(view: View) {
  set({ view, selected: [], openId: null, openEventId: null, pinned: null, lingering: new Set(), tagFilter: null, statusFilter: null, picker: null });
}

export function navigate(view: View) {
  const hash = `#/${view.type}${'id' in view ? `/${view.id}` : ''}`;
  if (location.hash !== hash) history.pushState(null, '', hash);
  showView(view);
}

export const open = (task: Task) => set({ openId: task.id, pinned: task, selected: [task.id] });
export const close = () => set({ openId: null, pinned: null, openEventId: null });
export const openEvent = (id: ID) => set({ openEventId: id, openId: null, pinned: null, selected: [] });
export const select = (ids: ID[]) => set({ selected: ids });
export const openDialog = (dialog: DialogName) => set({ dialog, picker: null });
export const closeDialog = () => set({ dialog: null });
export const closePicker = () => set({ picker: null });
export const setTagFilter = (tagFilter: ID | null) => set({ tagFilter, selected: [] });

export const setStatusFilter = (statusFilter: TaskStatus | null) => set({ statusFilter, selected: [] });

/** Pick from the Status field. "Done" completes; anything else reopens. */
export async function chooseStatus(ids: ID[], value: TaskStatus | null) {
  if (value === 'done') return changeStatus(ids, 'completed');
  await setProgress(ids, value);
  await changeStatus(ids, 'open');
}

export function openPicker(kind: PickerKind, ids: ID[], anchor: Element | { x: number; y: number }, target: Picker['target'] = 'tasks') {
  if (!ids.length) return;
  let point: { x: number; y: number };
  if (anchor instanceof Element) {
    const r = anchor.getBoundingClientRect();
    point = { x: r.left, y: r.bottom + 6 };
  } else point = anchor;
  set({ picker: { kind, ids, target, ...point } });
}

const timers = new Map<ID, number>();

/** Complete, cancel or reopen, leaving the row visible briefly. */
export function changeStatus(ids: ID[], status: Status) {
  const lingering = new Set(get().lingering);
  for (const id of ids) {
    clearTimeout(timers.get(id));
    if (status === 'open') lingering.delete(id);
    else {
      lingering.add(id);
      timers.set(id, window.setTimeout(() => {
        const next = new Set(get().lingering);
        next.delete(id);
        set({ lingering: next });
      }, 1600));
    }
  }
  set({ lingering });
  return setStatus(ids, status);
}

let toastId = 0;
export function toast(t: Omit<Toast, 'id'>) {
  set({ toasts: [...get().toasts, { ...t, id: ++toastId }] });
}
export const dismissToast = (id: number) => set({ toasts: get().toasts.filter((t) => t.id !== id) });

/** An in-app confirmation; resolves true if the action button is pressed. */
export function ask(title: string, detail: string, action: string): Promise<boolean> {
  return new Promise((resolve) => {
    set({
      picker: null,
      confirm: { title, detail, action, done: (ok) => { set({ confirm: null }); resolve(ok); } },
    });
  });
}
