// One kept voice of the voice builder: its name (with Rename), sample, test sentence, and the buttons to copy its description or delete it.
import React from 'react';
import { Check, Copy, Trash2, Pencil } from 'lucide-react';
import Button from '../../ui/Button.jsx';
import Badge from '../../ui/Badge.jsx';
import Input from '../../ui/Input.jsx';
import { audioUrl } from '../../services/voicesApi.js';
import { Player, TestBox } from './VoicePlayer.jsx';

export default function KeptVoiceCard({ voice: v, defaults, renaming, onRenaming, confirmDelete, onConfirmDelete, onRename, onDelete, onStartFrom, onRunTest }) {
  const editing = renaming?.id === v.id;
  return (
    <div className="rounded-2xl border border-ink-800 bg-ink-900/50 p-5 space-y-3">
      <div className="min-w-0">
        {editing ? (
          <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); onRename(v.id, renaming.name.trim()); }}>
            <Input autoFocus size="lg" className="text-sm max-w-[220px]" maxLength={40} value={renaming.name} onChange={(e) => onRenaming({ id: v.id, name: e.target.value })} placeholder="A name, for example Leo" aria-label="Name of this voice" />
            <Button type="submit" variant="primary" size="sm" icon={Check}>Save</Button>
            <Button size="sm" onClick={() => onRenaming(null)}>Cancel</Button>
          </form>
        ) : (
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-semibold text-sm text-ink-50 break-words">{v.name || v.who}</h3>
            <Button size="sm" variant="ghost" icon={Pencil} onClick={() => onRenaming({ id: v.id, name: v.name || '' })}>{v.name ? 'Rename' : 'Give a name'}</Button>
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
      <TestBox key={`${v.id}-${v.test?.at}`} kind="voice" item={v} defaultText={defaults.testText} onRun={onRunTest} />
      <div className="flex flex-wrap gap-2 pt-1">
        {v.kind !== 'own' && <Button icon={Copy} onClick={() => onStartFrom(v)}>New voice from this description</Button>}
        {confirmDelete === v.id ? (
          <>
            <Button variant="danger" icon={Trash2} onClick={() => onDelete(v)}>Yes, delete it</Button>
            <Button onClick={() => onConfirmDelete(null)}>Cancel</Button>
          </>
        ) : (
          <Button variant="danger" icon={Trash2} onClick={() => onConfirmDelete(v.id)}>Delete</Button>
        )}
      </div>
    </div>
  );
}
