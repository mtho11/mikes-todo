import { Archive, Box, Check, Circle, Inbox, Layers, Moon, Star } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  completeProject, createTag, duplicateTasks, moveTasks, restoreTasks, setDeadline, setReminder, setRepeat,
  setWhen, stopRepeat, toggleTag, trashTasks, updateProject, whenPatch, type When,
} from '../db/actions';
import type { RepeatConfig, RepeatUnit } from '../db/schema';
import { dayLabel, endOf, fromStr } from '../domain/dates';
import { STATUSES, statusOf, type TaskStatus } from '../domain/status';
import { askForNotifications } from '../hooks/useReminders';
import { useData } from '../state/data';
import { changeStatus, chooseStatus, close, closePicker, openPicker, useUI, type Picker } from '../state/ui';
import { Calendar } from './Calendar';
import { confirmTrashProject } from './ProjectView';
import { ProgressCircle } from './common';
import { STATUS_META, StatusIcon } from './status';

export function PickerHost() {
  const picker = useUI((s) => s.picker);
  return picker ? <Popover key={`${picker.kind}:${picker.ids.join()}`} picker={picker} /> : null;
}

function Popover({ picker }: { picker: Picker }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: picker.x, top: picker.y });

  // Keep the popover on screen.
  useLayoutEffect(() => {
    const el = ref.current!;
    const fit = () => setPos({
      left: Math.max(8, Math.min(picker.x, window.innerWidth - el.offsetWidth - 8)),
      top: Math.max(8, Math.min(picker.y, window.innerHeight - el.offsetHeight - 8)),
    });
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [picker.x, picker.y]);

  const content = {
    when: <WhenPicker picker={picker} />,
    deadline: <DeadlinePicker picker={picker} />,
    status: <StatusPicker picker={picker} />,
    tags: <TagPicker picker={picker} />,
    move: <MovePicker picker={picker} />,
    repeat: <RepeatPicker picker={picker} />,
    menu: <Menu picker={picker} />,
  }[picker.kind];

  return (
    <>
      <div className="overlay clear" onMouseDown={closePicker} onContextMenu={(e) => { e.preventDefault(); closePicker(); }} />
      <div className="popover" ref={ref} style={pos} role="dialog">{content}</div>
    </>
  );
}

function Item({ icon, children, onClick, on }: { icon?: ReactNode; children: ReactNode; onClick: () => void; on?: boolean }) {
  return (
    <button className="menu-item" onClick={onClick}>
      {icon}
      <span>{children}</span>
      {on && <Check size={14} className="tick" />}
    </button>
  );
}

function useTarget(picker: Picker) {
  const { taskMap, projectMap } = useData();
  return picker.target === 'project' ? projectMap.get(picker.ids[0]) : taskMap.get(picker.ids[0]);
}

function WhenPicker({ picker }: { picker: Picker }) {
  const { today, taskMap } = useData();
  const item = useTarget(picker);
  const isTask = picker.target === 'tasks';
  const task = isTask ? taskMap.get(picker.ids[0]) : undefined;
  const [time, setTime] = useState(task?.reminder ?? '');
  const end = task ? endOf(task) : null;
  const [range, setRange] = useState(!!end);
  /** The first day of a range being picked. */
  const [from, setFrom] = useState<string | null>(null);

  const toggleRange = () => {
    setRange(!range);
    // A to-do with a single date only needs its last day.
    setFrom(!range && !end && task?.startDate && task.startDate >= today ? task.startDate : null);
  };

  const pickDay = (date: string) => {
    if (!range) apply({ type: 'date', date, end: null });
    else if (!from || date < from) setFrom(date);
    else apply({ type: 'date', date: from, end: date });
  };

  const apply = (when: When) => {
    if (isTask) void setWhen(picker.ids, when);
    else {
      const { bucket, startDate } = whenPatch(when, today);
      void updateProject(picker.ids[0], { bucket: bucket === 'someday' ? 'someday' : 'anytime', startDate });
    }
    closePicker();
  };

  return (
    <>
      <div className="pop-title">When?</div>
      <Item icon={<Star size={15} className="star" />} onClick={() => apply({ type: 'today' })}>Today</Item>
      {isTask && <Item icon={<Moon size={15} className="moon" />} onClick={() => apply({ type: 'evening' })}>This Evening</Item>}
      <Calendar value={from ?? item?.startDate ?? null} end={from ? null : end} today={today} min={today} onPick={pickDay} />
      {isTask && (
        <div className="range-row">
          <label><input type="checkbox" checked={range} onChange={toggleRange} /> Date range</label>
          {range && (
            <span className="meta" role="status">
              {from ? `From ${dayLabel(from, today)}: pick the last day` : 'Pick the first day'}
            </span>
          )}
        </div>
      )}
      <Item icon={<Archive size={15} />} onClick={() => apply({ type: 'someday' })}>Someday</Item>
      <Item icon={<Layers size={15} />} onClick={() => apply({ type: 'anytime' })}>Anytime (clear date)</Item>
      {isTask && (
        <form
          className="reminder"
          onSubmit={(e) => {
            e.preventDefault();
            if (time) askForNotifications();
            void setReminder(picker.ids, time || null);
            closePicker();
          }}
        >
          <label>Reminder <input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
          <button className="btn small" type="submit">{time || !task?.reminder ? 'Set' : 'Remove'}</button>
        </form>
      )}
    </>
  );
}

function DeadlinePicker({ picker }: { picker: Picker }) {
  const { today } = useData();
  const item = useTarget(picker);
  const apply = (date: string | null) => {
    if (picker.target === 'tasks') void setDeadline(picker.ids, date);
    else void updateProject(picker.ids[0], { deadline: date });
    closePicker();
  };
  return (
    <>
      <div className="pop-title">Deadline</div>
      <Calendar value={item?.deadline ?? null} today={today} onPick={apply} />
      {item?.deadline && <Item onClick={() => apply(null)}>Remove deadline</Item>}
    </>
  );
}

function StatusPicker({ picker }: { picker: Picker }) {
  const { taskMap } = useData();
  const tasks = picker.ids.flatMap((id) => taskMap.get(id) ?? []);
  const every = (value: TaskStatus | null) => tasks.every((t) => statusOf(t) === value);
  const apply = (value: TaskStatus | null) => {
    void chooseStatus(picker.ids, value);
    closePicker();
  };
  return (
    <>
      <div className="pop-title">Status</div>
      {STATUSES.map((s) => (
        <Item key={s} icon={<StatusIcon status={s} size={15} />} on={every(s)} onClick={() => apply(s)}>{STATUS_META[s].label}</Item>
      ))}
      <Item icon={<Circle size={15} />} on={every(null)} onClick={() => apply(null)}>No status</Item>
    </>
  );
}

function TagPicker({ picker }: { picker: Picker }) {
  const { tags } = useData();
  const item = useTarget(picker);
  const [text, setText] = useState('');
  const matches = tags.filter((t) => t.title.toLowerCase().includes(text.trim().toLowerCase()));
  const has = item?.tagIds ?? [];

  const toggle = (id: string) => {
    if (picker.target === 'tasks') void toggleTag(picker.ids, id);
    else void updateProject(picker.ids[0], { tagIds: has.includes(id) ? has.filter((x) => x !== id) : [...has, id] });
  };

  return (
    <>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const name = text.trim();
          if (!name) return closePicker();
          const exact = tags.find((t) => t.title.toLowerCase() === name.toLowerCase());
          toggle(exact ? exact.id : (await createTag(name)).id);
          setText('');
        }}
      >
        <input className="pop-input" autoFocus placeholder="Find or create a tag" value={text} onChange={(e) => setText(e.target.value)} />
      </form>
      <div className="pop-scroll">
        {matches.map((t) => <Item key={t.id} on={has.includes(t.id)} onClick={() => toggle(t.id)}>{t.title}</Item>)}
        {!matches.length && <p className="meta pad">{text ? 'Press Return to create it.' : 'No tags yet.'}</p>}
      </div>
    </>
  );
}

function MovePicker({ picker }: { picker: Picker }) {
  const { areas, projects } = useData();
  const item = useTarget(picker);
  const [text, setText] = useState('');
  const match = (s: string) => s.toLowerCase().includes(text.trim().toLowerCase());
  const active = projects.filter((p) => p.status === 'open' && p.trashedAt == null && match(p.title));

  const done = () => closePicker();
  if (picker.target === 'project')
    return (
      <>
        <div className="pop-title">Move to area</div>
        <Item on={!item?.areaId} onClick={() => { void updateProject(picker.ids[0], { areaId: null }); done(); }}>No area</Item>
        {areas.map((a) => (
          <Item key={a.id} icon={<Box size={15} />} on={item?.areaId === a.id} onClick={() => { void updateProject(picker.ids[0], { areaId: a.id }); done(); }}>
            {a.title || 'New Area'}
          </Item>
        ))}
      </>
    );

  return (
    <>
      <input className="pop-input" autoFocus placeholder="Move to…" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="pop-scroll">
        {match('Inbox') && <Item icon={<Inbox size={15} />} onClick={() => { void moveTasks(picker.ids, { type: 'inbox' }); done(); }}>Inbox</Item>}
        {match('No project or area') && <Item onClick={() => { void moveTasks(picker.ids, { type: 'none' }); done(); }}>No project or area</Item>}
        {areas.filter((a) => match(a.title)).map((a) => (
          <Item key={a.id} icon={<Box size={15} />} onClick={() => { void moveTasks(picker.ids, { type: 'area', id: a.id }); done(); }}>{a.title || 'New Area'}</Item>
        ))}
        {active.map((p) => (
          <Item key={p.id} icon={<ProgressCircle project={p} size={14} />} onClick={() => { void moveTasks(picker.ids, { type: 'project', id: p.id }); done(); }}>
            {p.title || 'New Project'}
          </Item>
        ))}
      </div>
    </>
  );
}

function RepeatPicker({ picker }: { picker: Picker }) {
  const { taskMap, rules, today } = useData();
  // Opened from a to-do, or from a scheduled rule in Upcoming.
  const task = taskMap.get(picker.ids[0]);
  const rule = rules.find((r) => r.id === (task ? task.repeatId : picker.ids[0]));
  const start = fromStr(rule?.anchor ?? task?.startDate ?? today);
  const [form, setForm] = useState<RepeatConfig>({
    mode: rule?.mode ?? 'schedule',
    unit: rule?.unit ?? 'week',
    interval: rule?.interval ?? 1,
    weekdays: rule?.weekdays.length ? rule.weekdays : [start.getDay()],
  });
  const change = (patch: Partial<RepeatConfig>) => setForm({ ...form, ...patch });
  const source = task ?? [...taskMap.values()].filter((t) => t.repeatId === rule?.id && !t.trashedAt).sort((a, b) => b.createdAt - a.createdAt)[0];

  return (
    <form
      className="repeat-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (source) void setRepeat(source.id, form);
        closePicker();
      }}
    >
      <div className="pop-title">Repeat</div>
      <select aria-label="Repeat type" value={form.mode} onChange={(e) => change({ mode: e.target.value as RepeatConfig['mode'] })}>
        <option value="schedule">On a fixed schedule</option>
        <option value="completion">After completion</option>
      </select>
      <label>
        Every
        <input type="number" min={1} max={999} value={form.interval} onChange={(e) => change({ interval: Math.max(1, Number(e.target.value) || 1) })} />
        <select aria-label="Unit" value={form.unit} onChange={(e) => change({ unit: e.target.value as RepeatUnit })}>
          {(['day', 'week', 'month', 'year'] as const).map((u) => <option key={u} value={u}>{u}{form.interval > 1 ? 's' : ''}</option>)}
        </select>
      </label>
      {form.mode === 'schedule' && form.unit === 'week' && (
        <div className="weekdays">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
            <button
              type="button"
              key={i}
              aria-label={['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][i]}
              aria-pressed={form.weekdays.includes(i)}
              onClick={() => change({ weekdays: form.weekdays.includes(i) ? form.weekdays.filter((x) => x !== i) : [...form.weekdays, i] })}
            >
              {d}
            </button>
          ))}
        </div>
      )}
      <div className="form-actions">
        {rule && <button type="button" className="btn small" onClick={() => { void stopRepeat(rule.id); closePicker(); }}>Stop repeating</button>}
        <button className="btn small primary" type="submit" disabled={!source}>Save</button>
      </div>
    </form>
  );
}

function Menu({ picker }: { picker: Picker }) {
  const { taskMap, projectMap } = useData();
  const point = { x: picker.x, y: picker.y };
  const go = (kind: Picker['kind']) => () => openPicker(kind, picker.ids, point, picker.target);
  const run = (fn: () => unknown) => () => { closePicker(); close(); void fn(); };

  if (picker.target === 'project') {
    const project = projectMap.get(picker.ids[0]);
    const done = project?.status !== 'open';
    return (
      <>
        <Item onClick={go('when')}>When…</Item>
        <Item onClick={go('deadline')}>Deadline…</Item>
        <Item onClick={go('tags')}>Tags…</Item>
        <Item onClick={go('move')}>Move to area…</Item>
        <Item onClick={run(() => completeProject(picker.ids[0], !done))}>{done ? 'Reopen project' : 'Complete project'}</Item>
        <Item onClick={run(() => confirmTrashProject(picker.ids[0]))}>Delete project</Item>
      </>
    );
  }

  const tasks = picker.ids.flatMap((id) => taskMap.get(id) ?? []);
  if (tasks.some((t) => t.trashedAt != null))
    return <Item onClick={run(() => restoreTasks(picker.ids))}>Put back</Item>;
  const open = tasks.some((t) => t.status === 'open');
  return (
    <>
      <Item onClick={go('when')}>When…</Item>
      <Item onClick={go('move')}>Move…</Item>
      <Item onClick={go('status')}>Status…</Item>
      <Item onClick={go('tags')}>Tags…</Item>
      <Item onClick={go('deadline')}>Deadline…</Item>
      {picker.ids.length === 1 && <Item onClick={go('repeat')}>Repeat…</Item>}
      <Item onClick={run(() => changeStatus(picker.ids, open ? 'completed' : 'open'))}>{open ? 'Complete' : 'Reopen'}</Item>
      {open && <Item onClick={run(() => changeStatus(picker.ids, 'canceled'))}>Cancel</Item>}
      <Item onClick={run(() => duplicateTasks(picker.ids))}>Duplicate</Item>
      <Item onClick={run(() => trashTasks(picker.ids))}>Delete</Item>
    </>
  );
}
