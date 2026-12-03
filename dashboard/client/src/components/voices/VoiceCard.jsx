// One built-in speaker on the Voices page: name, id (click to copy), badges, the "Select" choice, and the sample player.
import React from 'react';
import { Play, Pause, Copy, Check, Radio } from 'lucide-react';
import Badge from '../../ui/Badge.jsx';
import { formatDuration } from './voiceList.js';

const RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-400/70';

export default function VoiceCard({ voice, isPlaying, isPreferred, time, copied, onCopyId, onSelect, onTogglePlay, onSeek }) {
  const timeInfo = time || { current: 0, duration: voice.seconds || 0 };
  const duration = timeInfo.duration || voice.seconds || 0;
  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, timeInfo.current / duration)) : 0;

  // The scrubber is a slider: a click seeks, and the arrow keys move by a twentieth of the sample.
  const onKey = (e) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 0.05 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -0.05 : 0;
    if (!step) return;
    e.preventDefault();
    onSeek(voice.id, progressRatio + step);
  };

  return (
    <div
      className={`relative flex flex-col justify-between rounded-2xl border transition-all duration-200 p-5 ${
        isPlaying
          ? 'bg-ink-900/90 border-ember-500/40 shadow-lg shadow-ember-500/5'
          : isPreferred
          ? 'bg-ink-900/70 border-ember-500/25 hover:border-ink-700'
          : 'bg-ink-900/50 border-ink-800 hover:border-ink-700 hover:bg-ink-900/70'
      }`}
    >
      {/* Card Top: Name, ID, Badges */}
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-semibold text-base text-ink-50 truncate">{voice.name}</h3>
              <button
                type="button"
                onClick={() => onCopyId(voice.id)}
                className={`font-mono text-caption text-ink-400 hover:text-ember-300 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-ink-950 border border-ink-800 transition-colors ${RING}`}
                title="Click to copy voice ID"
              >
                <span>{voice.id}</span>
                {copied ? <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" /> : <Copy className="w-3 h-3 text-ink-400" aria-hidden="true" />}
              </button>
            </div>
            <div className="flex items-center gap-1.5 mt-1">
              <Badge tone="neutral" className="text-2xs">{voice.gender}</Badge>
              <Badge tone={voice.accent.includes('Native') ? 'accent' : 'neutral'} className="text-2xs">{voice.accent}</Badge>
              {voice.isDefault && <Badge tone="accent" className="text-2xs">Default</Badge>}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSelect(voice.id)}
            aria-pressed={isPreferred}
            aria-label={`${isPreferred ? 'Preferred' : 'Select'} voice ${voice.name}`}
            className={`text-xs px-2 py-1 rounded-lg border transition-colors shrink-0 ${RING} ${
              isPreferred
                ? 'bg-ember-500/15 border-ember-500/30 text-ember-300 font-medium'
                : 'bg-ink-950/60 border-ink-800 text-ink-400 hover:text-ink-200 hover:border-ink-700'
            }`}
            title={isPreferred ? 'Current preferred voice' : 'Set as preferred voice'}
          >
            {isPreferred ? 'Preferred' : 'Select'}
          </button>
        </div>

        <p className="text-xs text-ink-300 leading-relaxed line-clamp-2">{voice.description}</p>

        {Array.isArray(voice.bestFor) && voice.bestFor.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {voice.bestFor.map((tag) => (
              <span key={tag} className="text-2xs px-1.5 py-0.5 rounded bg-ink-950/80 text-ink-400 border border-ink-800/80">#{tag}</span>
            ))}
          </div>
        )}
      </div>

      {/* Card Middle: Audio Player */}
      <div className="mt-4 pt-3 border-t border-ink-800/80 space-y-2">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onTogglePlay(voice)}
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-transform active:scale-95 shrink-0 ${RING} ${
              isPlaying
                ? 'bg-ember-500 text-ink-950 shadow-md shadow-ember-500/20'
                : 'bg-ember-500/15 hover:bg-ember-500/25 text-ember-300 border border-ember-500/30'
            }`}
            aria-label={isPlaying ? `Pause sample for ${voice.name}` : `Play sample for ${voice.name}`}
          >
            {isPlaying ? <Pause className="w-4 h-4 fill-current" aria-hidden="true" /> : <Play className="w-4 h-4 ml-0.5 fill-current" aria-hidden="true" />}
          </button>

          <div className="flex-1 min-w-0 space-y-1">
            {/* Scrubber track */}
            <div
              role="slider"
              tabIndex={0}
              aria-label={`Position in the sample for ${voice.name}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progressRatio * 100)}
              aria-valuetext={`${formatDuration(timeInfo.current)} of ${formatDuration(voice.seconds || duration)}`}
              className={`relative h-2 bg-ink-950 rounded-full cursor-pointer overflow-hidden group border border-ink-800/60 ${RING}`}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                onSeek(voice.id, (e.clientX - rect.left) / rect.width);
              }}
              onKeyDown={onKey}
            >
              <div className={`h-full transition-[width] duration-100 ${isPlaying ? 'bg-ember-500' : 'bg-ink-700'}`} style={{ width: `${progressRatio * 100}%` }} />
            </div>

            <div className="flex items-center justify-between text-caption text-ink-400 font-mono">
              <span>{isPlaying ? formatDuration(timeInfo.current) : '0:00'}</span>
              <span>{formatDuration(voice.seconds || duration)}</span>
            </div>
          </div>
        </div>

        {/* Card Bottom Meta: Sample Rate and Wall Time */}
        <div className="flex items-center justify-between text-2xs text-ink-400 pt-1 font-mono">
          <span className="flex items-center gap-1">
            <Radio className="w-3 h-3 text-ink-400" aria-hidden="true" />
            {(voice.sampleRate || 24000) / 1000} kHz WAV
          </span>
          {voice.wallSeconds && <span title="Generation wall time for this sample">{voice.wallSeconds}s gen time</span>}
        </div>
      </div>
    </div>
  );
}
