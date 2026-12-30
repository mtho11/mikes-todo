import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useDraft } from '../hooks/useDraft';

export function AutoTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [props.value]);
  return <textarea ref={ref} rows={1} {...props} />;
}

const onLink = (e: MouseEvent) => !!(e.target as HTMLElement).closest('a');

/** Notes as plain text, or as Markdown that is formatted whenever you are not typing in it. */
export function Notes({ value, markdown, onSave, label = 'Notes', className = '' }: {
  value: string;
  markdown: boolean;
  onSave: (notes: string) => void;
  label?: string;
  className?: string;
}) {
  const [draft, setDraft, flush] = useDraft(value, onSave);
  const [editing, setEditing] = useState(false);

  if (markdown && !editing && draft)
    return (
      <div
        className={`notes markdown ${className}`}
        tabIndex={0}
        // Following a link must not swap the formatted text for the editor.
        onFocus={(e) => e.target === e.currentTarget && setEditing(true)}
        onMouseDown={(e) => onLink(e) && e.preventDefault()}
        onClick={(e) => !onLink(e) && setEditing(true)}
      >
        <Markdown
          remarkPlugins={[remarkGfm]}
          disallowedElements={['img']}
          components={{ a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer" /> }}
        >
          {draft}
        </Markdown>
      </div>
    );

  return (
    <AutoTextarea
      className={`notes ${className}`}
      placeholder={markdown ? 'Notes (Markdown)' : 'Notes'}
      aria-label={label}
      autoFocus={editing}
      value={draft}
      onFocus={() => setEditing(true)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        flush();
        setEditing(false);
      }}
    />
  );
}

export function MarkdownToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      className="md-toggle"
      aria-pressed={on}
      title={on ? 'Show notes as plain text' : 'Format notes as Markdown'}
      // Keep focus where it is until the click lands, so nothing moves under the pointer.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        // Leaving the editor shows the result straight away.
        if (!on && document.activeElement instanceof HTMLTextAreaElement) document.activeElement.blur();
        onChange(!on);
      }}
    >
      Markdown
    </button>
  );
}
