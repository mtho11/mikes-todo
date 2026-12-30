import Dexie, { type EntityTable } from 'dexie';
import type { Area, Heading, Project, RepeatRule, Tag, Task } from './schema';

export const db = new Dexie('mikes-todo') as Dexie & {
  tasks: EntityTable<Task, 'id'>;
  projects: EntityTable<Project, 'id'>;
  areas: EntityTable<Area, 'id'>;
  headings: EntityTable<Heading, 'id'>;
  tags: EntityTable<Tag, 'id'>;
  rules: EntityTable<RepeatRule, 'id'>;
  settings: EntityTable<{ key: string; value: unknown }, 'key'>;
};

db.version(1).stores({
  tasks: 'id',
  projects: 'id',
  areas: 'id',
  headings: 'id',
  tags: 'id',
  rules: 'id',
  settings: 'key',
});
