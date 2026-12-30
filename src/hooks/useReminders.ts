import { useEffect, useRef } from 'react';
import { mutate } from '../db/history';
import { dueReminders, reminderKey } from '../domain/reminders';
import { useData } from '../state/data';
import { toast } from '../state/ui';

const LATE = 5 * 60_000;

export function useReminders() {
  const { tasks } = useData();
  const latest = useRef(tasks);
  latest.current = tasks;

  useEffect(() => {
    async function check() {
      const now = new Date();
      if (!dueReminders(latest.current, now).length) return;
      // Claim them in one transaction so two open windows don't both notify.
      const due = await mutate((tx) => {
        const claimed = dueReminders(tx.all('tasks'), now);
        for (const t of claimed) tx.patch('tasks', t.id, { remindedAt: reminderKey(t) });
        return claimed;
      }, { record: false });

      for (const t of due) {
        const title = t.title || 'New To-Do';
        const late = now.getTime() - new Date(`${t.startDate}T${t.reminder}`).getTime() > LATE;
        toast({ title, body: late ? `Missed reminder, ${t.startDate} ${t.reminder}` : `Reminder, ${t.reminder}`, taskId: t.id });
        if (!late && 'Notification' in window && Notification.permission === 'granted')
          new Notification(title, { body: 'mikes-todo reminder', icon: `${import.meta.env.BASE_URL}icon-192.png`, tag: t.id });
      }
    }
    void check();
    const timer = setInterval(check, 10_000);
    return () => clearInterval(timer);
  }, []);
}

export function askForNotifications() {
  if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
}
