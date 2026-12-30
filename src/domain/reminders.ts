import type { Task } from '../db/schema';

export const reminderKey = (t: Task) => `${t.startDate} ${t.reminder}`;

/** Open to-dos whose reminder time has passed and has not been shown yet. */
export function dueReminders(tasks: Task[], now: Date): Task[] {
  return tasks.filter((t) => {
    if (t.status !== 'open' || t.trashedAt != null || !t.startDate || !t.reminder) return false;
    return t.remindedAt !== reminderKey(t) && new Date(`${t.startDate}T${t.reminder}`) <= now;
  });
}
