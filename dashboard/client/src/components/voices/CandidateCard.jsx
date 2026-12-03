// One new voice that is not kept yet: its state while it is made, then sample and test sentence, and Keep / Another take / Delete.
import React from 'react';
import { Check, Copy, Trash2, RotateCcw } from 'lucide-react';
import Button from '../../ui/Button.jsx';
import Badge from '../../ui/Badge.jsx';
import { audioUrl } from '../../services/voicesApi.js';
import { Player, TestBox, WORKING } from './VoicePlayer.jsx';

export default function CandidateCard({ candidate: c, defaults, onKeep, onAnotherTake, onChangeDescription, onDelete, onRunTest }) {
  const working = c.state === 'queued' || c.state === 'running';
  return (
    <div className="rounded-2xl border border-ink-800 bg-ink-900/50 p-5 space-y-3">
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
      {c.state === 'failed' && <p className="text-xs text-rose-300" role="alert">{c.error || 'It failed.'}</p>}
      {c.state === 'ready' && (
        <>
          <Player label={`Sample: "${c.referenceText}"`} src={audioUrl('candidate', c.id, 'reference', c.createdAt)} />
          <TestBox key={`${c.id}-${c.test?.at}`} kind="candidate" item={c} defaultText={defaults.testText} onRun={onRunTest} />
        </>
      )}
      <div className="flex flex-wrap gap-2 pt-1">
        {c.state === 'ready' && <Button variant="primary" icon={Check} onClick={() => onKeep(c)}>Keep</Button>}
        {c.kind !== 'own' && !working && <Button icon={RotateCcw} onClick={() => onAnotherTake(c)}>Another take</Button>}
        {c.kind !== 'own' && <Button icon={Copy} onClick={() => onChangeDescription(c)}>Change the description</Button>}
        <Button variant="danger" icon={Trash2} onClick={() => onDelete(c)}>Delete</Button>
      </div>
    </div>
  );
}
