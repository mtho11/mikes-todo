import { format } from 'date-fns';
import { Archive, BookCheck, CalendarDays, CalendarRange, Inbox, Layers, Moon, Repeat, Star, Trash2 } from 'lucide-react';
import { emptyTrash, moveTasks, restoreEvent, restoreProject, setWhen } from '../db/actions';
import type { Project, Task } from '../db/schema';
import { dayLabel, fromStr, plusDays } from '../domain/dates';
import { doneInList, inList, upcomingDate, type ListName } from '../domain/lists';
import { useData, usePlaced } from '../state/data';
import { ask, navigate, openPicker, useUI } from '../state/ui';
import { Events, eventDates } from './Events';
import { Empty, ProgressCircle } from './common';
import { TaskSection } from './sections';
import { TagBar, useFilters } from './TagBar';

export const LIST_META: Record<ListName, { title: string; icon: typeof Star; color: string }> = {
  inbox: { title: 'Inbox', icon: Inbox, color: 'var(--blue)' },
  today: { title: 'Today', icon: Star, color: 'var(--yellow)' },
  upcoming: { title: 'Upcoming', icon: CalendarDays, color: 'var(--red)' },
  events: { title: 'Events', icon: CalendarRange, color: 'var(--moon)' },
  anytime: { title: 'Anytime', icon: Layers, color: 'var(--teal)' },
  someday: { title: 'Someday', icon: Archive, color: 'var(--tan)' },
  logbook: { title: 'Logbook', icon: BookCheck, color: 'var(--green)' },
  trash: { title: 'Trash', icon: Trash2, color: 'var(--muted)' },
};

export function ProjectLink({ project, note }: { project: Project; note?: string }) {
  return (
    <button className="row project-link" onClick={() => navigate({ type: 'project', id: project.id })}>
      <ProgressCircle project={project} />
      <span className="row-main row-title">{project.title || 'New Project'}</span>
      {note && <span className="meta">{note}</span>}
    </button>
  );
}

export function ListView({ list }: { list: ListName }) {
  const meta = LIST_META[list];
  const Icon = meta.icon;
  const { tasks, ctx } = usePlaced();
  const { shown, all } = useFilters(
    tasks.filter((t) => inList(list, t, ctx)),
    tasks.filter((t) => doneInList(list, t, ctx)),
  );

  return (
    <>
      <header className="view-head">
        <Icon size={24} style={{ color: meta.color }} />
        <h1>{meta.title}</h1>
      </header>
      {list !== 'events' && <TagBar tasks={all} />}
      {list === 'inbox' && <Plain id="inbox" tasks={shown} accept={(ids) => moveTasks(ids, { type: 'inbox' })} empty="Your Inbox is empty." />}
      {list === 'today' && <Today tasks={shown} />}
      {list === 'upcoming' && <Upcoming tasks={shown} />}
      {list === 'events' && <Events />}
      {list === 'anytime' && <Anytime tasks={shown} />}
      {list === 'someday' && <Someday tasks={shown} />}
      {list === 'logbook' && <Logbook tasks={shown} />}
      {list === 'trash' && <Trash tasks={shown} />}
    </>
  );
}

function Plain({ id, tasks, accept, empty }: { id: string; tasks: Task[]; accept: (ids: string[]) => unknown; empty: string }) {
  return (
    <TaskSection
      section={{ id, tasks, order: 'order', accept }}
      extra={!tasks.length && <Empty>{empty}</Empty>}
    />
  );
}

function Today({ tasks }: { tasks: Task[] }) {
  const { today } = useData();
  const sorted = [...tasks].sort((a, b) => a.todayOrder - b.todayOrder);
  const isEvening = (t: Task) => t.evening && t.startDate === today;
  const day = sorted.filter((t) => !isEvening(t));
  const evening = sorted.filter(isEvening);
  return (
    <>
      <TaskSection
        section={{ id: 'today', tasks: day, order: 'todayOrder', accept: (ids) => setWhen(ids, { type: 'today' }) }}
        show={{ showParent: true }}
        extra={!tasks.length && <Empty>Nothing scheduled for today.</Empty>}
      />
      {evening.length > 0 && (
        <TaskSection
          section={{ id: 'evening', tasks: evening, order: 'todayOrder', accept: (ids) => setWhen(ids, { type: 'evening' }) }}
          header={<h2><Moon size={16} className="moon" /> This Evening</h2>}
          show={{ showParent: true }}
        />
      )}
    </>
  );
}

function Upcoming({ tasks }: { tasks: Task[] }) {
  const { today, rules } = useData();
  const tagFilter = useUI((s) => s.tagFilter);
  const statusFilter = useUI((s) => s.statusFilter);
  const scheduled = rules.filter(
    // A copy not made yet can't be done, but it will carry the label.
    (r) => r.nextDate && r.nextDate > today && (!statusFilter || r.template.progress === statusFilter) && (!tagFilter || r.template.tagIds.includes(tagFilter)),
  );
  const nextWeek = Array.from({ length: 7 }, (_, i) => plusDays(today, i + 1));
  const lastDay = nextWeek[6];
  const on = (date: string) => tasks.filter((t) => upcomingDate(t, today) === date);

  const ghosts = (match: (date: string) => boolean) =>
    scheduled.filter((r) => match(r.nextDate!)).sort((a, b) => a.nextDate!.localeCompare(b.nextDate!)).map((r) => (
      <button key={r.id} className="row ghost" title="Repeating to-do" onClick={(e) => openPicker('repeat', [r.id], e.currentTarget)}>
        <Repeat size={14} />
        <span className="row-main row-title">{r.template.title || 'New To-Do'}</span>
        <span className="meta">{dayLabel(r.nextDate!, today)}</span>
      </button>
    ));

  const months = [...new Set([
    ...tasks.map((t) => upcomingDate(t, today)!),
    ...scheduled.map((r) => r.nextDate!),
  ].filter((d) => d > lastDay).map((d) => d.slice(0, 7)))].sort();

  return (
    <>
      {nextWeek.map((date, i) => (
        <TaskSection
          key={date}
          section={{ id: `day:${date}`, tasks: on(date), order: 'order', accept: (ids) => setWhen(ids, { type: 'date', date }) }}
          header={
            <h2 className="day">
              <b>{fromStr(date).getDate()}</b> {i === 0 ? 'Tomorrow' : format(fromStr(date), 'EEEE')}
            </h2>
          }
          extra={ghosts((d) => d === date)}
        />
      ))}
      {months.map((month) => {
        const mine = tasks
          .filter((t) => { const d = upcomingDate(t, today)!; return d > lastDay && d.startsWith(month); })
          .sort((a, b) => upcomingDate(a, today)!.localeCompare(upcomingDate(b, today)!));
        return (
          <TaskSection
            key={month}
            section={{ id: `month:${month}`, tasks: mine }}
            header={<h2>{format(fromStr(`${month}-01`), month.slice(0, 4) === today.slice(0, 4) ? 'MMMM' : 'MMMM yyyy')}</h2>}
            show={{ showWhen: true }}
            extra={ghosts((d) => d > lastDay && d.startsWith(month))}
          />
        );
      })}
    </>
  );
}

function Anytime({ tasks }: { tasks: Task[] }) {
  const { areas, projects } = useData();
  const group = (id: string, mine: Task[], accept: (ids: string[]) => unknown, header?: React.ReactNode) => (
    <TaskSection key={id} section={{ id, tasks: mine, order: 'order', accept }} header={header} show={{ showWhen: true }} />
  );
  return (
    <>
      {group('anytime', tasks.filter((t) => !t.projectId && !t.areaId), (ids) => moveTasks(ids, { type: 'none' }))}
      {areas.map((a) => {
        const mine = tasks.filter((t) => t.areaId === a.id && !t.projectId);
        return mine.length > 0 && group(a.id, mine, (ids) => moveTasks(ids, { type: 'area', id: a.id }),
          <h2><button className="link" onClick={() => navigate({ type: 'area', id: a.id })}>{a.title || 'New Area'}</button></h2>);
      })}
      {projects.map((p) => {
        const mine = tasks.filter((t) => t.projectId === p.id);
        return mine.length > 0 && group(p.id, mine, (ids) => moveTasks(ids, { type: 'project', id: p.id }),
          <h2><ProgressCircle project={p} size={14} /> <button className="link" onClick={() => navigate({ type: 'project', id: p.id })}>{p.title || 'New Project'}</button></h2>);
      })}
      {!tasks.length && <Empty>Nothing to do any time.</Empty>}
    </>
  );
}

function Someday({ tasks }: { tasks: Task[] }) {
  const { projects } = useData();
  const later = projects.filter((p) => p.bucket === 'someday' && p.status === 'open' && p.trashedAt == null);
  return (
    <>
      {later.map((p) => <ProjectLink key={p.id} project={p} />)}
      <TaskSection
        section={{ id: 'someday', tasks, order: 'order', accept: (ids) => setWhen(ids, { type: 'someday' }) }}
        show={{ showParent: true }}
        extra={!tasks.length && !later.length && <Empty>Ideas for some day go here.</Empty>}
      />
    </>
  );
}

function Logbook({ tasks }: { tasks: Task[] }) {
  const { today, projects } = useData();
  const label = (at: number) => {
    const d = new Date(at);
    const date = format(d, 'yyyy-MM-dd');
    if (date === today) return 'Today';
    if (date === plusDays(today, -1)) return 'Yesterday';
    return format(d, 'MMMM yyyy');
  };
  const sorted = [...tasks].sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
  const groups = new Map<string, Task[]>();
  for (const t of sorted) {
    const key = label(t.completedAt ?? 0);
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const finished = projects.filter((p) => p.status !== 'open' && p.trashedAt == null);
  return (
    <>
      {finished.map((p) => <ProjectLink key={p.id} project={p} note="Completed project" />)}
      {[...groups].map(([name, mine]) => (
        <TaskSection key={name} section={{ id: `log:${name}`, tasks: mine }} header={<h2>{name}</h2>} show={{ showParent: true }} />
      ))}
      {!tasks.length && !finished.length && <Empty>Completed to-dos are kept here.</Empty>}
    </>
  );
}

function Trash({ tasks }: { tasks: Task[] }) {
  const { projects, events, today } = useData();
  const goneEvents = events.filter((e) => e.trashedAt != null);
  const gone = projects.filter((p) => p.trashedAt != null);
  const sorted = [...tasks].sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0));
  const empty = !tasks.length && !gone.length && !goneEvents.length;

  async function onEmpty() {
    if (await ask('Empty the Trash?', 'This permanently deletes everything in it. It cannot be undone.', 'Empty Trash')) await emptyTrash();
  }

  return (
    <>
      {!empty && <button className="btn" onClick={onEmpty}>Empty Trash…</button>}
      {gone.map((p) => (
        <div key={p.id} className="row">
          <ProgressCircle project={p} />
          <span className="row-main row-title">{p.title || 'New Project'}</span>
          <button className="btn small" onClick={() => restoreProject(p.id)}>Restore</button>
        </div>
      ))}
      {goneEvents.map((e) => (
        <div key={e.id} className="row">
          <CalendarRange size={14} className="meta" />
          <span className="row-main row-title">{e.title || 'New Event'}</span>
          <span className="meta">{eventDates(e, today)}</span>
          <button className="btn small" onClick={() => restoreEvent(e.id)}>Restore</button>
        </div>
      ))}
      <TaskSection section={{ id: 'trash', tasks: sorted }} show={{ showParent: true }} extra={empty && <Empty>The Trash is empty.</Empty>} />
    </>
  );
}
