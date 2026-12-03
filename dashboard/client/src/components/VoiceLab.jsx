import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, RotateCcw, Undo2 } from 'lucide-react';
import PageHeader from '../ui/PageHeader.jsx';
import Panel from '../ui/Panel.jsx';
import Button from '../ui/Button.jsx';
import Badge from '../ui/Badge.jsx';
import Banner from '../ui/Banner.jsx';
import EmptyState from '../ui/EmptyState.jsx';
import ErrorState from '../ui/ErrorState.jsx';
import Spinner from '../ui/Spinner.jsx';
import usePolling from '../hooks/usePolling.js';
import * as voicesApi from '../services/voicesApi.js';
import NewVoicePanel from './voices/NewVoicePanel.jsx';
import KeptVoiceCard from './voices/KeptVoiceCard.jsx';
import CandidateCard from './voices/CandidateCard.jsx';

// The voice builder: describe a voice, hear a sample and a test sentence, keep it or delete it. A kept voice is one "Make a short" can use.
// The forms and cards are in ./voices/; this page holds the list, the messages and the actions.
export default function VoiceLab() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [mode, setMode] = useState('describe'); // describe | own
  const [form, setForm] = useState({ name: '', description: '', referenceText: '', testText: '' });
  const [own, setOwn] = useState({ name: '', referenceText: '', mine: false, file: null });
  const [sending, setSending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [renaming, setRenaming] = useState(null); // { id, name } while the name of one voice is being typed
  const formRef = useRef(null);

  const asked = useRef(0);
  const load = useCallback(async () => {
    const mine = ++asked.current; // an older answer that arrives late must not replace a newer one
    try { const next = await voicesApi.getVoiceLab(); if (mine === asked.current) setData(next); } catch (e) { if (mine === asked.current) setError(e.message); }
  }, []);
  useEffect(() => () => { asked.current += 1; }, []); // an answer that arrives after the page closed is dropped
  // Once on arrival, then every 2.5 s while a voice is being made.
  usePolling(load, 2500, { enabled: Boolean(data?.working), immediate: false });
  useEffect(() => { load(); }, [load]);

  const act = async (fn, done) => {
    setError(null); setNotice(null);
    try { await fn(); if (done) setNotice(done); } catch (e) { setError(e.message); }
    await load();
  };

  const makeDesigned = async (fields) => {
    setSending(true);
    await act(() => voicesApi.createCandidate(fields));
    setSending(false);
  };
  const makeOwn = async () => {
    setSending(true);
    await act(async () => {
      if (!own.file) throw new Error('Choose a recording first.');
      await voicesApi.uploadOwnVoice(own);
    });
    setSending(false);
  };
  const runTest = (kind, id, text) => act(() => voicesApi.testVoiceSentence(kind, id, text));
  const startFrom = (item) => {
    setMode('describe');
    setForm({ name: '', description: item.description || '', referenceText: item.referenceText || '', testText: item.test?.text || '' });
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const limits = data?.limits;
  const defaults = data?.defaults || {};
  const candidates = data?.candidates || [];
  const voices = data?.voices || [];
  const removed = data?.removed || [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Voice builder"
        title="My voices"
        badge={<Badge tone="accent">{voices.length} kept{candidates.length ? `, ${candidates.length} not kept yet` : ''}</Badge>}
        subtitle="Describe a voice in words, listen to it, and keep the ones you like. A kept voice can be chosen in Make a short."
        actions={<Button onClick={load} icon={RotateCcw}>Refresh</Button>}
      />

      {error && data && <Banner tone="error" onDismiss={() => setError(null)}>{error}</Banner>}
      {notice && <Banner tone="success" onDismiss={() => setNotice(null)}>{notice}</Banner>}

      <div ref={formRef}>
        <NewVoicePanel
          mode={mode} onMode={setMode} form={form} onForm={setForm} own={own} onOwn={setOwn}
          limits={limits} defaults={defaults} sending={sending} onMakeDesigned={makeDesigned} onMakeOwn={makeOwn}
        />
      </div>

      <Panel title={`Voices you can use in Make a short (${voices.length})`}>
        {!data ? (
          error ? <ErrorState title="Could not load your voices" message={error || 'The list of voices did not load.'} onRetry={() => { setError(null); load(); }} />
            : <div className="flex justify-center py-8"><Spinner size="lg" label="Loading voices" /></div>
        ) : voices.length === 0 ? (
          <EmptyState icon={Mic} title="No voices yet" description="Make a voice above and keep it." />
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {voices.map((v) => (
              <KeptVoiceCard key={v.id} voice={v} defaults={defaults}
                renaming={renaming} onRenaming={setRenaming}
                confirmDelete={confirmDelete} onConfirmDelete={setConfirmDelete}
                onRename={(id, name) => { setRenaming(null); act(() => voicesApi.renameVoice(id, name), name ? `This voice is now called "${name}".` : 'The name was taken away.'); }}
                onDelete={(voice) => { setConfirmDelete(null); act(() => voicesApi.deleteVoice(voice.id), `"${voice.who}" was deleted. You can put it back from the list at the bottom.`); }}
                onStartFrom={startFrom} onRunTest={runTest} />
            ))}
          </div>
        )}
      </Panel>

      {candidates.length > 0 && (
        <Panel title={`New voices, not kept yet (${candidates.length})`}>
          <p className="text-xs text-ink-400 -mt-2 mb-4">Listen, then press Keep on the ones you like. Until a voice is kept, Make a short cannot use it.</p>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {candidates.map((c) => (
              <CandidateCard key={c.id} candidate={c} defaults={defaults} onRunTest={runTest}
                onKeep={(cand) => act(() => voicesApi.keepCandidate(cand.id), `"${cand.name}" is now a voice Make a short can use.`)}
                onAnotherTake={(cand) => makeDesigned({ name: cand.name, description: cand.description, referenceText: cand.referenceText, testText: cand.test?.text })}
                onChangeDescription={(cand) => { startFrom(cand); setForm((f) => ({ ...f, name: cand.name })); }}
                onDelete={(cand) => act(() => voicesApi.deleteCandidate(cand.id))} />
            ))}
          </div>
        </Panel>
      )}

      {removed.length > 0 && (
        <Panel title={`Deleted voices (${removed.length})`}>
          <ul className="space-y-2">
            {removed.map((r) => (
              <li key={r.name} className="flex items-center justify-between gap-3 text-xs text-ink-300">
                <span className="min-w-0 break-words">{r.who} <span className="font-mono text-ink-400">({r.id})</span></span>
                <Button size="sm" icon={Undo2} onClick={() => act(() => voicesApi.restoreVoice(r.name), `"${r.who}" is back.`)}>Put back</Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
