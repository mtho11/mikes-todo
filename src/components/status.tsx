import { ChevronsUp, CircleCheck, CirclePlay } from 'lucide-react';
import type { TaskStatus } from '../domain/status';

export const STATUS_META: Record<TaskStatus, { label: string; icon: typeof CircleCheck }> = {
  'in-progress': { label: 'In Progress', icon: CirclePlay },
  priority: { label: 'Priority', icon: ChevronsUp },
  done: { label: 'Done', icon: CircleCheck },
};

export function StatusIcon({ status, size = 13 }: { status: TaskStatus; size?: number }) {
  const { icon: Icon, label } = STATUS_META[status];
  return <Icon size={size} className={`status-icon ${status}`} role="img" aria-label={label} />;
}
