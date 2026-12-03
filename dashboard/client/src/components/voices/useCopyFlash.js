// "Copied" feedback: copy(text, key) puts the text on the clipboard and `copied` holds the key for two seconds.
// The timer is cleared when the page closes, so nothing is set on an unmounted page.
import { useCallback, useEffect, useRef, useState } from 'react';

export default function useCopyFlash(ms = 2000) {
  const [copied, setCopied] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = useCallback((text, key = true) => {
    try { navigator.clipboard?.writeText(text)?.catch(() => {}); } catch { /* no clipboard here */ }
    setCopied(key);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), ms);
  }, [ms]);
  return [copied, copy];
}
