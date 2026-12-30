import { CalendarRange, Paperclip, Trash2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { discardEventIfEmpty, setEventDates, trashEvent, updateEvent } from '../db/actions';
import type { CalendarEvent, DateStr } from '../db/schema';
import { dayLabel, endOf, spanLabel } from '../domain/dates';
import { useDraft } from '../hooks/useDraft';
import { useData } from '../state/data';
import { close, openEvent, useUI } from '../state/ui';
import { attach, AttachButton, Attachments, DropZone } from './Attachments';
import { Empty } from './common';
import { MonthView } from './MonthView';
import { MarkdownToggle, Notes } from './Notes';
import { Timeline } from './Timeline';

export function eventDates(e: CalendarEvent, today: DateStr): string {
  const end = endOf(e);
  return end ? spanLabel(e.startDate, end, today) : dayLabel(e.startDate, today);
}

export function Events() {
  const { events, today, attachments } = useData();
  const openId = useUI((s) => s.openEventId);
  const live = events.filter((e) => e.trashedAt == null);
  const last = (e: CalendarEvent) => endOf(e) ?? e.startDate;
  const groups: [string, CalendarEvent[]][] = [
    ['Now', live.filter((e) => e.startDate <= today && last(e) >= today)],
    ['Upcoming', live.filter((e) => e.startDate > today)],
    ['Past', live.filter((e) => last(e) < today).reverse()],
  ];

  // The open card stays in one place, so changing its dates does not move it mid-edit.
  const open = live.find((e) => e.id === openId);
  return (
    <>
      <Timeline events={live} today={today} />
      <MonthView events={live} today={today} />
      {open && <EventCard key={open.id} event={open} />}
      {!live.length && <Empty>No events yet. Click a day, or press N, to add one.</Empty>}
      {groups.map(([name, mine]) => mine.some((e) => e !== open) && (
        <section key={name}>
          <h2>{name}</h2>
          {mine.filter((e) => e !== open).map((e) => (
            <button key={e.id} className="row event-row" data-event-id={e.id} onClick={() => openEvent(e.id)}>
              <CalendarRange size={14} className="meta" />
              <span className={`row-main row-title ${e.title ? '' : 'placeholder'}`}>{e.title || 'New Event'}</span>
              {attachments.has(e.id) && <Paperclip className="meta" size={12} />}
              <span className="when">{eventDates(e, today)}</span>
            </button>
          ))}
        </section>
      ))}
    </>
  );
}

function EventCard({ event }: { event: CalendarEvent }) {
  const [title, setTitle, flush] = useDraft(event.title, (v) => updateEvent(event.id, { title: v }, `etitle:${event.id}`));
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!event.title) input.current?.focus();
    input.current?.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A card closed while still blank is thrown away (after the drafts have saved).
  useEffect(() => () => {
    queueMicrotask(() => {
      if (useUI.getState().openEventId !== event.id) void discardEventIfEmpty(event.id);
    });
  }, [event.id]);

  return (
    <div data-event-id={event.id}>
      <DropZone ownerId={event.id} className="card">
        <div className="card-top">
          <CalendarRange size={16} className="meta" />
          <input
            ref={input} className="card-title" placeholder="New Event" aria-label="Title" value={title}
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
          <div className="event-dates">
            <label>Starts <DateInput value={event.startDate} onSave={(d) => d && setEventDates(event.id, { startDate: d })} /></label>
            <label>Ends <DateInput value={endOf(event) ?? event.startDate} min={event.startDate}
              onSave={(d) => setEventDates(event.id, { endDate: d })} /></label>
          </div>
          <Notes
            value={event.notes}
            markdown={!!event.markdown}
            onSave={(notes) => updateEvent(event.id, { notes }, `enotes:${event.id}`)}
          />
          <Attachments ownerId={event.id} />
          <div className="card-foot">
            <div className="card-tools">
              <MarkdownToggle on={!!event.markdown} onChange={(markdown) => updateEvent(event.id, { markdown })} />
              <AttachButton onFiles={(files) => void attach(event.id, files)} />
              <button className="icon-btn" title="Delete" onClick={() => { flush(); close(); void trashEvent(event.id); }}><Trash2 size={16} /></button>
            </div>
          </div>
        </div>
      </DropZone>
    </div>
  );
}

/** Saves on leaving the field, so a half-typed year is never stored. */
function DateInput({ value, min, onSave }: { value: DateStr; min?: DateStr; onSave: (d: DateStr | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current!.value = value;
  }, [value]);
  const commit = () => {
    const next = ref.current!.value;
    if (next !== value && (!next || next >= '1900')) onSave(next || null);
    else ref.current!.value = value;
  };
  return (
    <input
      ref={ref} type="date" min={min} defaultValue={value}
      onBlur={commit}
      // A day picked from the calendar arrives whole; typed years pass through 0002, 0020, 0202.
      onChange={(e) => e.target.value >= '1900' && e.target.value !== value && onSave(e.target.value)}
    />
  );
}
