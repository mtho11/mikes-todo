import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import type { ReactNode } from 'react';
import type { ID, Task } from '../db/schema';
import { useUI } from '../state/ui';
import { TaskCard } from './TaskCard';
import { TaskRow, type RowOptions } from './TaskRow';

export interface Section {
  id: string;
  tasks: Task[];
  /** Which order field dragging rearranges; leave out for fixed order. */
  order?: 'order' | 'todayOrder';
  /** Applied to to-dos dragged in from another section. */
  accept?: (ids: ID[]) => unknown;
}

export function TaskSection({ section, header, show = {}, extra }: {
  section: Section;
  header?: ReactNode;
  show?: RowOptions;
  extra?: ReactNode;
}) {
  const openId = useUI((s) => s.openId);
  const { setNodeRef, isOver } = useDroppable({ id: `section:${section.id}`, data: { type: 'section', section } });

  return (
    <section ref={setNodeRef} className={`section ${isOver ? 'over' : ''}`}>
      {header}
      <SortableContext items={section.tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        {section.tasks.map((t) =>
          t.id === openId
            ? <TaskCard key={t.id} id={t.id} />
            : <TaskRow key={t.id} task={t} section={section} show={show} />,
        )}
      </SortableContext>
      {extra}
    </section>
  );
}
