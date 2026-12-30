import Dexie, { type EntityTable } from 'dexie';
import type { Area, Attachment, Heading, Project, RepeatRule, StoredFile, Tag, Task } from './schema';

export const db = new Dexie('mikes-todo') as Dexie & {
  tasks: EntityTable<Task, 'id'>;
  projects: EntityTable<Project, 'id'>;
  areas: EntityTable<Area, 'id'>;
  headings: EntityTable<Heading, 'id'>;
  tags: EntityTable<Tag, 'id'>;
  rules: EntityTable<RepeatRule, 'id'>;
  attachments: EntityTable<Attachment, 'id'>;
  files: EntityTable<StoredFile, 'id'>;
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
db.version(2).stores({
  attachments: 'id',
  files: 'id',
});
