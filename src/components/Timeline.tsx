import type { CalendarEvent, DateStr } from '../db/schema';
import { daysBetween, endOf, fromStr, plusDays, spanLabel } from '../domain/dates';
import { timeline } from '../domain/timeline';
import { openEvent, useUI } from '../state/ui';
import { format } from 'date-fns';

function countdown(e: CalendarEvent, today: DateStr): string {
  const until = daysBetween(today, e.startDate);
  if (until > 1) return `in ${until} days`;
  if (until === 1) return 'tomorrow';
  if (until === 0) return 'starts today';
  const left = daysBetween(today, endOf(e) ?? e.startDate);
  return left === 0 ? 'ends today' : `${left} day${left === 1 ? '' : 's'} left`;
}

export function Timeline({ events, today }: { events: CalendarEvent[]; today: DateStr }) {
  const openId = useUI((s) => s.openEventId);
  const { days, spans, more } = timeline(events, today);
  if (!spans.length) return null;
  const at = (day: number) => `${(day / days) * 100}%`;
  // Weekly marks on a short scale, the first of each month on a long one.
  const ticks = Array.from({ length: days }, (_, i) => ({ day: i, date: plusDays(today, i) }))
    .filter(({ day, date }) => (days <= 35 ? day % 7 === 0 : day === 0 || date.endsWith('-01')))
    // A month starting just after today would print over today's label.
    .filter(({ day }) => day === 0 || day / days > 0.12);

  return (
    <section className="timeline" aria-label="Coming events">
      <h2>Coming up</h2>
      <div className="timeline-row timeline-scale" aria-hidden="true">
        <span />
        <span className="timeline-track">
          {ticks.map(({ day, date }) => (
            <span key={date} style={{ left: at(day) }}>{day === 0 ? 'Today' : format(fromStr(date), 'MMM d')}</span>
          ))}
        </span>
      </div>
      {spans.map(({ event, start, end, goesOn }) => {
        const last = endOf(event);
        const dates = last ? spanLabel(event.startDate, last, today) : format(fromStr(event.startDate), 'MMM d');
        return (
          <button
            key={event.id}
            className={`timeline-row ${event.id === openId ? 'current' : ''}`}
            data-event-id={event.id}
            title={`${event.title || 'New Event'}, ${dates}`}
            onClick={() => openEvent(event.id)}
          >
            <span className="timeline-label">
              <span className="timeline-title">{event.title || 'New Event'}</span>
              <span className="meta">{countdown(event, today)}</span>
            </span>
            <span className="timeline-track">
              <span className={`timeline-bar ${goesOn ? 'goes-on' : ''}`} style={{ left: at(start), width: at(end - start) }} />
            </span>
          </button>
        );
      })}
      {more > 0 && <p className="meta">and {more} more in the next 90 days</p>}
    </section>
  );
}
