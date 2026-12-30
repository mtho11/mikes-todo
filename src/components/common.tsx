import { Check, X } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Project, Status } from '../db/schema';
import { useData } from '../state/data';

export function Checkbox({ status, onClick }: { status: Status; onClick: (alt: boolean) => void }) {
  return (
    <button
      className={`check ${status}`}
      aria-label={status === 'open' ? 'Complete' : 'Reopen'}
      title={status === 'open' ? 'Complete (Option-click to cancel)' : 'Reopen'}
      onClick={(e) => {
        e.stopPropagation();
        onClick(e.altKey);
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {status === 'completed' && <Check size={12} strokeWidth={3.5} />}
      {status === 'canceled' && <X size={12} strokeWidth={3.5} />}
    </button>
  );
}

/** The pie that fills as a project's to-dos are finished. */
export function ProgressCircle({ project, size = 16 }: { project: Project; size?: number }) {
  const { tasks } = useData();
  const mine = tasks.filter((t) => t.projectId === project.id && t.trashedAt == null);
  const done = mine.filter((t) => t.status !== 'open').length;
  const part = project.status !== 'open' ? 1 : mine.length ? done / mine.length : 0;
  return (
    <span
      className="progress"
      style={{ width: size, height: size, ['--part' as string]: `${part * 360}deg` }}
      title={`${done} of ${mine.length} done`}
    />
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}
