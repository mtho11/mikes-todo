import { addDays, addMonths, endOfMonth, endOfWeek, format, startOfMonth, startOfWeek } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createEvent } from '../db/actions';
import type { CalendarEvent, DateStr } from '../db/schema';
import { fromStr, toStr } from '../domain/dates';
import { weekBars } from '../domain/weeks';
import { openEvent, useUI } from '../state/ui';

export function MonthView({ events, today }: { events: CalendarEvent[]; today: DateStr }) {
  const openId = useUI((s) => s.openEventId);
  const [month, setMonth] = useState(() => startOfMonth(fromStr(today)));

  // Show the month of whichever event is opened, and follow it when its first day changes.
  const openStart = events.find((e) => e.id === openId)?.startDate;
  useEffect(() => {
    if (openStart) setMonth(startOfMonth(fromStr(openStart)));
  }, [openId, openStart]);

  const weeks: Date[][] = [];
  for (let d = startOfWeek(month); d <= endOfWeek(endOfMonth(month)); ) {
    const week = Array.from({ length: 7 }, (_, i) => addDays(d, i));
    weeks.push(week);
    d = addDays(d, 7);
  }

  return (
    <div className="month">
      <div className="month-head">
        <h2>{format(month, 'MMMM yyyy')}</h2>
        <button className="btn small" onClick={() => setMonth(startOfMonth(fromStr(today)))}>Today</button>
        <button className="icon-btn" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={16} /></button>
        <button className="icon-btn" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={16} /></button>
      </div>
      <div className="month-week month-dows">
        {weeks[0].map((d) => <span key={d.getDay()}>{format(d, 'EEE')}</span>)}
      </div>
      {weeks.map((week) => {
        const bars = weekBars(events, toStr(week[0]));
        const lanes = Math.max(0, ...bars.map((b) => b.lane + 1));
        return (
          <div key={toStr(week[0])} className="month-week" style={{ gridTemplateRows: `24px ${'20px '.repeat(lanes)}minmax(${Math.max(8, 48 - lanes * 22)}px, auto)` }}>
            {week.map((d, i) => {
              const s = toStr(d);
              return (
                <button
                  key={s}
                  className={`month-day ${d.getMonth() !== month.getMonth() ? 'other' : ''} ${s === today ? 'today' : ''}`}
                  style={{ gridColumn: i + 1 }}
                  aria-label={`New event on ${format(d, 'MMMM d, yyyy')}`}
                  title="New event"
                  onClick={async () => openEvent((await createEvent({ startDate: s })).id)}
                >
                  <span>{d.getDate()}</span>
                </button>
              );
            })}
            {bars.map((b) => (
              <button
                key={b.event.id}
                className={`month-bar ${b.before ? 'from-before' : ''} ${b.after ? 'goes-on' : ''} ${b.event.id === openId ? 'current' : ''}`}
                style={{ gridColumn: `${b.from + 1} / ${b.to + 2}`, gridRow: b.lane + 2 }}
                data-event-id={b.event.id}
                title={b.event.title || 'New Event'}
                onClick={() => openEvent(b.event.id)}
              >
                {b.event.title || 'New Event'}
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}
