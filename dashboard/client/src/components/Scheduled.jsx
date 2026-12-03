import React, { useEffect, useRef, useState } from 'react';
import { CalendarClock, RefreshCw, ExternalLink } from 'lucide-react';
import * as api from '../services/api.js';
import PublishYouTube from './PublishYouTube.jsx';
import PageHeader from '../ui/PageHeader.jsx';
import Button from '../ui/Button.jsx';
import Badge from '../ui/Badge.jsx';
import Spinner from '../ui/Spinner.jsx';
import Skeleton from '../ui/Skeleton.jsx';
import EmptyState from '../ui/EmptyState.jsx';
import ErrorState from '../ui/ErrorState.jsx';
import Banner from '../ui/Banner.jsx';

const CHANGED = 'forgeai:publish-changed'; // the Publish box announces a scheduled or cancelled video
const exactText = (iso) => new Date(iso).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });

// What is scheduled on each channel and when, what went public lately, and the finished videos still to place.
// One page to fill a week: open a video, pick "Next free slot", repeat; the list above updates after each one.
export default function Scheduled() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [cancelling, setCancelling] = useState('');
  const [open, setOpen] = useState(() => new Set());
  const [ready, setReady] = useState([]);
  const openRef = useRef(open);
  openRef.current = open;

  const load = () => {
    setLoading(true);
    return api.getYoutubeSchedule()
      .then((d) => {
        setData(d);
        // A video the owner has open stays in the list after he schedules it, so he reads the exact time that was set; it leaves on the next visit.
        setReady((prev) => {
          const now = new Set(d.ready.map((i) => i.id));
          const kept = prev.filter((i) => now.has(i.id) || openRef.current.has(i.id));
          const seen = new Set(kept.map((i) => i.id));
          return [...kept.map((i) => d.ready.find((n) => n.id === i.id) || i), ...d.ready.filter((i) => !seen.has(i.id))];
        });
        setError('');
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    window.addEventListener(CHANGED, load);
    return () => window.removeEventListener(CHANGED, load);
  }, []);

  const cancel = async (item) => {
    setCancelling(item.draft_id);
    setError('');
    try {
      const done = await api.cancelYoutubeSchedule(item.draft_id);
      setNote(done?.message || '');
      window.dispatchEvent(new Event(CHANGED));
    } catch (err) {
      setError(err.message);
    } finally {
      setCancelling('');
    }
  };

  const toggle = (id) => setOpen((cur) => {
    const next = new Set(cur);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const channels = data?.channels || [];
  const names = Object.fromEntries(channels.map((c) => [c.id, c.name]));
  const waiting = channels.reduce((n, c) => n + c.scheduled.length, 0);

  return (
    <div data-cy="scheduled" className="space-y-6">
      <PageHeader
        eyebrow="On YouTube's calendar"
        title="Scheduled"
        badge={waiting > 0 ? <Badge tone="accent">{waiting} waiting</Badge> : (loading ? <Badge tone="neutral">Loading...</Badge> : null)}
        subtitle="Per channel: what goes public and when, and what went public lately. YouTube makes a scheduled video public by itself at its time."
        actions={<Button variant="ghost" size="sm" icon={RefreshCw} loading={loading} onClick={load} className="min-h-control h-9">Refresh</Button>}
      />

      {error && data && <Banner tone="error" onDismiss={() => setError('')}>{error}</Banner>}
      {note && <Banner tone="warn" onDismiss={() => setNote('')}>{note}</Banner>}

      {loading && !data ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading schedule">
          <div className="flex items-center gap-2 text-xs text-ink-400 font-mono py-1" role="status" aria-live="polite">
            <Spinner size="sm" />
            <span>Loading schedule...</span>
          </div>
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : error && !data ? (
        <ErrorState title="Couldn't load the schedule" message={error} onRetry={load} retrying={loading} />
      ) : (
        <>
          {channels.map((c) => (
            <section key={c.id} className="rounded-xl border border-ink-800 bg-ink-900 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-ink-100">{c.name}</h3>
                <span className="text-xs font-mono text-ink-400">{c.youtube_name ? `signed in as ${c.youtube_name}` : 'not signed in'}</span>
              </div>
              {c.scheduled.length === 0 ? (
                <p className="text-xs text-ink-400">Nothing waiting to go public.</p>
              ) : (
                <ul className="space-y-2">
                  {c.scheduled.map((item) => (
                    <li key={item.draft_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ink-800 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-sm text-ink-100 truncate">{item.title}</p>
                        <p className="text-xs text-ink-300">
                          {Date.parse(item.at) > Date.now() ? `Goes public ${exactText(item.at)}` : `Time passed (${exactText(item.at)}); waiting for YouTube`}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {item.url && (
                          <a href={item.url} target="_blank" rel="noreferrer" className="text-xs text-ember-400 inline-flex items-center gap-1" aria-label={`Open ${item.title} on YouTube`}>
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        )}
                        {item.can_cancel ? (
                          <button type="button" onClick={() => cancel(item)} disabled={cancelling === item.draft_id} className="chip min-h-control-sm h-8 text-xs disabled:opacity-50">
                            {cancelling === item.draft_id ? 'Cancelling...' : 'Cancel'}
                          </button>
                        ) : (
                          <span className="text-xs text-ink-400">Uploaded by the old uploader: change it in YouTube Studio.</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {c.removed?.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-medium text-ink-300">Removed on YouTube (no longer holds a slot)</p>
                  <ul className="space-y-1">
                    {c.removed.map((item) => (
                      <li key={item.draft_id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-400">
                        <span className="min-w-0 truncate">{item.title}</span>
                        <span className="shrink-0">
                          {item.was_scheduled_for ? `was scheduled for ${exactText(item.was_scheduled_for)}` : `removed ${exactText(item.at)}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {c.recent.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-medium text-ink-300">Went public lately</p>
                  <ul className="space-y-1">
                    {c.recent.map((item) => (
                      <li key={item.draft_id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-300">
                        <span className="min-w-0 truncate">{item.title}</span>
                        <span className="flex items-center gap-2 shrink-0">
                          {exactText(item.at)}
                          {item.url && (
                            <a href={item.url} target="_blank" rel="noreferrer" className="text-ember-400" aria-label={`Open ${item.title} on YouTube`}>
                              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                            </a>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          ))}

          <section className="space-y-3">
            <h3 className="text-sm font-medium text-ink-100">Ready to schedule</h3>
            {ready.length === 0 ? (
              <EmptyState icon={CalendarClock} title="Nothing to schedule">Every finished video is already on YouTube.</EmptyState>
            ) : (
              <ul className="space-y-3">
                {ready.map((item) => (
                  <li key={item.id} className="rounded-xl border border-ink-800 bg-ink-900 p-3 space-y-3">
                    <div className="flex items-center gap-3">
                      <video src={item.video_url} controls playsInline preload="metadata" className="w-16 aspect-[9/16] object-cover rounded-lg bg-ink-950 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-ink-100 line-clamp-2">{item.title}</p>
                        <p className="text-xs text-ink-400">Made for {names[item.channel_id] || item.channel_id}</p>
                      </div>
                      <button type="button" onClick={() => toggle(item.id)} aria-expanded={open.has(item.id)} className="chip min-h-control-sm h-8 text-xs shrink-0">
                        {open.has(item.id) ? 'Close' : 'Schedule...'}
                      </button>
                    </div>
                    {open.has(item.id) && (
                      <PublishYouTube product={{ id: item.id, title: item.title, tags: item.tags, ai_disclosure: item.ai_disclosure }} onPublished={load} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
