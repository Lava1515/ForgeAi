// usePolling: call `fn` now and then every `ms` milliseconds while the component is mounted.
// One place for the hand-written setInterval loops on the pages. It behaves like them:
//   - `fn` may be async; the latest `fn` is always the one called (no stale closure), so it need not be memoized;
//   - `ms` may change (for example faster while a job runs); the timer restarts with the new value;
//   - `enabled: false` stops it; `immediate: false` skips the call on mount;
//   - `whenVisible: true` skips a tick while the browser tab is hidden (what the status and account polls do today);
//   - everything is cleared on unmount.
//   usePolling(load, anyActive ? 3000 : 15000);
//   usePolling(fetchStatus, 4000, { whenVisible: true });
import { useEffect, useRef } from 'react';

export default function usePolling(fn, ms, { enabled = true, immediate = true, whenVisible = false } = {}) {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const firstRun = useRef(true);
  useEffect(() => {
    if (!enabled || !(ms > 0)) return undefined;
    const tick = () => {
      if (whenVisible && typeof document !== 'undefined' && document.hidden) return;
      try { Promise.resolve(fnRef.current?.()).catch(() => {}); } catch { /* the caller reports its own errors */ }
    };
    if (immediate && firstRun.current) tick();
    firstRun.current = false;
    const id = setInterval(tick, ms);
    return () => clearInterval(id);
  }, [ms, enabled, whenVisible, immediate]);
}
