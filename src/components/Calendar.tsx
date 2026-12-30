import { addDays, addMonths, endOfMonth, endOfWeek, format, startOfMonth, startOfWeek } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import type { DateStr } from '../db/schema';
import { fromStr, toStr } from '../domain/dates';

export function Calendar({ value, end = null, today, min, onPick }: {
  /** With `end`, the days from `value` to `end` are highlighted. */
  end?: DateStr | null;
  value: DateStr | null; today: DateStr; min?: DateStr; onPick: (d: DateStr) => void;
}) {
  const [month, setMonth] = useState(() => startOfMonth(fromStr(value ?? today)));
  const days: Date[] = [];
  for (let d = startOfWeek(month); d <= endOfWeek(endOfMonth(month)); d = addDays(d, 1)) days.push(d);

  return (
    <div className="calendar">
      <div className="cal-head">
        <button className="icon-btn" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={15} /></button>
        <span>{format(month, 'MMMM yyyy')}</span>
        <button className="icon-btn" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={15} /></button>
      </div>
      <div className="cal-grid">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i} className="cal-dow">{d}</span>)}
        {days.map((d) => {
          const s = toStr(d);
          return (
            <button
              key={s}
              aria-label={format(d, 'MMMM d, yyyy')}
              disabled={!!min && s < min}
              className={`cal-day ${d.getMonth() !== month.getMonth() ? 'other' : ''} ${s === today ? 'today' : ''} ${s === value || s === end ? 'picked' : ''} ${value && end && s > value && s < end ? 'between' : ''}`}
              onClick={() => onPick(s)}
            >
              {d.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
