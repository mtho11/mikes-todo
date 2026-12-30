import { useCallback, useEffect, useRef, useState } from 'react';

/** Local editing state that saves shortly after you stop typing. */
export function useDraft<T>(value: T, save: (v: T) => void) {
  const [draft, setDraft] = useState(value);
  const ref = useRef({ draft: value, dirty: false, timer: 0, save });
  ref.current.save = save;

  useEffect(() => {
    if (ref.current.dirty) return;
    ref.current.draft = value;
    setDraft(value);
  }, [value]);

  const flush = useCallback(() => {
    const s = ref.current;
    clearTimeout(s.timer);
    if (!s.dirty) return;
    s.dirty = false;
    s.save(s.draft);
  }, []);

  const change = useCallback((next: T) => {
    const s = ref.current;
    s.draft = next;
    s.dirty = true;
    setDraft(next);
    clearTimeout(s.timer);
    s.timer = window.setTimeout(flush, 400);
  }, [flush]);

  useEffect(() => flush, [flush]);
  return [draft, change, flush] as const;
}
