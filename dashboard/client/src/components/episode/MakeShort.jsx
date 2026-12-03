// "Make a short": one sentence in, one finished short out, made by the skill forge-short in one headless Claude session on the server.
// One job runs at a time; the rest wait in line. A job ends at a draft in the library. Nothing on this page publishes:
// publishing is done by the owner on the draft in the Library.
import React, { useEffect, useRef, useState } from 'react';
import { Play, Square, RotateCw } from 'lucide-react';
import * as api from '../../services/api.js';
import Panel from '../../ui/Panel.jsx';
import Button from '../../ui/Button.jsx';
import Banner from '../../ui/Banner.jsx';
import { Badge } from '../../ui/Badge.jsx';


/** mm:ss, or h:mm:ss from an hour on. */
function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}


export const ROUTE_LABELS = Object.freeze({ auto: 'Auto', unreal: 'Unreal what-if', 'what-if': 'What if', teardown: 'Teardown', journey: 'Journey', history: 'History', maps: 'Maps', chain: 'Chain story (test)' });
export const MODEL_LABELS = Object.freeze({ sonnet: 'Sonnet', opus: 'Opus', fable: 'Fable' });
const FIELD = 'rounded-lg bg-ink-900 border border-ink-700 px-3 py-2 text-sm text-ink-100';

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
export const THINKER_LABELS = Object.freeze({ opus: 'Opus thinks first', fable: 'Fable thinks first', sonnet: 'Sonnet thinks first', none: 'Off (the builder decides)' });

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
const voiceName = (options, id) => { const who = options?.voices?.find((v) => v.id === id)?.who; return who ? who.split(' (')[0] : id; };
const channelName = (options, id) => options?.channelNames?.[id] ?? id;

function Facts({ job, options }) {
  const o = job.options;
  // A voice-only job (the Library's "Redo the voice"): it has no route, length or builder to show.
  if (job.kind === 'revoice') return <div className="flex flex-wrap gap-1.5"><Badge>New voice only</Badge><Badge>voice: {voiceName(options, o.voice)}</Badge><Badge>for {channelName(options, o.channel)}</Badge></div>;
  return (
    <div className="flex flex-wrap gap-1.5">
      <Badge>{ROUTE_LABELS[o.route] ?? o.route}</Badge><Badge>{o.lengthAuto && job.state === 'queued' ? 'length: Auto' : `${o.length} s`}</Badge>{o.thinker && <Badge>plan: {MODEL_LABELS[o.thinker] ?? o.thinker}</Badge>}<Badge>voice: {o.voice === 'auto' ? 'Auto' : voiceName(options, o.voice)}</Badge><Badge>{MODEL_LABELS[o.model] ?? o.model}</Badge><Badge>for {channelName(options, o.channel)}</Badge>
    </div>
  );
}

function Finished({ job }) {
  const p = job.publish;
  return (
    <div className="space-y-3" data-make-short-result={job.id}>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,260px)_1fr] items-start">
        {job.hasVideo && <video controls preload="metadata" className="w-full rounded-lg border border-ink-800 bg-black" src={api.forgeShortFileUrl(job.id, 'video')} aria-label="The finished video" />}
        {job.hasSheet && <a href={api.forgeShortFileUrl(job.id, 'sheet')} target="_blank" rel="noopener noreferrer"><img className="w-full rounded-lg border border-ink-800" src={api.forgeShortFileUrl(job.id, 'sheet')} alt="Contact sheet of the finished video" /></a>}
      </div>
      {p && (
        <div className="space-y-1.5 text-sm">
          <div className="font-semibold text-ink-100" data-make-short-title>{p.title}</div>
          {p.tags.length > 0 && <div className="flex flex-wrap gap-1.5">{p.tags.map((t) => <Badge key={t}>{t}</Badge>)}</div>}
          {p.description && <p className="text-xs text-ink-300 whitespace-pre-wrap">{p.description}</p>}
        </div>
      )}
      {job.lastMessage && (
        <div>
          <div className="label">The author's last message (its weak points)</div>
          <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap rounded-lg bg-ink-950 border border-ink-800 p-3 text-xs text-ink-300">{job.lastMessage}</pre>
        </div>
      )}
      <p className="text-xs text-ink-400">
        Draft <code className="font-mono text-ink-200">{job.libraryDraftId}</code>{job.draftExists ? '' : ' (not found in the library)'}.{' '}
        <a className="underline" href="#/products" data-make-short-library>Open the Library</a>; publishing it is done there, on the draft.
      </p>
    </div>
  );
}

function JobCard({ job, detail, open, onToggle, onCancel, onResume, busy, now, options }) {
  const shown = detail ?? job;
  const live = job.state === 'running' ? job.elapsedMs + (now - job.polledAt) : job.elapsedMs;
  return (
    <article className="rounded-lg border border-ink-800 p-3 space-y-3" data-make-short-job={job.id} data-state={job.state}>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge tone={STATE_TONE[job.state]}>{job.state}</Badge>
            <span className="text-sm text-ink-100">{job.title || job.sentence || 'No sentence: the skill picks a topic'}</span>
          </div>
          <div className="text-xs text-ink-400">{stateLabel(job)}{job.state !== 'queued' && job.startedAt ? ` · ${clock(live)}` : ''}</div>
          <Facts job={job} options={options} />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {(job.state === 'stopped' || job.state === 'failed') && <Button size="sm" variant="primary" icon={RotateCw} disabled={busy} onClick={() => onResume(job.id)}>Resume</Button>}
          {['queued', 'running', 'stopped'].includes(job.state) && <Button size="sm" variant="danger" icon={Square} disabled={busy} onClick={() => onCancel(job.id)}>Cancel</Button>}
          <Button size="sm" variant="ghost" onClick={() => onToggle(job.id)}>{open ? 'Hide' : 'Details'}</Button>
        </div>
      </div>
      {job.state === 'stopped' && <Banner tone="warn" title="Claude limit reached.">{job.stopped?.resetText ? `The CLI says it ${job.stopped.resetText}. ` : ''}Press Resume after it resets; the same session carries on from the files already made.</Banner>}
      {job.state === 'failed' && job.error && <Banner tone="error" title="Failed.">{job.error}</Banner>}
      {(job.warnings ?? []).map((w) => <Banner key={w} tone="warn">{w}</Banner>)}
      {(open || job.state === 'running') && shown.tail?.length > 0 && (
        <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-ink-950 border border-ink-800 p-3 text-[11px] leading-relaxed text-ink-300" data-make-short-log>{shown.tail.join('\n')}</pre>
      )}
      {(open || job.state === 'done') && shown.state === 'done' && <Finished job={shown} />}
      {open && shown.state !== 'done' && shown.lastMessage && <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-ink-950 border border-ink-800 p-3 text-xs text-ink-300">{shown.lastMessage}</pre>}
    </article>
  );
}

export default function MakeShort() {
  const [options, setOptions] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [details, setDetails] = useState({});
  const [openIds, setOpenIds] = useState([]);
  const [form, setForm] = useState({ sentence: '', route: 'auto', length: 'auto', voice: 'auto', model: 'sonnet', thinker: 'opus', channel: 'default', count: 1 });
  const [advanced, setAdvanced] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const polledAt = useRef(Date.now());
  const openRef = useRef(openIds); openRef.current = openIds;

  const loadOptions = () => api.getForgeShortOptions().then(setOptions).catch((e) => setError(e.message));
  useEffect(() => { loadOptions(); }, []);
  // New voices that are made but not kept yet cannot be chosen here; say so, with the way to them.
  const [waitingVoices, setWaitingVoices] = useState(0);
  useEffect(() => { fetch('/api/voice-lab').then((r) => (r.ok ? r.json() : null)).then((d) => setWaitingVoices(Array.isArray(d?.candidates) ? d.candidates.length : 0)).catch(() => {}); }, []);

  const refresh = async () => {
    try {
      const { jobs: list } = await api.listForgeShortJobs();
      polledAt.current = Date.now();
      setJobs(list.map((j) => ({ ...j, polledAt: polledAt.current })));
      const wanted = new Set([...openRef.current, ...list.filter((j) => j.state === 'running' || j.state === 'done').slice(0, 3).map((j) => j.id)]);
      const next = {};
      await Promise.all([...wanted].map(async (id) => { try { next[id] = (await api.getForgeShortJob(id)).job; } catch { /* job vanished */ } }));
      setDetails((prev) => ({ ...prev, ...next }));
      setError((e) => (e.startsWith('Could not reach') ? '' : e));
    } catch { setError('Could not reach the dashboard server.'); }
  };
  const anyActive = jobs.some(isActive);
  useEffect(() => { refresh(); }, []);
  useEffect(() => { const id = setInterval(refresh, anyActive ? 3000 : 15000); return () => clearInterval(id); }, [anyActive]);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);

  const act = async (fn) => { setBusy(true); setError(''); try { await fn(); await refresh(); } catch (e) { setError(e?.data?.error || e.message); } finally { setBusy(false); } };
  const start = (e) => { e.preventDefault(); act(async () => { await api.startForgeShortJob(buildStartBody(form)); setForm((f) => ({ ...f, sentence: '' })); }); };
  const toggle = (id) => {
    setOpenIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
    api.getForgeShortJob(id).then(({ job }) => setDetails((prev) => ({ ...prev, [id]: job }))).catch(() => {});
  };
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  // Choosing a channel sets route, length and voice to that channel's defaults; the owner can still change them.
  // The length stays as it is while a planner is on: on Auto the planner chooses it inside the channel's rules.
  const pickChannel = (e) => { const channel = e.target.value; setForm((f) => { const { length, ...rest } = channelFormDefaults(options, channel); return { ...f, channel, ...rest, ...(f.thinker === 'none' && length ? { length } : {}) }; }); };
  // The daily switch saves through the channel update API (the whole forge_short field is sent back with daily.enabled changed).
  const switchDaily = (d) => act(async () => {
    const current = options?.channelDefaults?.[d.channel] ?? {};
    await api.updateChannel(d.channel, { forge_short: { ...current, daily: { ...(current.daily ?? {}), enabled: !d.enabled } } });
    await loadOptions();
  });

  return (
    <Panel title="Make a short" className="space-y-4" data-make-short>
      <p className="text-xs text-ink-400">
        Pick the channel and the kind of video, then press the button. {form.thinker !== 'none' ? `${MODEL_LABELS[form.thinker]} first chooses the topic and the length and writes the script from what works on the channel and what people watch now; then ${MODEL_LABELS[form.model]} builds the video.` : `${MODEL_LABELS[form.model]} chooses the topic and builds the video.`}{' '}
        It takes about an hour and ends as a draft in the Library. One job runs at a time; the others wait in line. Nothing here publishes.
      </p>
      {error && <Banner tone="error" onDismiss={() => setError('')}>{error}</Banner>}
      <form onSubmit={start} className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          {[
            ['Channel', 'channel', (options?.channels ?? ['default']).map((c) => [c, channelName(options, c)])],
            ['Route', 'route', (options?.routes ?? ['auto']).map((r) => [r, ROUTE_LABELS[r] ?? r])],
          ].map(([label, key, items]) => (
            <label key={key} className="flex flex-col gap-1 text-xs text-ink-300 min-w-[8rem] max-w-full">
              {label}
              <select className={FIELD} value={form[key]} onChange={key === 'channel' ? pickChannel : set(key)} aria-label={label}>
                {items.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>
            </label>
          ))}
          <Button type="submit" variant="primary" icon={Play} loading={busy} disabled={!options}>{anyActive ? 'Add to the line' : 'Make a short'}</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setAdvanced((v) => !v)} aria-expanded={advanced}>{advanced ? 'Hide advanced' : 'Advanced'}</Button>
        </div>
        {advanced && (
          <div className="space-y-3 rounded-lg border border-ink-800 p-3" data-make-short-advanced>
            <label className="flex flex-col gap-1 text-xs text-ink-300">
              One sentence (optional)
              <input className={`w-full ${FIELD}`} maxLength={options?.maxSentence ?? 300} value={form.sentence} onChange={set('sentence')} placeholder="What if every bee disappeared? (empty: the topic is chosen for you)" aria-label="One sentence" />
            </label>
            <div className="flex flex-wrap gap-3">
              {[
                ['Thinking', 'thinker', (options?.thinkers ?? ['none']).map((t) => [t, THINKER_LABELS[t] ?? t])],
                ['Length', 'length', [['auto', 'Auto'], ...(options?.lengths ?? [30, 60]).map((l) => [l, `${l} s`])]],
                ['Voice', 'voice', (options?.voices ?? [{ id: 'auto', who: 'Auto' }]).map((v) => [v.id, v.who])],
                ['Model', 'model', (options?.models ?? ['sonnet']).map((m) => [m, `${MODEL_LABELS[m] ?? m} builds`])],
              ].map(([label, key, items]) => (
                <label key={key} className="flex flex-col gap-1 text-xs text-ink-300 min-w-[8rem] max-w-full">
                  {label}
                  <select className={FIELD} value={form[key]} onChange={set(key)} aria-label={label}>
                    {items.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                  </select>
                </label>
              ))}
              <label className="flex flex-col gap-1 text-xs text-ink-300 w-24">
                How many
                <input type="number" min={1} max={options?.maxCount ?? 5} className={FIELD} value={form.sentence.trim() ? 1 : form.count} disabled={Boolean(form.sentence.trim())} onChange={set('count')} aria-label="How many" title="Only when the sentence is empty: a different topic is chosen for each" />
              </label>
            </div>
          </div>
        )}
        {(options?.daily ?? []).map((d) => (
          <div key={d.channel} className="flex items-center gap-3 flex-wrap text-xs text-ink-300" data-make-short-daily={d.channel}>
            <span>Every day at {d.time}: {d.count} {d.count === 1 ? 'short' : 'shorts'} for {d.name}</span>
            <Button size="sm" variant={d.enabled ? 'primary' : 'ghost'} disabled={busy} onClick={() => switchDaily(d)} aria-pressed={d.enabled}>{d.enabled ? 'On' : 'Off'}</Button>
            <span className="text-ink-500">{d.lastRun ? `Last run: ${d.lastRun}` : 'Never run'}. Drafts only; nothing is published. Never started between 21:00 and 07:00; Pause stops it.</span>
          </div>
        ))}
        {waitingVoices > 0 && (
          <p className="text-xs text-ink-400" data-make-short-waiting-voices>
            {waitingVoices} new {waitingVoices === 1 ? 'voice is' : 'voices are'} not in this list yet: press Keep on{' '}
            <a className="underline" href="#/voices">the Voices page</a> to use {waitingVoices === 1 ? 'it' : 'one'} here.
          </p>
        )}
      </form>
      <div className="space-y-3" data-make-short-jobs>
        {jobs.length === 0 && <p className="text-xs text-ink-500">No shorts made from this box yet.</p>}
        {jobs.map((job) => (
          <JobCard key={job.id} job={job} detail={details[job.id]} open={openIds.includes(job.id)} onToggle={toggle} busy={busy} now={now} options={options}
            onCancel={(id) => act(() => api.cancelForgeShortJob(id))} onResume={(id) => act(() => api.resumeForgeShortJob(id))} />
        ))}
      </div>
    </Panel>
  );
}
