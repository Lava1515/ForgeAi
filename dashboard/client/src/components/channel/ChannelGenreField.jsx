import React from 'react';
import Field from '../../ui/Field.jsx';
import Input from '../../ui/Input.jsx';
import { PRESET_GENRES } from './channelForm.js';

export default function ChannelGenreField({
  genre,
  onGenreChange,
  customGenre,
  onCustomGenreChange,
}) {
  return (
    <fieldset>
      <legend className="block text-xs font-medium text-ink-300 mb-2">
        Genre <span aria-hidden="true" className="text-danger-400">*</span>
        <span className="sr-only"> (required)</span>
      </legend>
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-3">
        {PRESET_GENRES.map((preset) => (
          <button
            key={preset.id}
            type="button"
            aria-pressed={genre === preset.id}
            onClick={() => {
              onGenreChange(preset.id);
              onCustomGenreChange('');
            }}
            className={`p-2.5 rounded-xl border text-left text-xs font-medium flex items-center gap-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-400/70 ${
              genre === preset.id
                ? 'border-ember-500/50 bg-ember-500/10 text-ember-300 font-semibold'
                : 'border-ink-800 bg-ink-950/60 text-ink-400 hover:text-ink-200 hover:border-ink-700'
            }`}
          >
            <span className="text-base" aria-hidden="true">{preset.icon}</span>
            <span className="truncate">{preset.label}</span>
          </button>
        ))}
        <button
          type="button"
          aria-pressed={genre === 'custom'}
          onClick={() => onGenreChange('custom')}
          className={`p-2.5 rounded-xl border text-left text-xs font-medium flex items-center gap-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-400/70 ${
            genre === 'custom'
              ? 'border-ember-500/50 bg-ember-500/10 text-ember-300 font-semibold'
              : 'border-ink-800 bg-ink-950/60 text-ink-400 hover:text-ink-200 hover:border-ink-700'
          }`}
        >
          <span className="text-base" aria-hidden="true">🎨</span>
          <span>Custom Genre...</span>
        </button>
      </div>

      {genre === 'custom' && (
        <Field label="Custom genre" hideLabel>
          <Input
            type="text"
            value={customGenre}
            onChange={(e) => onCustomGenreChange(e.target.value)}
            placeholder="Enter custom genre (e.g. true crime, woodworking, cyber security)"
            className="!border-ember-500/50 focus:!border-ember-500"
          />
        </Field>
      )}
    </fieldset>
  );
}
