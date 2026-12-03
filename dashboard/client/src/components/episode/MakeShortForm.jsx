// The form of the "Make a short" box: channel and route, the one button, the Advanced choices, the daily switches and the note about voices not kept yet.
import React from 'react';
import { Play } from 'lucide-react';
import Button from '../../ui/Button.jsx';
import Field from '../../ui/Field.jsx';
import Input from '../../ui/Input.jsx';
import Select from '../../ui/Select.jsx';
import { ROUTE_LABELS, MODEL_LABELS, THINKER_LABELS, channelName } from './makeShortHelpers.js';

// The look the box's own selects and inputs always had (a little smaller and lighter than the dialog forms).
const FIELD = '!rounded-lg !bg-ink-900 !border-ink-700 !px-3 !py-2 !shadow-none';
const CHOICE = 'min-w-[8rem] max-w-full';

function Choice({ label, value, onChange, items }) {
  return (
    <Field label={label} className={CHOICE}>
      <Select className={FIELD} value={value} onChange={onChange} aria-label={label} options={items.map(([v, text]) => ({ value: v, label: text }))} />
    </Field>
  );
}

export default function MakeShortForm({ form, set, options, anyActive, busy, advanced, onToggleAdvanced, onSubmit, onPickChannel, onSwitchDaily, waitingVoices }) {
  const hasSentence = Boolean(form.sentence.trim());
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <Choice label="Channel" value={form.channel} onChange={onPickChannel} items={(options?.channels ?? ['default']).map((c) => [c, channelName(options, c)])} />
        <Choice label="Route" value={form.route} onChange={set('route')} items={(options?.routes ?? ['auto']).map((r) => [r, ROUTE_LABELS[r] ?? r])} />
        <Button type="submit" variant="primary" icon={Play} loading={busy} disabled={!options}>{anyActive ? 'Add to the line' : 'Make a short'}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onToggleAdvanced} aria-expanded={advanced}>{advanced ? 'Hide advanced' : 'Advanced'}</Button>
      </div>
      {advanced && (
        <div className="space-y-3 rounded-lg border border-ink-800 p-3" data-make-short-advanced>
          <Field label="One sentence (optional)">
            <Input className={FIELD} maxLength={options?.maxSentence ?? 300} value={form.sentence} onChange={set('sentence')} placeholder="What if every bee disappeared? (empty: the topic is chosen for you)" aria-label="One sentence" />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Choice label="Thinking" value={form.thinker} onChange={set('thinker')} items={(options?.thinkers ?? ['none']).map((t) => [t, THINKER_LABELS[t] ?? t])} />
            <Choice label="Length" value={form.length} onChange={set('length')} items={[['auto', 'Auto'], ...(options?.lengths ?? [30, 60]).map((l) => [l, `${l} s`])]} />
            <Choice label="Voice" value={form.voice} onChange={set('voice')} items={(options?.voices ?? [{ id: 'auto', who: 'Auto' }]).map((v) => [v.id, v.who])} />
            <Choice label="Model" value={form.model} onChange={set('model')} items={(options?.models ?? ['sonnet']).map((m) => [m, `${MODEL_LABELS[m] ?? m} builds`])} />
            <Field label="How many" className="w-24">
              <Input type="number" min={1} max={options?.maxCount ?? 5} className={FIELD} value={hasSentence ? 1 : form.count} disabled={hasSentence} onChange={set('count')} aria-label="How many" title="Only when the sentence is empty: a different topic is chosen for each" />
            </Field>
          </div>
        </div>
      )}
      {(options?.daily ?? []).map((d) => (
        <div key={d.channel} className="flex items-center gap-3 flex-wrap text-xs text-ink-300" data-make-short-daily={d.channel}>
          <span>Every day at {d.time}: {d.count} {d.count === 1 ? 'short' : 'shorts'} for {d.name}</span>
          <Button size="sm" variant={d.enabled ? 'primary' : 'ghost'} disabled={busy} onClick={() => onSwitchDaily(d)} aria-pressed={d.enabled}>{d.enabled ? 'On' : 'Off'}</Button>
          <span className="text-ink-400">{d.lastRun ? `Last run: ${d.lastRun}` : 'Never run'}. Drafts only; nothing is published. Never started between 21:00 and 07:00; Pause stops it.</span>
        </div>
      ))}
      {waitingVoices > 0 && (
        <p className="text-xs text-ink-400" data-make-short-waiting-voices>
          {waitingVoices} new {waitingVoices === 1 ? 'voice is' : 'voices are'} not in this list yet: press Keep on{' '}
          <a className="underline" href="#/voices">the Voices page</a> to use {waitingVoices === 1 ? 'it' : 'one'} here.
        </p>
      )}
    </form>
  );
}
