import React, { useCallback, useEffect, useState } from 'react';
import { Mic } from 'lucide-react';
import * as api from '../../services/api.js';
import usePolling from '../../hooks/usePolling.js';
import Button from '../../ui/Button.jsx';
import Select from '../../ui/Select.jsx';

// "Redo the voice" (owner, 2026-12-02): the same video with another narrator. The picture is not built again; the job waits in the Make a short
// queue because the voice needs the card. Shown only for a draft made with Make a short that is not on YouTube; the server checks again.
export default function RedoVoice({ product, onDone, onActive }) {
  const draft = product.folder_name || product.id;
  const [voices, setVoices] = useState([]);
  const [voice, setVoice] = useState('');
  const [job, setJob] = useState(null);
  const [error, setError] = useState('');
  const [optionsError, setOptionsError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadVoices = useCallback(() => {
    let alive = true;
    setOptionsError('');
    api.getForgeShortOptions()
      .then((o) => {
        if (!alive) return;
        const list = (o.voices ?? []).filter((v) => v.id !== 'auto');
        setVoices(list);
        setVoice((v) => v || list[0]?.id || '');
      })
      .catch((err) => {
        if (!alive) return;
        setOptionsError(err.message || 'Could not load voices.');
      });
    return () => { alive = false; };
  }, []);

  useEffect(() => loadVoices(), [loadVoices]);

  // While the job waits or runs, ask about it every few seconds; when it is done the video on the left is loaded again.
  const active = Boolean(job && ['queued', 'running'].includes(job.state));
  // The player lets go of the video file while the voice job works: Windows cannot replace a file that is being played.
  useEffect(() => {
    onActive?.(active);
    return () => onActive?.(false);
  }, [active, onActive]);

  usePolling(
    () => api.getForgeShortJob(job.id).then((r) => {
      setJob(r.job);
      if (r.job.state === 'done') onDone?.();
    }),
    4000,
    { enabled: active, immediate: false },
  );

  const start = async () => {
    setBusy(true);
    setError('');
    try {
      setJob((await api.redoForgeShortVoice(draft, voice)).job);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (optionsError && !voices.length) {
    return (
      <div data-cy="redo-voice" className="p-4 rounded-xl border border-ink-800 bg-ink-950/60 space-y-2">
        <span className="text-xs font-medium text-ink-300 flex items-center gap-1.5">
          <Mic className="w-3.5 h-3.5 text-ember-400" aria-hidden="true" />Redo the voice
        </span>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-caption text-danger-400" role="alert">Couldn't load voices: {optionsError}</p>
          <button type="button" onClick={loadVoices} className="chip min-h-control-sm h-8 text-xs">Retry</button>
        </div>
      </div>
    );
  }

  if (!voices.length) return null;

  return (
    <div data-cy="redo-voice" className="p-4 rounded-xl border border-ink-800 bg-ink-950/60 space-y-2">
      <span className="text-xs font-medium text-ink-300 flex items-center gap-1.5">
        <Mic className="w-3.5 h-3.5 text-ember-400" aria-hidden="true" />Redo the voice
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={voice}
          disabled={busy || active}
          onChange={(e) => setVoice(e.target.value)}
          aria-label="Voice"
          options={voices.map((v) => ({ value: v.id, label: v.who }))}
          className="flex-1 min-w-[180px] !rounded-lg !bg-ink-900 !border-ink-700 !px-3 !py-2"
        />
        <Button variant="secondary" size="md" loading={busy} disabled={active || !voice} onClick={start}>
          {active ? 'Working...' : 'Redo the voice'}
        </Button>
      </div>
      <p className="text-caption text-ink-400" role="status">
        {error ? <span className="text-danger-400">{error}</span>
          : !job ? 'Same video and same words, another narrator. Takes about three minutes; the picture is not built again.'
          : job.state === 'queued' ? `Waiting in the Make a short queue${job.queuePosition ? ` (place ${job.queuePosition})` : ''}.`
          : job.state === 'running' ? 'Recording the new voice and mixing the sound again.'
          : job.state === 'done' ? `Done: this video now has the new voice.${(job.warnings ?? []).length ? ` ${job.warnings.join(' ')}` : ''}`
          : <span className="text-danger-400">{job.error || `The voice job ended as ${job.state}.`}</span>}
      </p>
    </div>
  );
}
