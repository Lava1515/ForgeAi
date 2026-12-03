// "Make a short": one sentence in, one finished short out, made by the skill forge-short in one headless Claude session on the server.
// One job runs at a time; the rest wait in line. A job ends at a draft in the library. Nothing on this page publishes:
// publishing is done by the owner on the draft in the Library.
// The form is in MakeShortForm.jsx, one job in JobCard.jsx, the words and the request body in makeShortHelpers.js.
import React, { useEffect, useRef, useState } from 'react';
import * as api from '../../services/forgeShortApi.js';
import usePolling from '../../hooks/usePolling.js';
import Panel from '../../ui/Panel.jsx';
import Banner from '../../ui/Banner.jsx';
import Button from '../../ui/Button.jsx';
import Spinner from '../../ui/Spinner.jsx';
import MakeShortForm from './MakeShortForm.jsx';
import JobCard from './JobCard.jsx';
import { MODEL_LABELS, buildStartBody, channelFormDefaults, isActive } from './makeShortHelpers.js';

// tests/makeShort.test.mjs reads these from here
export { ROUTE_LABELS, MODEL_LABELS, THINKER_LABELS, buildStartBody, channelFormDefaults, STATE_TONE, isActive, stateLabel } from './makeShortHelpers.js';

export default function MakeShort() {
  const [options, setOptions] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [jobsLoaded, setJobsLoaded] = useState(false);
  const [details, setDetails] = useState({});
  const [openIds, setOpenIds] = useState([]);
  const [form, setForm] = useState({ sentence: '', route: 'auto', length: 'auto', voice: 'auto', model: 'sonnet', thinker: 'opus', channel: 'default', count: 1 });
  const [advanced, setAdvanced] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const polledAt = useRef(Date.now());
  const openRef = useRef(openIds); openRef.current = openIds;

  const loadOptions = () => api.getForgeShortOptions().then((o) => { setOptions(o); setError(''); }).catch((e) => setError(e.message)); // a load that works clears the message of the one that failed
  useEffect(() => { loadOptions(); }, []);
  // New voices that are made but not kept yet cannot be chosen here; say so, with the way to them.
  const [waitingVoices, setWaitingVoices] = useState(0);
  useEffect(() => { api.getWaitingVoiceCount().then(setWaitingVoices).catch(() => {}); }, []);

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
    setJobsLoaded(true);
  };
  const anyActive = jobs.some(isActive);
  usePolling(refresh, anyActive ? 3000 : 15000); // faster while a job is queued or running
  usePolling(() => setNow(Date.now()), 1000, { immediate: false }); // the running clock of a job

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
      {error && (
        <Banner tone="error" onDismiss={() => setError('')} action={!options ? <Button size="sm" onClick={loadOptions}>Retry</Button> : undefined}>{error}</Banner>
      )}
      <MakeShortForm
        form={form} set={set} options={options} anyActive={anyActive} busy={busy}
        advanced={advanced} onToggleAdvanced={() => setAdvanced((v) => !v)}
        onSubmit={start} onPickChannel={pickChannel} onSwitchDaily={switchDaily} waitingVoices={waitingVoices}
      />
      <div className="space-y-3" data-make-short-jobs aria-busy={!jobsLoaded}>
        {!jobsLoaded && <div className="flex justify-center py-4"><Spinner label="Loading the list of shorts" /></div>}
        {jobsLoaded && jobs.length === 0 && <p className="text-xs text-ink-400">No shorts made from this box yet.</p>}
        {jobs.map((job) => (
          <JobCard key={job.id} job={job} detail={details[job.id]} open={openIds.includes(job.id)} onToggle={toggle} busy={busy} now={now} options={options}
            onCancel={(id) => act(() => api.cancelForgeShortJob(id))} onResume={(id) => act(() => api.resumeForgeShortJob(id))} />
        ))}
      </div>
    </Panel>
  );
}
