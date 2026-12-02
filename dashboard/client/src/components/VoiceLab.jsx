import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, Plus, Trash2, Check, RotateCcw, Copy, Undo2, Volume2, Pencil } from 'lucide-react';
import PageHeader from '../ui/PageHeader.jsx';
import Panel from '../ui/Panel.jsx';
import Button from '../ui/Button.jsx';
import Badge from '../ui/Badge.jsx';
import Banner from '../ui/Banner.jsx';
import EmptyState from '../ui/EmptyState.jsx';

// The voice builder: describe a voice, hear a sample and a test sentence, keep it or delete it. A kept voice is one "Make a short" can use.
async function call(url, options = {}) {
  const res = await fetch(url, options);
  let data = null;
  try { data = await res.json(); } catch { /* no body */ }
  if (!res.ok) throw new Error(data?.error || `The request failed (HTTP ${res.status})`);
  return data;
}
const post = (url, body) => call(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
const audioUrl = (kind, id, which, at) => `/api/voice-lab/audio/${kind}/${encodeURIComponent(id)}/${which}?t=${at ?? 0}`;

const FIELD = 'input w-full text-sm';
const LABEL = 'block text-xs font-medium text-ink-300 mb-1';
const WORKING = { queued: 'Waiting for its turn', running: 'Being made (about a minute)' };

function Player({ label, src }) {
  return (
    <div className="space-y-1">
      <span className="text-[11px] uppercase tracking-wider text-ink-500">{label}</span>
      <audio controls preload="none" src={src} className="w-full h-9" />
    </div>
  );
}

// The test sentence of one voice: type, press, listen.
function TestBox({ kind, item, defaultText, disabled, onRun }) {
  const [text, setText] = useState(item.test?.text || '');
  const [busy, setBusy] = useState(false);
  const state = item.test?.state;
  const working = state === 'queued' || state === 'running';
  const go = async () => { setBusy(true); try { await onRun(kind, item.id, text); } finally { setBusy(false); } };
  return (
    <div className="space-y-2">
      <label className={LABEL} htmlFor={`test-${item.id}`}>Test sentence</label>
      <div className="flex flex-col sm:flex-row gap-2">
        <input id={`test-${item.id}`} className={FIELD} value={text} maxLength={400} placeholder={defaultText} onChange={(e) => setText(e.target.value)} />
        <Button onClick={go} loading={busy || working} disabled={disabled} icon={Volume2} className="shrink-0">Say it</Button>
      </div>
      {working && <p className="text-xs text-ink-400">{WORKING[state]}</p>}
      {state === 'failed' && <p className="text-xs text-rose-300">{item.test.error || 'The test failed.'}</p>}
      {state === 'ready' && <Player label="Test" src={audioUrl(kind, item.id, 'test', item.test.at)} />}
    </div>
  );
}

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
    try { const next = await call('/api/voice-lab'); if (mine === asked.current) setData(next); } catch (e) { if (mine === asked.current) setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!data?.working) return undefined;
    const t = setInterval(load, 2500);
    return () => clearInterval(t);
  }, [data?.working, load]);

  const act = async (fn, done) => {
    setError(null); setNotice(null);
    try { await fn(); if (done) setNotice(done); } catch (e) { setError(e.message); }
    await load();
  };

  const makeDesigned = async (fields) => {
    setSending(true);
    await act(() => post('/api/voice-lab/candidates', fields));
    setSending(false);
  };
  const makeOwn = async () => {
    setSending(true);
    await act(async () => {
      if (!own.file) throw new Error('Choose a recording first.');
      const q = new URLSearchParams({ name: own.name, referenceText: own.referenceText, mine: own.mine ? 'yes' : 'no' });
      await call(`/api/voice-lab/own?${q}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: own.file });
    });
    setSending(false);
  };
  const runTest = (kind, id, text) => act(() => post('/api/voice-lab/test', { kind, id, text }));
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

      {error && <Banner tone="error" onDismiss={() => setError(null)}>{error}</Banner>}
      {notice && <Banner tone="success" onDismiss={() => setNotice(null)}>{notice}</Banner>}

      <div ref={formRef}>
        <Panel title="New voice">
          <div className="inline-flex gap-1 p-1 mb-4 rounded-xl bg-ink-950 border border-ink-800" role="radiogroup" aria-label="Kind of voice">
            {[['describe', 'Describe a voice'], ['own', 'My own voice']].map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={mode === id} onClick={() => setMode(id)} className={`chip min-h-[36px] px-3 py-1.5 text-xs ${mode === id ? 'chip-active' : ''}`}>{label}</button>
            ))}
          </div>

          {mode === 'describe' ? (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); makeDesigned(form); }}>
              <div>
                <label className={LABEL} htmlFor="vl-name">Name (short: who is speaking)</label>
                <input id="vl-name" className={FIELD} value={form.name} maxLength={limits?.name || 80} placeholder="woman, forties, calm storyteller" onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <label className={LABEL} htmlFor="vl-desc">The voice (age, accent, mood, pace, and what it must not sound like)</label>
                <textarea id="vl-desc" className={`${FIELD} min-h-[110px] py-2`} value={form.description} maxLength={limits?.description || 1200}
                  placeholder="A natural, calm woman in her forties with a soft neutral American accent. She sounds like a good teacher telling a true story: warm, unhurried, clear. Never like an announcer, an advert or a movie trailer."
                  onChange={(e) => setForm({ ...form, description: e.target.value })} />
                <p className="mt-1 text-xs text-ink-500">Describe an invented voice only. Never name a real person or ask for someone's voice.</p>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div>
                  <label className={LABEL} htmlFor="vl-ref">Sample sentence (the voice is built on it)</label>
                  <input id="vl-ref" className={FIELD} value={form.referenceText} maxLength={limits?.referenceText || 300} placeholder={defaults.referenceText} onChange={(e) => setForm({ ...form, referenceText: e.target.value })} />
                </div>
                <div>
                  <label className={LABEL} htmlFor="vl-test">Test sentence (spoken in the new voice)</label>
                  <input id="vl-test" className={FIELD} value={form.testText} maxLength={limits?.testText || 400} placeholder={defaults.testText} onChange={(e) => setForm({ ...form, testText: e.target.value })} />
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Button type="submit" variant="primary" loading={sending} icon={Plus}>Make this voice</Button>
                <span className="text-xs text-ink-500">Takes about a minute and needs the graphics card. Empty sentences use the grey examples.</span>
              </div>
            </form>
          ) : (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); makeOwn(); }}>
              <div>
                <label className={LABEL} htmlFor="vo-name">Name</label>
                <input id="vo-name" className={FIELD} value={own.name} maxLength={80} placeholder="my voice" onChange={(e) => setOwn({ ...own, name: e.target.value })} />
              </div>
              <div>
                <label className={LABEL} htmlFor="vo-file">Recording of you speaking ({limits?.ownSeconds?.[0] ?? 3} to {limits?.ownSeconds?.[1] ?? 40} seconds, quiet room, no music)</label>
                <input id="vo-file" type="file" accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac" className="block w-full text-xs text-ink-300" onChange={(e) => setOwn({ ...own, file: e.target.files?.[0] || null })} />
              </div>
              <div>
                <label className={LABEL} htmlFor="vo-text">The exact words you say in it (English)</label>
                <textarea id="vo-text" className={`${FIELD} min-h-[70px] py-2`} value={own.referenceText} maxLength={300} onChange={(e) => setOwn({ ...own, referenceText: e.target.value })} />
              </div>
              <label className="flex items-start gap-2 text-xs text-ink-300">
                <input type="checkbox" className="mt-0.5" checked={own.mine} onChange={(e) => setOwn({ ...own, mine: e.target.checked })} />
                <span>This is my own voice. (Never upload someone else's voice: a copy of a real person needs that person's written permission.)</span>
              </label>
              <Button type="submit" variant="primary" loading={sending} disabled={!own.mine || !own.file} icon={Mic}>Copy my voice</Button>
            </form>
          )}
        </Panel>
      </div>

      <Panel title={`Voices you can use in Make a short (${voices.length})`}>
        {data && voices.length === 0 ? (
          <EmptyState icon={Mic} title="No voices yet" description="Make a voice above and keep it." />
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {voices.map((v) => (
              <div key={v.id} className="rounded-2xl border border-ink-800 bg-ink-900/50 p-5 space-y-3">
                <div className="min-w-0">
                  {renaming?.id === v.id ? (
                    <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); const name = renaming.name.trim(); setRenaming(null); act(() => post(`/api/voice-lab/voices/${v.id}/name`, { name }), name ? `This voice is now called "${name}".` : 'The name was taken away.'); }}>
                      <input autoFocus className={`${FIELD} max-w-[220px]`} maxLength={40} value={renaming.name} onChange={(e) => setRenaming({ id: v.id, name: e.target.value })} placeholder="A name, for example Leo" aria-label="Name of this voice" />
                      <Button type="submit" variant="primary" size="sm" icon={Check}>Save</Button>
                      <Button size="sm" onClick={() => setRenaming(null)}>Cancel</Button>
                    </form>
                  ) : (
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold text-sm text-ink-50 break-words">{v.name || v.who}</h3>
                      <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setRenaming({ id: v.id, name: v.name || '' })}>{v.name ? 'Rename' : 'Give a name'}</Button>
                    </div>
                  )}
                  {v.name && <p className="text-xs text-ink-300 break-words">{v.who}</p>}
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <Badge tone="accent">{v.id}</Badge>
                    <Badge tone={v.kind === 'own' ? 'warn' : 'neutral'}>{v.kind === 'own' ? 'my own voice' : 'invented'}</Badge>
                    {v.keptOn && <Badge tone="neutral">kept {v.keptOn}</Badge>}
                  </div>
                </div>
                {v.description && <p className="text-xs text-ink-300 leading-relaxed">{v.description}</p>}
                <Player label={`Sample: "${v.referenceText}"`} src={audioUrl('voice', v.id, 'reference', v.keptOn)} />
                <TestBox key={`${v.id}-${v.test?.at}`} kind="voice" item={v} defaultText={defaults.testText} onRun={runTest} />
                <div className="flex flex-wrap gap-2 pt-1">
                  {v.kind !== 'own' && <Button icon={Copy} onClick={() => startFrom(v)}>New voice from this description</Button>}
                  {confirmDelete === v.id ? (
                    <>
                      <Button variant="danger" icon={Trash2} onClick={() => { setConfirmDelete(null); act(() => call(`/api/voice-lab/voices/${v.id}`, { method: 'DELETE' }), `"${v.who}" was deleted. You can put it back from the list at the bottom.`); }}>Yes, delete it</Button>
                      <Button onClick={() => setConfirmDelete(null)}>Cancel</Button>
                    </>
                  ) : (
                    <Button variant="danger" icon={Trash2} onClick={() => setConfirmDelete(v.id)}>Delete</Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      {candidates.length > 0 && (
        <Panel title={`New voices, not kept yet (${candidates.length})`}>
          <p className="text-xs text-ink-400 -mt-2 mb-4">Listen, then press Keep on the ones you like. Until a voice is kept, Make a short cannot use it.</p>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {candidates.map((c) => {
              const working = c.state === 'queued' || c.state === 'running';
              return (
                <div key={c.id} className="rounded-2xl border border-ink-800 bg-ink-900/50 p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-semibold text-sm text-ink-50 break-words">{c.name}</h3>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <Badge tone={c.kind === 'own' ? 'warn' : 'neutral'}>{c.kind === 'own' ? 'my own voice' : 'invented'}</Badge>
                        {working && <Badge tone="accent">{c.state === 'queued' ? `waiting${c.queuePosition ? ` (${c.queuePosition})` : ''}` : 'being made'}</Badge>}
                        {c.state === 'failed' && <Badge tone="error">failed</Badge>}
                      </div>
                    </div>
                  </div>
                  {c.description && <p className="text-xs text-ink-300 leading-relaxed">{c.description}</p>}
                  {working && <p className="text-xs text-ink-400">{WORKING[c.state]}</p>}
                  {c.state === 'failed' && <p className="text-xs text-rose-300">{c.error || 'It failed.'}</p>}
                  {c.state === 'ready' && (
                    <>
                      <Player label={`Sample: "${c.referenceText}"`} src={audioUrl('candidate', c.id, 'reference', c.createdAt)} />
                      <TestBox key={`${c.id}-${c.test?.at}`} kind="candidate" item={c} defaultText={defaults.testText} onRun={runTest} />
                    </>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {c.state === 'ready' && <Button variant="primary" icon={Check} onClick={() => act(() => post(`/api/voice-lab/candidates/${c.id}/keep`), `"${c.name}" is now a voice Make a short can use.`)}>Keep</Button>}
                    {c.kind !== 'own' && !working && <Button icon={RotateCcw} onClick={() => makeDesigned({ name: c.name, description: c.description, referenceText: c.referenceText, testText: c.test?.text })}>Another take</Button>}
                    {c.kind !== 'own' && <Button icon={Copy} onClick={() => { startFrom(c); setForm((f) => ({ ...f, name: c.name })); }}>Change the description</Button>}
                    <Button variant="danger" icon={Trash2} onClick={() => act(() => call(`/api/voice-lab/candidates/${c.id}`, { method: 'DELETE' }))}>Delete</Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      )}

      {removed.length > 0 && (
        <Panel title={`Deleted voices (${removed.length})`}>
          <ul className="space-y-2">
            {removed.map((r) => (
              <li key={r.name} className="flex items-center justify-between gap-3 text-xs text-ink-300">
                <span className="min-w-0 break-words">{r.who} <span className="font-mono text-ink-500">({r.id})</span></span>
                <Button size="sm" icon={Undo2} onClick={() => act(() => post(`/api/voice-lab/removed/${r.name}/restore`), `"${r.who}" is back.`)}>Put back</Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
