// One job of the "Make a short" list: its state, the buttons that fit the state, the log tail and, when it is done, the result.
import React from 'react';
import { Square, RotateCw } from 'lucide-react';
import { forgeShortFileUrl } from '../../services/forgeShortApi.js';
import Button from '../../ui/Button.jsx';
import Banner from '../../ui/Banner.jsx';
import { Badge } from '../../ui/Badge.jsx';
import { ROUTE_LABELS, MODEL_LABELS, STATE_TONE, clock, stateLabel, voiceName, channelName } from './makeShortHelpers.js';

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
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,260px)_1fr] items-start">
        {job.hasVideo && <video controls preload="metadata" className="w-full rounded-lg border border-ink-800 bg-black" src={forgeShortFileUrl(job.id, 'video')} aria-label="The finished video" />}
        {job.hasSheet && <a href={forgeShortFileUrl(job.id, 'sheet')} target="_blank" rel="noopener noreferrer"><img className="w-full rounded-lg border border-ink-800" src={forgeShortFileUrl(job.id, 'sheet')} alt="Contact sheet of the finished video" /></a>}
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

export default function JobCard({ job, detail, open, onToggle, onCancel, onResume, busy, now, options }) {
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
          <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => onToggle(job.id)}>{open ? 'Hide' : 'Details'}</Button>
        </div>
      </div>
      {job.state === 'stopped' && <Banner tone="warn" title="Claude limit reached.">{job.stopped?.resetText ? `The CLI says it ${job.stopped.resetText}. ` : ''}Press Resume after it resets; the same session carries on from the files already made.</Banner>}
      {job.state === 'failed' && job.error && <Banner tone="error" title="Failed.">{job.error}</Banner>}
      {(job.warnings ?? []).map((w) => <Banner key={w} tone="warn">{w}</Banner>)}
      {(open || job.state === 'running') && shown.tail?.length > 0 && (
        <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-ink-950 border border-ink-800 p-3 text-caption leading-relaxed text-ink-300" data-make-short-log>{shown.tail.join('\n')}</pre>
      )}
      {(open || job.state === 'done') && shown.state === 'done' && <Finished job={shown} />}
      {open && shown.state !== 'done' && shown.lastMessage && <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-ink-950 border border-ink-800 p-3 text-xs text-ink-300">{shown.lastMessage}</pre>}
    </article>
  );
}
