import { useLiveQuery } from 'dexie-react-hooks';
import { Download, File as FileIcon, FileText, Paperclip, X } from 'lucide-react';
import { useEffect, useState, type ClipboardEvent, type DragEvent, type ReactNode } from 'react';
import { addAttachments, MAX_FILE_MB, removeAttachment } from '../db/attachments';
import { db } from '../db/db';
import type { Attachment, ID } from '../db/schema';
import { useData } from '../state/data';
import { toast } from '../state/ui';

/**
 * Types the browser may display. Anything else is only ever downloaded: an attached web page or
 * SVG opened from the app's own address could read and change all of its data.
 */
const IMAGES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/bmp'];
const PDF = 'application/pdf';

export async function attach(ownerId: ID, files: File[]) {
  try {
    const tooBig = await addAttachments(ownerId, files);
    if (tooBig.length) toast({ title: `Files must be ${MAX_FILE_MB} MB or smaller`, body: tooBig.join(', ') });
  } catch (e) {
    toast({ title: 'Could not attach the file', body: (e as Error).message });
  }
}

export const formatSize = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** Drop files on, or paste them into, whatever this wraps. */
export function DropZone({ ownerId, className = '', children }: { ownerId: ID; className?: string; children: ReactNode }) {
  const [over, setOver] = useState(false);
  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files');

  return (
    <div
      className={`${className} ${over ? 'file-over' : ''}`}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setOver(false);
        void attach(ownerId, [...e.dataTransfer.files]);
      }}
      onPaste={(e: ClipboardEvent) => {
        // Spreadsheets and the like copy a picture along with the text; the text is what was meant.
        if (!e.clipboardData.files.length || e.clipboardData.types.includes('text/plain')) return;
        e.preventDefault();
        void attach(ownerId, [...e.clipboardData.files]);
      }}
    >
      {children}
    </div>
  );
}

export function AttachButton({ onFiles, size = 16 }: { onFiles: (files: File[]) => void; size?: number }) {
  return (
    <label className="icon-btn attach-btn" title="Attach images or documents" tabIndex={0}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.querySelector('input')!.click();
      }}
    >
      <Paperclip size={size} />
      <input
        type="file" multiple hidden aria-label="Attach files"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </label>
  );
}

/** An address for the file's contents, for as long as the component is shown. */
function useFileUrl(fileId: ID, type: string) {
  const bytes = useLiveQuery(async () => (await db.files.get(fileId))?.bytes, [fileId]);
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!bytes) return;
    const next = URL.createObjectURL(new Blob([bytes], { type }));
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [bytes, type]);
  return url;
}

function Item({ file }: { file: Attachment }) {
  const image = IMAGES.includes(file.type);
  const pdf = file.type === PDF;
  const url = useFileUrl(file.fileId, image || pdf ? file.type : 'application/octet-stream');
  const [large, setLarge] = useState(false);
  const Icon = pdf || file.type.startsWith('text/') ? FileText : FileIcon;
  const label = <><span className="file-name">{file.name}</span><span className="meta">{formatSize(file.size)}</span></>;

  return (
    <li className={`attachment ${image ? 'image' : ''}`}>
      {image ? (
        <button className="thumb" title={`View ${file.name}`} onClick={() => setLarge(true)}>
          {url && <img src={url} alt={file.name} />}
        </button>
      ) : (
        <a className="file" href={url} title={pdf ? `Open ${file.name}` : `Download ${file.name}`}
          {...(pdf ? { target: '_blank', rel: 'noreferrer' } : { download: file.name })}
        >
          <Icon size={16} />
          {label}
        </a>
      )}
      <span className="attachment-tools">
        {(image || pdf) && (
          <a className="icon-btn" href={url} download={file.name} title={`Download ${file.name}`}><Download size={13} /></a>
        )}
        <button className="icon-btn" title={`Remove ${file.name}`} onClick={() => void removeAttachment(file.id)}><X size={13} /></button>
      </span>
      {large && url && (
        <dialog
          className="lightbox" aria-label={file.name}
          ref={(el) => { if (el && !el.open) el.showModal(); }}
          onClose={() => setLarge(false)}
          onClick={() => setLarge(false)}
          // Keys belong to the dialog, not to the to-do behind it.
          onKeyDown={(e) => e.stopPropagation()}
        >
          <img src={url} alt={file.name} />
        </dialog>
      )}
    </li>
  );
}

export function Attachments({ ownerId }: { ownerId: ID }) {
  const files = useData().attachments.get(ownerId);
  if (!files) return null;
  return <ul className="attachments">{files.map((f) => <Item key={f.id} file={f} />)}</ul>;
}
