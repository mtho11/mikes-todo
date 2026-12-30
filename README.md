# mikes-todo

A personal to-do manager in the style of Things, built with React and TypeScript.
Everything is stored in your browser (IndexedDB). Your to-dos are never uploaded.

**Use it online:** <https://mtho11.github.io/mikes-todo/>

Every push to `main` runs the tests and redeploys that site. It keeps its own data, separate from
a copy run on your computer; move to-dos between them with **Settings → Export backup** / **Import**.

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

- Your data belongs to one browser at one address. Another browser, profile or port starts empty.
  Use **Settings → Export backup** now and then; **Import** replaces everything with the file.
- Reminders appear only while the app is open. Missed ones show the next time you open it.
- A repeating to-do on a fixed schedule creates its next copy on that date. If several dates were
  missed you get one copy. Edits to the newest copy carry on to later ones.
- Deleting the open copy of an "after completion" to-do pauses the series until you restore it.
- Press <kbd>?</kbd> in the app for keyboard shortcuts. Browsers reserve ⌘N, ⌘T and ⌘W, so
  new to-do is <kbd>N</kbd> or <kbd>Space</kbd>.
- Reorder checklist items with <kbd>⌥↑</kbd> / <kbd>⌥↓</kbd>, and headings with their arrow buttons.
- Not included: natural-language dates, sync, a phone layout, calendar events, and a system-wide
  Quick Entry hotkey.
