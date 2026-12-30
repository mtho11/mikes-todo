# mikes-todo

A personal to-do manager in the style of Things, built with React and TypeScript.
Everything is stored in your browser (IndexedDB). The app never sends your to-dos to a server.

**Use it online:** <https://mtho11.github.io/mikes-todo/>

Every push to `main` runs the tests and redeploys that site. It keeps its own data, separate from
a copy run on your computer; move to-dos between them with **Settings → Export backup** / **Import**.

## Share through iCloud Drive

Several browsers and Macs can share one list through a file in iCloud Drive. Open
**Settings → iCloud Drive**.

1. On the first one (Chrome or Edge), **Choose where to save** and pick a place in iCloud Drive.
2. On each of the others, **Use an existing file** and pick that file. What that browser had is
   replaced by the shared data, so export a backup first if you want to keep it.

From then on changes are merged both ways: the app saves after every change and looks for others'
every few seconds while it is open. If the browser asks, allow access on every visit; otherwise click
**Resume** in the sidebar after reopening the app.

- If the same item is changed in two places, the later change wins (the whole item, not field by field).
- Changes reach another Mac only as fast as iCloud Drive copies the file.
- **Safari** cannot keep a file up to date by itself. Use **Merge a file**, then **Save a copy** over
  the shared file.
- There is no iPhone or iPad layout.

## Run it on your computer

```bash
npm install
npm run build
npm run preview
```

Open <http://localhost:4273>. To give it its own window and Dock icon:

- **Chrome / Edge:** the install button at the right of the address bar.
- **Safari:** File → Add to Dock.

Once installed it works offline, even when the preview server is not running.
To update it after changing the code, run `npm run build && npm run preview` and reopen the app.

## Develop

`npm run dev` serves <http://localhost:5273>. It has **its own separate data**, so experiments
never touch your real list. `npm test` runs the tests.

## Good to know

- Your data belongs to one browser at one address. Another browser, profile or port starts empty
  unless you share through iCloud Drive.
  Use **Settings → Export backup** now and then; **Import** replaces everything with the file.
- Reminders appear only while the app is open. Missed ones show the next time you open it.
- A repeating to-do on a fixed schedule creates its next copy on that date. If several dates were
  missed you get one copy. Edits to the newest copy carry on to later ones.
- Deleting the open copy of an "after completion" to-do pauses the series until you restore it.
- Press <kbd>?</kbd> in the app for keyboard shortcuts. Browsers reserve ⌘N, ⌘T and ⌘W, so
  new to-do is <kbd>N</kbd> or <kbd>Space</kbd>.
- Notes are plain text. Press **Markdown** on a to-do, a project or in Quick Entry to format them
  (headings, lists, task lists, tables, links, code); click the formatted notes to edit.
- Attach images and documents to a to-do, a project or in Quick Entry with the paperclip, by
  dragging files onto it, or by pasting while typing in it. Images and PDFs can be viewed; other files are downloaded.
  Each file can be up to 10 MB. Backups and the iCloud file include them, so large attachments make
  that file big and it is rewritten after every change.
- A to-do can cover a range of days: tick **Date range** under the calendar in **When**, then pick the
  first and last day. It joins Today on the first day and stays there until you complete it. Dragging
  it to another day in Upcoming moves the whole range.
- A to-do can have a **Status**: In Progress, Priority or Done. Set it from the card, the toolbar or the
  right-click menu, and filter a list, project or area with the buttons above it. Done is the same as
  completing. A new to-do made while filtering takes that status.
- **Events** are dated notes, not to-dos: a title, a first and last day, notes and attachments. They are
  shown as bars on a month calendar and listed under Now, Upcoming and Past. Click a bar to open the
  event, or a day to add one. A timeline above the calendar
  shows what is happening now and starts in the next 90 days. Events do not appear in Today.
- Reorder checklist items with <kbd>⌥↑</kbd> / <kbd>⌥↓</kbd>, and headings with their arrow buttons.
- Not included: natural-language dates, a phone layout, calendar events, and a system-wide
  Quick Entry hotkey.
