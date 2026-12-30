import { todayStr, plusDays } from '../domain/dates';
import { blankTask, newId, nextOrder } from './actions';
import { db } from './db';

/** A small sample project the first time the app runs. */
export async function seed() {
  await db.transaction('rw', [db.settings, db.areas, db.projects, db.headings, db.tags, db.tasks], async () => {
    if (await db.settings.get('seeded')) return;
    const area = { id: newId(), title: 'Personal', order: nextOrder() };
    const project = {
      id: newId(), title: 'Welcome to mikes-todo', notes: 'A quick tour. Delete this project whenever you like.',
      areaId: null, status: 'open' as const, completedAt: null, trashedAt: null, bucket: 'anytime' as const,
      startDate: null, deadline: null, tagIds: [], order: nextOrder(), createdAt: Date.now(),
    };
    const heading = { id: newId(), projectId: project.id, title: 'Going further', order: nextOrder() };
    const tag = { id: newId(), title: 'Errand', order: nextOrder() };
    const today = todayStr();
    const task = (title: string, extra = {}) => blankTask({ title, projectId: project.id, ...extra });

    await db.areas.add(area);
    await db.projects.add(project);
    await db.headings.add(heading);
    await db.tags.add(tag);
    await db.tasks.bulkAdd([
      task('Press N to add a new to-do', { startDate: today }),
      task('Double-click me to see notes and checklists', {
        startDate: today,
        notes: 'Notes can use **Markdown**. Switch it on or off with the Markdown button.',
        markdown: true,
        checklist: [
          { id: newId(), title: 'Check this off', done: false },
          { id: newId(), title: 'Press Return for another item', done: false },
        ],
      }),
      task('Drag me onto Someday in the sidebar'),
      task('Press Q for Quick Entry, or ⌘F to find anything', { headingId: heading.id }),
      task('Press ? to see every shortcut', { headingId: heading.id, deadline: plusDays(today, 5), tagIds: [tag.id] }),
    ]);
    await db.settings.put({ key: 'seeded', value: true });
  });
}
