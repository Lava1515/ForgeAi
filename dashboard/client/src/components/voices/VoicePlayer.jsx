// The two small pieces every voice card of the voice builder uses: an audio player with a caption, and the test sentence box.
import React, { useState } from 'react';
import { Volume2 } from 'lucide-react';
import Button from '../../ui/Button.jsx';
import Field from '../../ui/Field.jsx';
import Input from '../../ui/Input.jsx';
import { audioUrl } from '../../services/voicesApi.js';

export const WORKING = { queued: 'Waiting for its turn', running: 'Being made (about a minute)' };

export function Player({ label, src }) {
  return (
    <div className="space-y-1">
      <span className="text-caption uppercase tracking-wider text-ink-400">{label}</span>
      <audio controls preload="none" src={src} aria-label={label} className="w-full h-9" />
    </div>
  );
}

// The test sentence of one voice: type, press, listen.
export function TestBox({ kind, item, defaultText, disabled, onRun }) {
  const [text, setText] = useState(item.test?.text || '');
  const [busy, setBusy] = useState(false);
  const state = item.test?.state;
  const working = state === 'queued' || state === 'running';
  const go = async () => { setBusy(true); try { await onRun(kind, item.id, text); } finally { setBusy(false); } };
  return (
    <div className="space-y-2">
      <Field label="Test sentence" id={`test-${item.id}`}>
        <div className="flex flex-col sm:flex-row gap-2">
          <Input size="lg" className="text-sm" value={text} maxLength={400} placeholder={defaultText} onChange={(e) => setText(e.target.value)} />
          <Button onClick={go} loading={busy || working} disabled={disabled} icon={Volume2} className="shrink-0">Say it</Button>
        </div>
      </Field>
      {working && <p className="text-xs text-ink-400">{WORKING[state]}</p>}
      {state === 'failed' && <p className="text-xs text-rose-300" role="alert">{item.test.error || 'The test failed.'}</p>}
      {state === 'ready' && <Player label="Test" src={audioUrl(kind, item.id, 'test', item.test.at)} />}
    </div>
  );
}
