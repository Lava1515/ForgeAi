import { broadcastEvent } from './runs.js';
import { getAgyEmail, askAgy, getAgyStatus } from './antigravityCli.js';
import { askAgyVision, agyVisionEnabled } from './agyVision.js';
import { askClaude, claudeEnabled, claudeBlocked } from './claudeCli.js';
import { callRecorder } from '../perf/stageTimings.js';

// AI calls go through the two command-line tools, never through a paid API key (project rule 4): the Claude CLI first
// when the Claude panel switched it on, then the Antigravity CLI (agy). The function names keep "Gemini" for the callers.
const log = (level, message) => broadcastEvent('log', { level, source: 'GEMINI', message });

// Prompts hold the whole creative brief (topic, script, channel rules): the debug line carries the length and the
// opening only, because every log line also reaches the log drawer.
export function maskPrompt(text, max = 80) {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}... [${flat.length - max} more chars not logged]` : flat;
}

export function isQuotaExceeded(err) {
  if (!err) return false;
  if (err.status === 429) return true;
  const msg = String(err.message || '');
  return /429|quota|rate limit|resource has been exhausted/i.test(msg);
}

// Returns the first complete {...} object in the text, ignoring anything after it.
// Handles prose around grounded answers and the runaway case where a valid object is followed by endless "}\n".
export function extractJson(text = '') {
  let start = -1;
  let depth = 0;
  let inStr = false;
  let escape = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (c === '\\') {
      if (inStr) escape = true;
      continue;
    }
    if (c === '"') {
      inStr = !inStr;
      continue;
    }
    if (inStr) continue;

    if (c === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (c === '}') {
      depth--;
      if (depth === 0 && start !== -1) {
        return JSON.parse(text.slice(start, i + 1));
      }
    }
  }
  throw new Error('Gemini returned an incomplete JSON object');
}

// Antigravity CLI quota used up or refused -> when to try it again. ponytail: flat 30 min, agy's errors have no reset time we parse.
let agyBlockedUntil = 0;
export const resetAgyBlock = () => { agyBlockedUntil = 0; };
// KAN-539: PLANNER_DEADLINE_MS unset/invalid = no deadline (today's behaviour). Set = bounds one askGemini call end to end.
const envMs = (name) => { const n = Number(process.env[name]); return process.env[name] !== undefined && process.env[name] !== '' && Number.isFinite(n) && n > 0 ? n : undefined; };
export const DEFAULT_PLANNER_AGY_CAP_MS = 120000;

export const isAgyBlocked = () => Date.now() <= agyBlockedUntil;

// search: true lets agy use its search_web tool.
// Resolves with the parsed JSON object. When neither CLI can answer it throws an error with unavailable: true; any other
// failure (timeout, quota, malformed JSON, an empty answer) is thrown as agy or Claude reported it.
async function askGeminiCore(instruction, {
  search = false,
  images = [],
  askAgyFn = askAgy,
  askAgyVisionFn = askAgyVision,
  askClaudeFn = askClaude,
  claudeOn = claudeEnabled,
  agyVision = agyVisionEnabled(),
  deadlineMs = envMs('PLANNER_DEADLINE_MS'),
  agyCapMs = envMs('PLANNER_AGY_CAP_MS') ?? DEFAULT_PLANNER_AGY_CAP_MS,
} = {}, rec = null) {
  const t0 = Date.now();
  const remaining = () => deadlineMs - (Date.now() - t0);
  const deadlineError = () => {
    if (rec) rec.fallback_reason = 'deadline';
    log('warn', `Planner deadline of ${Math.round(deadlineMs / 1000)}s reached; giving up.`);
    return Object.assign(new Error(`Gemini planner deadline of ${Math.round(deadlineMs / 1000)}s reached`), { deadline: true, deadlineMs });
  };
  // Claude CLI first when the Claude panel switched it on: plain prompt-to-JSON calls only (plans, corrections, model code).
  // Search needs agy's search_web and images need agy vision, so those skip this. Any Claude failure falls through to agy.
  if (!search && !images.length && claudeOn() && !claudeBlocked()) {
    try {
      if (rec) { rec.provider = 'claude'; rec.attempts++; }
      log('debug', `Calling Claude CLI (${instruction.length} chars): ${maskPrompt(instruction)}`);
      const started = Date.now();
      const response = extractJson(await askClaudeFn(instruction, deadlineMs ? { timeoutMs: Math.max(1, Math.min(remaining(), envMs('PLANNER_CLAUDE_CAP_MS') ?? 300000)) } : {}));
      log('info', `Generated with Claude CLI in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
      return response;
    } catch (err) {
      if (deadlineMs && remaining() <= 0) throw deadlineError();
      if (rec) { rec.fell_back_from = 'claude'; rec.fallback_reason = err.timedOut ? 'timeout' : err.quota ? 'quota' : err.unavailable ? 'unavailable' : 'error'; }
      log('warn', `Claude CLI failed, using the next provider: ${err.message}`);
    }
  }
  // Antigravity CLI on the dashboard's Google account, search requests included.
  // Images (vision checks) go through agy only behind the AGY_VISION flag (agy opens image files from its workspace),
  // and only when agy is ready.
  const visionViaAgy = images.length > 0 && agyVision && !search && getAgyStatus().ready;
  const agyUsable = (!images.length || visionViaAgy) && Boolean(getAgyEmail());
  if (!agyUsable || Date.now() <= agyBlockedUntil) {
    // KAN-417 rec: when set (a recorder asked), what really happened is noted on it; null = no change at all.
    if (rec && agyUsable) {
      rec.fell_back_from = images.length ? 'agy_vision' : 'agy';
      rec.fallback_reason = 'blocked_window';
    }
    throw Object.assign(new Error('Antigravity CLI unavailable for this request (not set up, blocked after a quota stop, or the request needs something it cannot do).'), { unavailable: true });
  }
  try {
    if (rec) { rec.provider = images.length ? 'agy_vision' : 'agy'; rec.attempts++; }
    log('debug', `Calling Antigravity CLI${search ? ' with web search' : ''}${images.length ? ` with ${images.length} image(s)` : ''} (${instruction.length} chars): ${maskPrompt(instruction)}`);
    const started = Date.now();
    const response = extractJson(await (images.length ? askAgyVisionFn(instruction, images, {}) : askAgyFn(instruction, deadlineMs ? { search, timeoutMs: Math.max(1, Math.min(remaining(), agyCapMs)) } : { search })));
    if (search) { delete response._grounding; response._agy = true; } // answer JSON is not independent tool metadata; _agy is set here, never by the model
    log('info', `Generated with Antigravity CLI${search ? ' + web search' : ''} (${getAgyEmail()}) in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
    return response;
  } catch (err) {
    if (deadlineMs && remaining() <= 0) throw deadlineError();
    // Quota, or Google refusing the account: don't pay agy's startup on every call until it might work again.
    if (isQuotaExceeded(err) || /IneligibleTier|no longer supported|not logged in/i.test(err.message)) agyBlockedUntil = Date.now() + 30 * 60000;
    if (rec) rec.fallback_reason = err.timedOut || /timed out/i.test(err.message) ? 'timeout' : isQuotaExceeded(err) ? 'quota' : err.unavailable ? 'unavailable' : 'error';
    log('warn', `Antigravity CLI failed: ${err.message}`);
    throw err;
  }
}

// Public entry. With a recorder (opts.onCallRecord, or the one a timed call set up in perf/stageTimings.js) it
// reports one record per call: {provider (claude | agy | agy_vision | null), model, started_at, wall_s,
// attempts (provider calls made), fell_back_from (claude | agy | agy_vision | null),
// fallback_reason (quota | timeout | unavailable | error | blocked_window | deadline), status (ok | error)}. Without one this
// is askGeminiCore, unchanged.
export async function askGemini(instruction, opts = {}) {
  const sink = opts.onCallRecord || callRecorder.getStore();
  if (typeof sink !== 'function') return askGeminiCore(instruction, opts);
  const t0 = Date.now();
  const rec = { provider: null, model: null, started_at: new Date(t0).toISOString(), wall_s: null, attempts: 0, fell_back_from: null, fallback_reason: null, status: 'error' };
  try {
    const result = await askGeminiCore(instruction, opts, rec);
    rec.status = 'ok';
    return result;
  } finally {
    rec.wall_s = Math.round(Date.now() - t0) / 1000;
    try { sink(rec); } catch { /* a recorder must never break the call */ }
  }
}
