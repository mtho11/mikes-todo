import { Cloud, CloudAlert, CloudCheck } from 'lucide-react';
import { useState } from 'react';
import { exportBackup, parseBackup } from '../db/backup';
import {
  adoptFile, canAutoSave, readLinkedFile, resume, stopSaving, useCloud,
} from '../db/cloud';
import { todayStr } from '../domain/dates';
import { ask, closeDialog, navigate, openDialog, toast } from '../state/ui';
import { download } from './download';

const FILES = [{ description: 'mikes-todo data', accept: { 'application/json': ['.json'] } }];
const MANUAL_KEY = 'icloudCopyAt';

const when = (at: number) =>
  new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Run a file action, staying quiet if the user closes a file picker. */
async function attempt(action: () => Promise<unknown>) {
  try {
    await action();
  } catch (e) {
    if ((e as Error).name !== 'AbortError') toast({ title: 'iCloud saving failed', body: (e as Error).message });
  }
}

async function chooseNewFile() {
  const handle = await window.showSaveFilePicker({ id: 'mikes-todo', suggestedName: 'mikes-todo.json', types: FILES });
  const text = await (await handle.getFile()).text();
  if (text) {
    const ok = await ask(
      `Overwrite "${handle.name}"?`,
      'This file already has something in it. To bring its to-dos into the app instead, cancel and choose "Use an existing file".',
      'Overwrite',
    );
    if (!ok) return;
  }
  await adoptFile(handle, text);
}

/** Replace the app's data with a file's, after asking. */
async function restoreFrom(handle: FileSystemFileHandle, text: string) {
  const backup = parseBackup(text);
  const ok = await ask(
    'Replace all data?',
    `Everything here will be replaced by the ${backup.tasks.length} to-dos and ${backup.projects.length} projects in "${handle.name}".`,
    'Replace',
  );
  if (!ok) return;
  await adoptFile(handle, text, backup);
  closeDialog();
  navigate({ type: 'today' });
  toast({ title: 'Loaded from your file' });
}

async function useExistingFile() {
  const [handle] = await window.showOpenFilePicker({ id: 'mikes-todo', types: FILES });
  await restoreFrom(handle, await (await handle.getFile()).text());
}

async function loadChangedFile() {
  const file = await readLinkedFile();
  if (file) await restoreFrom(file.handle, file.text);
}

async function overwriteChangedFile() {
  const file = await readLinkedFile();
  if (!file) return;
  const ok = await ask(
    `Overwrite "${file.handle.name}"?`,
    'The changes made to the file outside this app will be lost.',
    'Overwrite',
  );
  if (ok) await adoptFile(file.handle, file.text);
}

export function ICloudSettings() {
  return (
    <>
      <h4>iCloud Drive</h4>
      {canAutoSave() ? <AutoSave /> : <ManualSave />}
    </>
  );
}

function AutoSave() {
  const { status, fileName, savedAt, error } = useCloud();

  if (status === 'off') {
    return (
      <>
        <p className="meta">
          Keep a copy of your to-dos in a file that is saved again after every change. Put the file in
          iCloud Drive and macOS uploads it. If the browser asks, choose to allow it on every visit.
        </p>
        <div className="backup">
          <button className="btn" onClick={() => attempt(chooseNewFile)}>Choose where to save…</button>
          <button className="btn" onClick={() => attempt(useExistingFile)}>Use an existing file…</button>
        </div>
      </>
    );
  }

  return (
    <>
      <p>
        {status === 'saved' && <>Saving to <b>{fileName}</b>.</>}
        {status === 'paused' && <>Saving to <b>{fileName}</b> is paused until you allow it again.</>}
        {status === 'changed' && <><b>{fileName}</b> was changed outside this app, so it has not been overwritten. Load it, or overwrite it with what is here.</>}
        {status === 'error' && <>Could not save to <b>{fileName}</b>. {error}</>}
      </p>
      {savedAt && <p className="meta">Last saved {when(savedAt)}.</p>}
      <div className="backup">
        {status === 'paused' && <button className="btn primary" onClick={() => attempt(resume)}>Resume saving</button>}
        {status === 'changed' && (
          <>
            <button className="btn primary" onClick={() => attempt(loadChangedFile)}>Load the file…</button>
            <button className="btn" onClick={() => attempt(overwriteChangedFile)}>Overwrite the file…</button>
          </>
        )}
        {status === 'error' && <button className="btn" onClick={() => attempt(chooseNewFile)}>Choose again…</button>}
        <button className="btn" onClick={() => attempt(stopSaving)}>Stop saving</button>
      </div>
    </>
  );
}

function ManualSave() {
  const [savedAt, setSavedAt] = useState(() => Number(localStorage.getItem(MANUAL_KEY)));

  async function saveCopy() {
    download(await exportBackup(), `mikes-todo-${todayStr()}.json`);
    localStorage.setItem(MANUAL_KEY, String(Date.now()));
    setSavedAt(Date.now());
  }

  return (
    <>
      <p className="meta">
        This browser cannot write to a file by itself (Chrome and Edge can). Save a copy and move it to
        iCloud Drive. In Safari you can set Settings → General → File download location to ask each time,
        then pick iCloud Drive.
      </p>
      <div className="backup">
        <button className="btn" onClick={() => attempt(saveCopy)}>Save a copy…</button>
        {savedAt > 0 && <span className="meta">Last copy {when(savedAt)}</span>}
      </div>
    </>
  );
}

/** A warning above the sidebar footer when the file is no longer being saved. */
export function CloudWarning() {
  const status = useCloud((s) => s.status);
  if (status === 'off' || status === 'saved') return null;
  return (
    <div className="cloud-warning" role="status">
      <CloudAlert size={15} />
      <span>
        {status === 'paused' ? 'iCloud saving paused' : status === 'changed' ? 'iCloud file changed' : 'iCloud saving failed'}
      </span>
      {status === 'paused'
        ? <button className="btn small" onClick={() => attempt(resume)}>Resume</button>
        : <button className="btn small" onClick={() => openDialog('settings')}>Review</button>}
    </div>
  );
}

/** A quiet sign in the sidebar footer that saving is on. */
export function CloudIndicator() {
  const status = useCloud((s) => s.status);
  const fileName = useCloud((s) => s.fileName);
  if (status === 'off') return null;
  const Icon = status === 'saved' ? CloudCheck : Cloud;
  const title = status === 'saved' ? `Saved to ${fileName}` : 'iCloud saving needs attention';
  return (
    <button className="icon-btn" title={title} aria-label={title} onClick={() => openDialog('settings')}>
      <Icon size={16} />
    </button>
  );
}
