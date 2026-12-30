import { useEffect, useState } from 'react';
import { runRepeats } from '../db/actions';
import { todayStr } from '../domain/dates';

/** Today's date, updated at midnight and when the window wakes up. */
export function useToday() {
  const [today, setToday] = useState(todayStr);
  useEffect(() => {
    const check = () => setToday(todayStr());
    const timer = setInterval(check, 20_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  useEffect(() => void runRepeats(today), [today]);
  return today;
}
