// The words and the plain functions of the "Make a short" box (no React here): the request body it sends,
// the state words, and how a channel's defaults fill the form. MakeShort.jsx exports all of these again, because
// tests/makeShort.test.mjs imports them from there.

/** mm:ss, or h:mm:ss from an hour on. */
export function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

export const ROUTE_LABELS = Object.freeze({ auto: 'Auto', unreal: 'Unreal what-if', 'what-if': 'What if', teardown: 'Teardown', journey: 'Journey', history: 'History', maps: 'Maps', chain: 'Chain story (test)', kids: 'Kids (test)', math: 'Funny math (test)', strange: 'Strange but true (test)' });
export const MODEL_LABELS = Object.freeze({ sonnet: 'Sonnet', opus: 'Opus', fable: 'Fable' });
export const THINKER_LABELS = Object.freeze({ opus: 'Opus thinks first', fable: 'Fable thinks first', sonnet: 'Sonnet thinks first', none: 'Off (the builder decides)' });

/** Body of POST /api/forge-short/jobs. The server checks everything again; an empty sentence is allowed (the skill then picks a topic). */
export function buildStartBody({ sentence, route, length, voice, model, channel, count, thinker }) {
  const text = String(sentence ?? '').trim();
  const many = Math.min(5, Math.max(1, Math.floor(Number(count)) || 1));
  const thinks = Boolean(thinker) && thinker !== 'none';
  // Length "auto" is the planner's choice; without a planner it means the standard 30 s.
  const len = length === 'auto' ? (thinks ? 'auto' : 30) : Number(length);
  // "How many" counts only while the sentence is empty (the server refuses it otherwise)
  return { sentence: text, route, length: len, voice, model, channel, thinker: thinks ? thinker : 'none', ...(!text && many > 1 ? { count: many } : {}) };
}

/** The form values a channel asks for (its forge_short field); a voice that is no longer in the list stays on Auto. */
export function channelFormDefaults(options, channel) {
  const d = options?.channelDefaults?.[channel] ?? {};
  return {
    ...(d.route && (options?.routes ?? []).includes(d.route) ? { route: d.route } : {}),
    ...(d.length ? { length: d.length } : {}),
    ...(d.voice && (options?.voices ?? []).some((v) => v.id === d.voice) ? { voice: d.voice } : {}),
  };
}

export const STATE_TONE = Object.freeze({ queued: 'neutral', running: 'accent', done: 'success', failed: 'error', cancelled: 'neutral', stopped: 'warn' });
export const isActive = (job) => job?.state === 'queued' || job?.state === 'running';
export function stateLabel(job) {
  if (!job) return '';
  if (job.state === 'queued') return `Waiting, number ${job.queuePosition} in line`;
  if (job.state === 'running') return `Running: ${job.stage?.label ?? 'starting'}`;
  if (job.state === 'stopped') return `Stopped: Claude limit reached${job.stopped?.resetText ? ` (${job.stopped.resetText})` : ''}`;
  if (job.state === 'failed') return 'Failed';
  if (job.state === 'cancelled') return 'Cancelled';
  return job.state === 'done' ? 'Done: draft is in the Library' : job.state;
}

// A voice's short name: the text before its bracketed note.
export const voiceName = (options, id) => { const who = options?.voices?.find((v) => v.id === id)?.who; return who ? who.split(' (')[0] : id; };
export const channelName = (options, id) => options?.channelNames?.[id] ?? id;
