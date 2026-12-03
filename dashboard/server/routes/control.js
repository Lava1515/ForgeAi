import { getActiveRuns, getRecentTasks } from './runs.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = process.env.FORGEAI_ROOT || path.resolve(__dirname, '../../../');
const STATE_FILE = process.env.FORGEAI_STATE_FILE || path.join(REPO_ROOT, 'data/pipeline_state.json');

const killHooks = new Set();

/**
 * Why no new video may start now, or null. Pause: 'pipeline_paused'. Kill Switch or stop: 'pipeline_halted'.
 * Start in the sidebar clears both. A state that cannot be read never blocks.
 */
export function pipelineHalt(state) {
  let s = state;
  if (s === undefined) { try { s = readLocalState(); } catch { return null; } }
  if (!s || typeof s !== 'object') return null;
  if (s.kill_switch_active === true || s.status === 'stopped') return 'pipeline_halted';
  if (s.status === 'paused') return 'pipeline_paused';
  return null;
}

/**
 * Register a callback to execute immediately when the kill switch is triggered.
 * Returns an unregister function.
 */
export function onKillSwitch(hook) {
  killHooks.add(hook);
  return () => killHooks.delete(hook);
}

export function readLocalState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const content = fs.readFileSync(STATE_FILE, 'utf8');
      return JSON.parse(content);
    }
  } catch (err) {
    console.error('Error reading pipeline state:', err);
  }
  return {
    status: 'running',
    kill_switch_active: false,
    mode: 'autonomous',
    circuit_breaker: { tripped: false, consecutive_failures: 0, failure_threshold: 3 },
    emergency_stop_reason: null,
    last_state_change: new Date().toISOString(),
    updated_by: 'fallback'
  };
}

function writeLocalState(state) {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('Error writing pipeline state:', err);
  }
}

export async function getStatusHandler(req, res) {
  try {
    const state = readLocalState();

    // Ensure normalized properties for client convenience
    const normalized = {
      ...(typeof state === 'object' && state !== null ? state : {}),
      kill_switch_engaged: state?.kill_switch_active ?? false,
      reason: state?.emergency_stop_reason ?? '',
      active_runs: getActiveRuns(),
      recent_tasks: getRecentTasks()
    };

    return res.json(normalized);
  } catch (err) {
    console.error('Error handling getStatus:', err);
    return res.json({
      status: 'running',
      kill_switch_active: false,
      kill_switch_engaged: false,
      reason: `Fallback state (Error: ${err.message})`,
      active_runs: getActiveRuns(),
      recent_tasks: getRecentTasks()
    });
  }
}

export async function postControlHandler(req, res) {
  const { action, reason = '' } = req.body || {};

  const state = readLocalState();
  const now = new Date().toISOString();

  switch (action) {
    case 'start':
    case 'resume':
      state.status = 'running';
      state.kill_switch_active = false;
      state.emergency_stop_reason = null;
      if (state.circuit_breaker) state.circuit_breaker.tripped = false;
      break;

    case 'pause':
      state.status = 'paused';
      state.emergency_stop_reason = reason || 'Paused via Dashboard';
      break;

    case 'stop':
    case 'kill':
      state.status = 'stopped';
      state.kill_switch_active = true;
      state.emergency_stop_reason = reason || 'Emergency stop via Dashboard';
      if (state.circuit_breaker) state.circuit_breaker.tripped = true;

      // Fire registered kill switch hooks (they stop the running "Make a short" job and the voice lab)
      for (const hook of killHooks) {
        try {
          hook(reason);
        } catch (err) {
          console.error('Error executing kill switch hook:', err);
        }
      }
      break;

    default:
      return res.status(400).json({ error: `Unknown action: ${action}` });
  }

  state.last_state_change = now;
  state.updated_by = 'dashboard-bridge';
  writeLocalState(state);

  return res.json({
    ...state,
    kill_switch_engaged: state.kill_switch_active
  });
}
