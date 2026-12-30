import type { Progress, Task } from '../db/schema';

/** What the Status field shows. */
export type TaskStatus = Progress | 'done';

export const STATUSES: TaskStatus[] = ['in-progress', 'priority', 'done'];

export function statusOf(t: Pick<Task, 'status' | 'progress'>): TaskStatus | null {
  if (t.status === 'completed') return 'done';
  return t.status === 'open' ? t.progress ?? null : null;
}
