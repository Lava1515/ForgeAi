// useEventStream: the live event stream of the dashboard server (/api/events, with replay so a new tab catches up)
// turned into what the log drawer and the sidebar show.
//   const { logs, tasks, isRunning, clearLogs, applyActiveRuns } = useEventStream({ onRunEnd });
// - logs: the last 2000 log lines, newest last. clearLogs() empties them and tells other browser tabs (localStorage
//   `forgeai.logs.clearedAt`); events from before that moment are not shown again when the server replays them.
// - tasks: the run list of the drawer, newest first, at most 20.
// - isRunning: true while a run reports a stage other than completed or failed. It is NOT stored across reloads: the
//   next status poll and the replayed events say what is running.
// - applyActiveRuns(list): called with the status poll's `active_runs`: marks those runs running, or, with an empty list,
//   no run running and lingering "running" tasks completed.
// - onRunEnd(): called when a run completes or fails, so the caller can refresh the status.
import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from '../services/api.js';

const CLEARED_KEY = 'forgeai.logs.clearedAt';
const MAX_LOGS = 2000; // virtualize the list if rendering gets slow
const MAX_TASKS = 20;

const newId = (prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

function clearedAtMs() {
  try { return Number(localStorage.getItem(CLEARED_KEY) || 0); } catch { return 0; }
}

export default function useEventStream({ onRunEnd } = {}) {
  const [logs, setLogs] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [isRunning, setIsRunning] = useState(false);
  const onRunEndRef = useRef(onRunEnd);
  onRunEndRef.current = onRunEnd;

  // Add a task to the queue, or update it
  const upsertTask = useCallback((runId, patch) => {
    if (!runId) return;
    setTasks((prev) => {
      const idx = prev.findIndex((t) => t.run_id === runId);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], ...patch, updated_at: new Date().toISOString() };
        return next;
      }
      const newTask = {
        run_id: runId,
        title: patch.title || runId,
        status: patch.status || 'running',
        currentStage: patch.currentStage || 'started',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        ...patch,
      };
      return [newTask, ...prev.slice(0, MAX_TASKS - 1)];
    });
  }, []);

  const applyActiveRuns = useCallback((activeRuns) => {
    if (activeRuns.length > 0) {
      setIsRunning(true);
      for (const run of activeRuns) {
        upsertTask(run.run_id, {
          title: run.title || run.run_id,
          status: 'running',
          currentStage: run.stage || 'started',
          stageLabel: run.stageLabel || run.stage,
        });
      }
    } else {
      // The server reports no active runs: lingering running tasks are over
      setIsRunning(false);
      setTasks((prev) => (prev.some((t) => t.status === 'running')
        ? prev.map((t) => (t.status === 'running' ? { ...t, status: 'completed', currentStage: 'completed' } : t))
        : prev));
    }
  }, [upsertTask]);

  const clearLogs = useCallback(() => {
    setLogs([]);
    try { localStorage.setItem(CLEARED_KEY, Date.now().toString()); } catch { /* private window */ }
  }, []);

  // Another browser tab cleared the logs
  useEffect(() => {
    const onStorage = (e) => { if (e.key === CLEARED_KEY) setLogs([]); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    const appendLog = (entry) => setLogs((prev) => [...prev.slice(-(MAX_LOGS - 1)), entry]);

    const unsubscribe = api.subscribeEvents((event) => {
      const runId = event.run_id;
      const now = event.timestamp || new Date().toISOString();
      const cleared = clearedAtMs();
      // Ignore replayed logs from before the user cleared the logs
      const isReplayedOldLog = Boolean(cleared && event.timestamp && new Date(event.timestamp).getTime() <= cleared);

      if (event.type === 'stage_change') {
        if (event.stage === 'completed') {
          setIsRunning(false);
          upsertTask(runId, { status: 'completed', currentStage: 'completed', stageLabel: event.label || 'Complete' });
        } else if (event.stage === 'failed') {
          setIsRunning(false);
          upsertTask(runId, { status: 'failed', currentStage: 'failed', stageLabel: event.label || 'Failed', error: event.error });
        } else {
          setIsRunning(true);
          upsertTask(runId, { status: 'running', currentStage: event.stage, stageLabel: event.label });
        }
        if (!isReplayedOldLog) {
          appendLog({
            id: newId('stage'),
            run_id: runId,
            taskTitle: runId,
            source: 'STAGE',
            message: `${event.label || event.stage} (${event.status || 'active'})`,
            timestamp: now,
          });
        }
      } else if (event.type === 'log') {
        if (!isReplayedOldLog) {
          appendLog({
            id: newId('log'),
            run_id: runId,
            taskTitle: runId,
            source: event.source || 'SYSTEM',
            level: event.level || 'info',
            message: event.message || '',
            timestamp: now,
          });
        }
      } else if (event.type === 'complete') {
        setIsRunning(false);
        upsertTask(runId, {
          status: 'completed',
          currentStage: 'completed',
          draft_id: event.draft_id,
          title: event.title || runId,
          graphic_url: event.graphic_url,
          video_url: event.video_url,
          audio_url: event.audio_url,
          tags: event.tags,
        });
        if (!isReplayedOldLog) {
          appendLog({
            id: `comp-${Date.now()}`,
            run_id: runId,
            taskTitle: runId,
            source: 'COMPLETE',
            message: `Finished: ${event.title || event.draft_id || 'Packaged asset saved to Library.'}`,
            timestamp: now,
          });
        }
        onRunEndRef.current?.();
      } else if (event.type === 'error') {
        setIsRunning(false);
        upsertTask(runId, { status: 'failed', currentStage: 'failed', error: event.error });
        if (!isReplayedOldLog) {
          appendLog({
            id: `err-${Date.now()}`,
            run_id: runId,
            taskTitle: runId,
            source: 'ERROR',
            level: 'error',
            message: event.message || event.error || event.data?.message || 'Worker reported an execution failure.',
            timestamp: now,
          });
        }
        onRunEndRef.current?.();
      }
    }, undefined, { replay: true });

    return () => unsubscribe();
  }, [upsertTask]);

  return { logs, tasks, isRunning, clearLogs, applyActiveRuns };
}
