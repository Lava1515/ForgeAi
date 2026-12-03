// usePolling: call `fn` every `ms` milliseconds while the component is mounted. One place for the hand-written
// setInterval loops on the pages, and it behaves like them:
//   - `fn` may be async; the latest `fn` is always the one called (no stale closure), so it need not be memoized;
//   - `immediate` (default true): `fn` is also called once when polling starts, that is on mount and each time `enabled`
//     turns on. This first call is NOT skipped while the browser tab is hidden (the old loops loaded once on mount too).
//     Give `immediate: false` when the page already loads the data itself and only wants the repeats
//     (for example a poll that is enabled by the result of that load);
//   - `ms` may change (for example faster while a job runs): the timer restarts, without an extra immediate call;
//   - `enabled: false` stops it;
//   - `whenVisible: true` skips a repeat while the browser tab is hidden (what the status and account polls do today);
//   - everything is cleared on unmount.
//   usePolling(refresh, anyActive ? 3000 : 15000);
//   usePolling(fetchStatus, 4000, { whenVisible: true });
//   usePolling(load, 2500, { enabled: Boolean(data?.working), immediate: false });
import { useEffect, useRef } from 'react';

export default function usePolling(fn, ms, { enabled = true, immediate = true, whenVisible = false } = {}) {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const call = () => { try { Promise.resolve(fnRef.current?.()).catch(() => {}); } catch { /* the caller reports its own errors */ } };

  // The first call: on mount and whenever polling is switched on. Not tied to `ms`, so a new interval does not repeat it.
  useEffect(() => {
    if (enabled && immediate) call();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, immediate]);

  // The repeats.
  useEffect(() => {
    if (!enabled || !(ms > 0)) return undefined;
    const id = setInterval(() => {
      if (whenVisible && typeof document !== 'undefined' && document.hidden) return;
      call();
    }, ms);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms, enabled, whenVisible]);
}
