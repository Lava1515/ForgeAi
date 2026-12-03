// useStatus: the dashboard's status (GET /api/status), refreshed every 4 s while the browser tab is visible, plus the
// Pause / Start / Stop action (POST /api/control).
//   const { status, error, actionError, fetchStatus, sendControlAction, dismissError, reportError } = useStatus({ onActiveRuns });
// `onActiveRuns(list)` is called with `status.active_runs` each time a status arrives that has that list
// (useEventStream.applyActiveRuns reconciles the running tasks with it).
// `error` is the last poll failure and clears on the next good poll; `actionError` is a failed action and stays until dismissed.
import { useCallback, useRef, useState } from 'react';
import * as api from '../services/api.js';
import usePolling from './usePolling.js';

const POLL_MS = 4000;

export default function useStatus({ onActiveRuns } = {}) {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null); // status polling clears `error`, so a failed action keeps its own
  const onRunsRef = useRef(onActiveRuns);
  onRunsRef.current = onActiveRuns;

  const fetchStatus = useCallback(async () => {
    try {
      const data = await api.getStatus();
      setStatus(data);
      setError(null);
      if (Array.isArray(data?.active_runs)) onRunsRef.current?.(data.active_runs);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  usePolling(fetchStatus, POLL_MS, { whenVisible: true });

  const sendControlAction = useCallback(async (action, payload = {}) => {
    try {
      setActionError(null);
      const updated = await api.sendControl(action, payload);
      if (updated && typeof updated === 'object') setStatus(updated);
      await fetchStatus();
    } catch (err) {
      setActionError(err.message);
    }
  }, [fetchStatus]);

  const dismissError = useCallback(() => {
    setError(null);
    setActionError(null);
  }, []);

  return { status, error, actionError, fetchStatus, sendControlAction, dismissError, reportError: setActionError };
}
