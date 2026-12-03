import React from 'react';
import Field from '../../ui/Field.jsx';
import Input from '../../ui/Input.jsx';
import Select from '../../ui/Select.jsx';
import Textarea from '../../ui/Textarea.jsx';

export default function ChannelShortDefaultsFields({
  fsOptions,
  fsRoute,
  onFsRouteChange,
  fsLength,
  onFsLengthChange,
  fsVoice,
  onFsVoiceChange,
  fsCount,
  onFsCountChange,
  fsTime,
  onFsTimeChange,
  fsFollow,
  onFsFollowChange,
  fsQueries,
  onFsQueriesChange,
}) {
  const selects = [
    ['Route', fsRoute, onFsRouteChange, [['', 'Not set'], ...(fsOptions?.routes ?? ['auto', 'unreal']).map((r) => [r, r])]],
    ['Length', fsLength, onFsLengthChange, [['', 'Not set'], ['30', '30 s'], ['60', '60 s']]],
    ['Voice', fsVoice, onFsVoiceChange, [['', 'Not set'], ...(fsOptions?.voices ?? []).map((v) => [v.id, v.who.split(' (')[0]])]],
    ['Daily shorts (1 to 4)', fsCount, onFsCountChange, [['', 'Not set'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']]],
  ];

  return (
    <fieldset className="grid grid-cols-1 sm:grid-cols-5 gap-3" data-forge-short-defaults>
      <legend className="block text-xs font-medium text-ink-300 mb-2">Make a short defaults (empty = not set)</legend>

      {selects.map(([label, value, setter, items]) => (
        <Field key={label} label={label}>
          <Select
            value={value}
            onChange={(e) => setter(e.target.value)}
            options={items.map(([v, t]) => ({ value: v, label: t }))}
          />
        </Field>
      ))}

      <Field label="Daily time (07:00 to 20:59)">
        <Input
          type="time"
          min="07:00"
          max="20:59"
          value={fsTime}
          onChange={(e) => onFsTimeChange(e.target.value)}
        />
      </Field>

      <Field
        label="Channels to follow for trending topics (one @handle per line, up to 12)"
        className="col-span-1 sm:col-span-3"
      >
        <Textarea
          rows={3}
          mono
          value={fsFollow}
          onChange={(e) => onFsFollowChange(e.target.value)}
          placeholder="@somechannel"
        />
      </Field>

      <Field
        label="Search words for trending topics (one per line, up to 6)"
        className="col-span-1 sm:col-span-2"
      >
        <Textarea
          rows={3}
          mono
          value={fsQueries}
          onChange={(e) => onFsQueriesChange(e.target.value)}
        />
      </Field>

      <p className="col-span-1 sm:col-span-5 text-caption text-ink-400">
        Before the planner picks a topic, the dashboard reads the newest Shorts of these channels and searches these words, and shows the planner what is being watched this week. Each search word costs 100 of YouTube's 10,000 daily request units.
      </p>
      <p className="col-span-1 sm:col-span-5 text-caption text-ink-400">
        Used by the Make a short page: Auto picks this route and voice for this channel. The daily switch is on that page and is off until you press it; it makes drafts only.
      </p>
    </fieldset>
  );
}
