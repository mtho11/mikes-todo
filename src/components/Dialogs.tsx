import { Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createTag, createTask, deleteTag, updateTag, whenPatch } from '../db/actions';
import { exportBackup, importBackup, parseBackup } from '../db/backup';
import { useCloud } from '../db/cloud';
import type { Task } from '../db/schema';
import { todayStr } from '../domain/dates';
import type { ListName } from '../domain/lists';
import { useDraft } from '../hooks/useDraft';
import { useData } from '../state/data';
import {
  ask, close, closeDialog, dismissToast, navigate, open, openEvent, setTagFilter, toast, useUI,
} from '../state/ui';
import { attach, AttachButton, formatSize } from './Attachments';
import { download } from './download';
import { ICloudSettings } from './ICloud';
import { LIST_META } from './ListView';
import { MarkdownToggle } from './Notes';

function Modal({ children, className = '', onClose = closeDialog, label }: {
  children: ReactNode; className?: string; onClose?: () => void; label: string;
}) {
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${className}`} role="dialog" aria-modal="true" aria-label={label}>{children}</div>
    </div>
  );
}

export function Dialogs() {
  const dialog = useUI((s) => s.dialog);
  return (
    <>
      {dialog === 'quickEntry' && <QuickEntry />}
      {dialog === 'quickFind' && <QuickFind />}
      {dialog === 'settings' && <SettingsDialog />}
      {dialog === 'shortcuts' && <Shortcuts />}
      <Confirm />
      <Toasts />
    </>
  );
}

function Confirm() {
  const confirm = useUI((s) => s.confirm);
  if (!confirm) return null;
  return (
    <Modal label={confirm.title} className="small-modal" onClose={() => confirm.done(false)}>
      <h3>{confirm.title}</h3>
      <p>{confirm.detail}</p>
      <div className="form-actions">
        <button className="btn" autoFocus onClick={() => confirm.done(false)}>Cancel</button>
        <button className="btn primary" onClick={() => confirm.done(true)}>{confirm.action}</button>
      </div>
    </Modal>
  );
}

function QuickEntry() {
  const { areas, projects, tags, today } = useData();
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [markdown, setMarkdown] = useState(false);
  const [place, setPlace] = useState('');
  const [when, setWhen] = useState('');
  const [date, setDate] = useState('');
  const [deadline, setDeadline] = useState('');
  const [until, setUntil] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const addFiles = (more: File[]) => setFiles((f) => [...f, ...more]);
  const saving = useRef(false);

  async function save() {
    if (!title.trim() || saving.current) return;
    saving.current = true;
    const [kind, id] = place.split(':');
    let schedule: Partial<Task> = {};
    if (when === 'date') schedule = date ? whenPatch({ type: 'date', date, end: until || null }, today) : {};
    else if (when) schedule = whenPatch({ type: when as 'today' | 'evening' | 'anytime' | 'someday' }, today);
    const task = await createTask({
      ...schedule,
      title: title.trim(),
      notes,
      markdown,
      projectId: kind === 'project' ? id : null,
      areaId: kind === 'area' ? id : null,
      deadline: deadline || null,
      tagIds: picked,
    });
    closeDialog();
    if (files.length) await attach(task.id, files);
  }

  return (
    <Modal label="Quick Entry" className="quick-entry">
      <form
        onSubmit={(e) => { e.preventDefault(); void save(); }}
        onKeyDown={(e) => { if (e.key === 'Enter' && e.metaKey) { e.preventDefault(); void save(); } }}
        onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          addFiles([...e.dataTransfer.files]);
        }}
        onPaste={(e) => {
          if (!e.clipboardData.files.length || e.clipboardData.types.includes('text/plain')) return;
          e.preventDefault();
          addFiles([...e.clipboardData.files]);
        }}
      >
        <input className="card-title" autoFocus placeholder="New To-Do" aria-label="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea className="notes" placeholder="Notes" aria-label="Notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
        <ul className="attachments">
          {files.map((f, i) => (
            <li key={i} className="attachment">
              <span className="file"><span className="file-name">{f.name}</span><span className="meta">{formatSize(f.size)}</span></span>
              <button type="button" className="icon-btn" title={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>×</button>
            </li>
          ))}
        </ul>
        <MarkdownToggle on={markdown} onChange={setMarkdown} />
        <AttachButton size={14} onFiles={addFiles} />
        <div className="fields">
          <label>List
            <select value={place} onChange={(e) => setPlace(e.target.value)}>
              <option value="">Inbox</option>
              {areas.map((a) => <option key={a.id} value={`area:${a.id}`}>{a.title || 'New Area'}</option>)}
              {projects.filter((p) => p.status === 'open' && !p.trashedAt).map((p) => (
                <option key={p.id} value={`project:${p.id}`}>{p.title || 'New Project'}</option>
              ))}
            </select>
          </label>
          <label>When
            <select value={when} onChange={(e) => setWhen(e.target.value)}>
              <option value="">No date</option>
              <option value="today">Today</option>
              <option value="evening">This Evening</option>
              <option value="date">On a date…</option>
              <option value="anytime">Anytime</option>
              <option value="someday">Someday</option>
            </select>
          </label>
          {when === 'date' && <label>Date<input type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} /></label>}
          {when === 'date' && <label>End date (optional)<input type="date" min={date || today} value={until} onChange={(e) => setUntil(e.target.value)} /></label>}
          <label>Deadline<input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></label>
        </div>
        <div className="tag-bar">
          {tags.map((t) => (
            <button type="button" key={t.id} aria-pressed={picked.includes(t.id)} className={`tag-filter ${picked.includes(t.id) ? 'on' : ''}`}
              onClick={() => setPicked(picked.includes(t.id) ? picked.filter((x) => x !== t.id) : [...picked, t.id])}>
              {t.title}
            </button>
          ))}
        </div>
        <div className="form-actions">
          <button type="button" className="btn" onClick={closeDialog}>Cancel</button>
          <button type="submit" className="btn primary" disabled={!title.trim()}>Save</button>
        </div>
      </form>
    </Modal>
  );
}

interface Hit { key: string; title: string; hint: string; go: () => void }

function QuickFind() {
  const { tasks, projects, areas, tags, projectMap, areaMap, attachments, events } = useData();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const hits = useMemo<Hit[]>(() => {
    const q = query.trim().toLowerCase();
    const has = (s: string) => s.toLowerCase().includes(q);
    const lists = (Object.keys(LIST_META) as ListName[])
      .filter((l) => has(LIST_META[l].title))
      .map((l) => ({ key: l, title: LIST_META[l].title, hint: 'List', go: () => navigate({ type: l }) }));
    if (!q) return lists;

    const found: Hit[] = [
      ...lists,
      ...areas.filter((a) => has(a.title)).map((a) => ({ key: a.id, title: a.title, hint: 'Area', go: () => navigate({ type: 'area', id: a.id }) })),
      ...projects.filter((p) => !p.trashedAt && has(p.title)).map((p) => ({ key: p.id, title: p.title, hint: 'Project', go: () => navigate({ type: 'project', id: p.id }) })),
      ...tags.filter((t) => has(t.title)).map((t) => ({
        key: t.id, title: t.title, hint: 'Tag', go: () => { navigate({ type: 'anytime' }); setTagFilter(t.id); },
      })),
      ...events
        .filter((e) => !e.trashedAt && (has(e.title) || has(e.notes) || attachments.get(e.id)?.some((a) => has(a.name))))
        .map((e) => ({
          key: e.id, title: e.title || 'New Event', hint: 'Event', go: () => { navigate({ type: 'events' }); openEvent(e.id); },
        })),
      ...tasks
        .filter((t) => !t.trashedAt && (has(t.title) || has(t.notes) || t.checklist.some((c) => has(c.title))
          || attachments.get(t.id)?.some((a) => has(a.name))))
        .filter((t) => !t.projectId || !projectMap.get(t.projectId)?.trashedAt)
        .sort((a, b) => Number(a.status !== 'open') - Number(b.status !== 'open'))
        .map((t) => ({
          key: t.id,
          title: t.title || 'New To-Do',
          hint: t.status !== 'open' ? 'Logbook' : projectMap.get(t.projectId ?? '')?.title ?? areaMap.get(t.areaId ?? '')?.title ?? 'To-Do',
          go: () => {
            if (t.status !== 'open') navigate({ type: 'logbook' });
            else if (t.projectId) navigate({ type: 'project', id: t.projectId });
            else if (t.areaId) navigate({ type: 'area', id: t.areaId });
            else if (t.bucket === 'inbox') navigate({ type: 'inbox' });
            else if (t.startDate && t.startDate > todayStr()) navigate({ type: 'upcoming' });
            else if (t.startDate) navigate({ type: 'today' });
            else navigate({ type: t.bucket === 'someday' ? 'someday' : 'anytime' });
            if (t.status === 'open') open(t);
          },
        })),
    ];
    return found.slice(0, 50);
  }, [query, tasks, projects, areas, tags, projectMap, areaMap, attachments, events]);

  useEffect(() => {
    listRef.current?.children[index]?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  const choose = (hit?: Hit) => {
    if (!hit) return;
    close();
    closeDialog();
    hit.go();
  };

  return (
    <Modal label="Quick Find" className="quick-find">
      <div className="find-box">
        <Search size={15} />
        <input
          autoFocus placeholder="Quick Find" aria-label="Quick Find" value={query}
          onChange={(e) => { setQuery(e.target.value); setIndex(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setIndex(Math.min(index + 1, hits.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setIndex(Math.max(index - 1, 0)); }
            if (e.key === 'Enter') choose(hits[index]);
          }}
        />
      </div>
      <div className="find-results" ref={listRef}>
        {hits.map((h, i) => (
          <button key={h.key} className={`menu-item ${i === index ? 'active' : ''}`} onMouseEnter={() => setIndex(i)} onClick={() => choose(h)}>
            <span>{h.title || 'Untitled'}</span>
            <span className="meta">{h.hint}</span>
          </button>
        ))}
        {!hits.length && <p className="meta pad">No matches.</p>}
      </div>
    </Modal>
  );
}

function TagRow({ id, title }: { id: string; title: string }) {
  const [draft, setDraft, flush] = useDraft(title, (v) => v.trim() && updateTag(id, v.trim()));
  return (
    <div className="tag-row">
      <input aria-label="Tag name" value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={flush} />
      <button className="btn small" onClick={() => deleteTag(id)}>Delete</button>
    </div>
  );
}

export function setTheme(theme: string) {
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  localStorage.setItem('theme', theme);
}

function SettingsDialog() {
  const { tags } = useData();
  const [theme, setThemeState] = useState(localStorage.getItem('theme') ?? 'system');
  const [permission, setPermission] = useState('Notification' in window ? Notification.permission : 'unsupported');
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [tag, setTag] = useState('');

  useEffect(() => void navigator.storage?.persisted?.().then(setPersisted), []);

  async function onImport(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const backup = parseBackup(await file.text());
      const ok = await ask(
        'Replace all data?',
        `Everything here will be replaced by the ${backup.tasks.length} to-dos and ${backup.projects.length} projects in "${file.name}". Export first if you want to keep what you have.${useCloud.getState().status === 'off' ? '' : ' Because you share through iCloud, this replaces the data on your other devices too.'}`,
        'Replace',
      );
      if (!ok) return;
      await importBackup(backup);
      closeDialog();
      navigate({ type: 'today' });
      toast({ title: 'Backup restored' });
    } catch (e) {
      toast({ title: 'Import failed', body: (e as Error).message });
    }
  }

  return (
    <Modal label="Settings" className="settings">
      <h3>Settings</h3>
      <h4>Appearance</h4>
      <select aria-label="Appearance" value={theme} onChange={(e) => { setTheme(e.target.value); setThemeState(e.target.value); }}>
        <option value="system">Match system</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>

      <h4>Reminders</h4>
      <p className="meta">Reminders are shown while mikes-todo is open.</p>
      {permission === 'default'
        ? <button className="btn" onClick={() => Notification.requestPermission().then(setPermission)}>Allow notifications</button>
        : <p>Notifications: {permission === 'granted' ? 'allowed' : permission === 'denied' ? 'blocked in your browser settings' : 'not supported here'}</p>}

      <h4>Tags</h4>
      {tags.map((t) => <TagRow key={t.id} id={t.id} title={t.title} />)}
      <form className="tag-row" onSubmit={(e) => { e.preventDefault(); if (tag.trim()) void createTag(tag); setTag(''); }}>
        <input placeholder="New tag" aria-label="New tag" value={tag} onChange={(e) => setTag(e.target.value)} />
        <button className="btn small" type="submit">Add</button>
      </form>

      <ICloudSettings />

      <h4>Backup</h4>
      <p className="meta">
        Your data lives in this browser.
        {persisted === true && ' The browser has agreed to keep it.'}
        {persisted === false && ' The browser may clear it if disk space runs low, so export now and then.'}
      </p>
      <div className="backup">
        <button className="btn" onClick={async () => download(await exportBackup(), `mikes-todo-backup-${todayStr()}.json`)}>Export backup</button>
        <label className="btn">Import backup…<input type="file" accept=".json,application/json" hidden onChange={(e) => onImport(e.currentTarget)} /></label>
      </div>
      <div className="form-actions"><button className="btn primary" onClick={closeDialog}>Done</button></div>
    </Modal>
  );
}

export const SHORTCUTS: [string, string][] = [
  ['N or Space', 'New to-do'], ['Q', 'Quick Entry'], ['⌘F or /', 'Quick Find'], ['↑ ↓', 'Select (⇧ to extend)'],
  ['Return', 'Open'], ['Esc', 'Close'], ['⌘K', 'Complete'], ['⌥⌘K', 'Cancel'], ['⌘S', 'When'], ['T', 'Move to Today'],
  ['E', 'This Evening'], ['⇧⌘D', 'Deadline'], ['⇧⌘M', 'Move'], ['G', 'Tags'], ['⌘D', 'Duplicate'], ['⌫', 'Delete'],
  ['⌘A', 'Select all'], ['⌘Z / ⇧⌘Z', 'Undo / Redo'], ['1 – 7', 'Inbox … Trash'], ['8', 'Events'], ['?', 'This list'],
];

function Shortcuts() {
  return (
    <Modal label="Keyboard shortcuts" className="shortcuts">
      <h3>Keyboard shortcuts</h3>
      <dl>
        {SHORTCUTS.map(([keys, what]) => <div key={keys}><dt><kbd>{keys}</kbd></dt><dd>{what}</dd></div>)}
      </dl>
    </Modal>
  );
}

function Toasts() {
  const toasts = useUI((s) => s.toasts);
  const { taskMap } = useData();
  return (
    <div className="toasts" role="status">
      {toasts.map((t) => (
        <div key={t.id} className="toast">
          <div>
            <b>{t.title}</b>
            {t.body && <p>{t.body}</p>}
          </div>
          {t.taskId && taskMap.get(t.taskId) && (
            <button className="btn small" onClick={() => {
              const task = taskMap.get(t.taskId!)!;
              navigate({ type: 'today' });
              open(task);
              dismissToast(t.id);
            }}>Show</button>
          )}
          <button className="btn small" onClick={() => dismissToast(t.id)}>Dismiss</button>
        </div>
      ))}
    </div>
  );
}
