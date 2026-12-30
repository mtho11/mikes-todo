import { Cloud, CloudAlert, CloudCheck } from 'lucide-react';
import { useState } from 'react';
import { parseBackup } from '../db/backup';
import {
  adoptFile, canAutoSave, mergeText, resume, sharedText, stopSaving, useCloud,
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
          Share your to-dos between browsers and Macs through one file in iCloud Drive. Choose where to
          save it on the first one, then "Use an existing file" on the others. If the browser asks,
          choose to allow it on every visit.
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
        {status === 'saved' && <>Sharing through <b>{fileName}</b>. Changes are merged in both directions.</>}
        {status === 'paused' && <>Sharing through <b>{fileName}</b> is paused until you allow it again.</>}
        {status === 'error' && <>Could not save to <b>{fileName}</b>. {error}</>}
      </p>
      {savedAt && <p className="meta">Last saved {when(savedAt)}.</p>}
      <div className="backup">
        {status === 'paused' && <button className="btn primary" onClick={() => attempt(resume)}>Resume saving</button>}
        {status === 'error' && <button className="btn" onClick={() => attempt(chooseNewFile)}>Choose again…</button>}
        <button className="btn" onClick={() => attempt(stopSaving)}>Stop sharing</button>
      </div>
    </>
  );
}

function ManualSave() {
  const [savedAt, setSavedAt] = useState(() => Number(localStorage.getItem(MANUAL_KEY)));

  async function saveCopy() {
    download(await sharedText(), `mikes-todo-${todayStr()}.json`);
    localStorage.setItem(MANUAL_KEY, String(Date.now()));
    setSavedAt(Date.now());
  }

  async function mergeFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      await mergeText(await file.text());
      toast({ title: 'Merged', body: 'Save a copy over the shared file to send your changes back.' });
    } catch (e) {
      toast({ title: 'Merge failed', body: (e as Error).message });
    }
  }

  return (
    <>
      <p className="meta">
        This browser cannot keep a file up to date by itself (Chrome and Edge can). To share by hand,
        merge the file from iCloud Drive, then save a copy over it. In Safari, set Settings → General →
        File download location to ask each time, so you can pick iCloud Drive.
      </p>
      <div className="backup">
        <label className="btn">
          Merge a file…
          <input type="file" accept=".json,application/json" hidden onChange={(e) => void mergeFile(e.target)} />
        </label>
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
        {status === 'paused' ? 'iCloud sharing paused' : 'iCloud sharing failed'}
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
  const title = status === 'saved' ? `Sharing through ${fileName}` : 'iCloud saving needs attention';
  return (
    <button className="icon-btn" title={title} aria-label={title} onClick={() => openDialog('settings')}>
      <Icon size={16} />
    </button>
  );
}
