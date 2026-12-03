// Search box, category chips, sort choice and the mute button of the Voices page.
import React from 'react';
import { Search, Volume2, VolumeX } from 'lucide-react';
import Input from '../../ui/Input.jsx';
import Select from '../../ui/Select.jsx';
import IconButton from '../../ui/IconButton.jsx';
import { CATEGORIES } from './voiceList.js';

const RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-400/70';

export default function VoicesToolbar({ search, onSearch, category, onCategory, sortBy, onSort, muted, onToggleMute }) {
  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
      <div className="relative flex-1 max-w-md">
        <Search className="w-4 h-4 text-ink-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
        <Input
          type="text"
          size="sm"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Search by name, accent, tone, or genre..."
          className="!bg-ink-900 !border-ink-700/80 !rounded-xl !pl-9 !pr-8"
          aria-label="Search voices"
        />
        {search && (
          <button
            type="button"
            onClick={() => onSearch('')}
            className={`absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-200 text-xs px-1 rounded ${RING}`}
            aria-label="Clear search"
          >
            ×
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* Category chips: a filter, so a group of toggle buttons rather than tabs */}
        <div role="group" aria-label="Voice category" className="inline-flex rounded-lg bg-ink-900 border border-ink-800 p-0.5 text-xs">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              aria-pressed={category === cat.id}
              onClick={() => onCategory(cat.id)}
              className={`px-2.5 py-1 rounded-md transition-colors ${RING} ${
                category === cat.id ? 'bg-ink-800 text-ember-300 font-medium' : 'text-ink-400 hover:text-ink-200'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <Select
          size="sm"
          value={sortBy}
          onChange={(e) => onSort(e.target.value)}
          className="!w-auto !bg-ink-900 !px-2.5 !py-1 !text-ink-300 focus:!border-ink-700"
          aria-label="Sort voices"
          options={[
            { value: 'default', label: 'Sort: Default' },
            { value: 'name', label: 'Sort: Name (A-Z)' },
            { value: 'duration', label: 'Sort: Duration' },
          ]}
        />

        <IconButton
          size="sm"
          variant="secondary"
          icon={muted ? VolumeX : Volume2}
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute preview' : 'Mute preview'}
          title={muted ? 'Unmute preview' : 'Mute preview'}
          className={`${muted ? '!bg-rose-500/10 !border-rose-500/30 !text-rose-300' : '!bg-ink-900 !border-ink-800 !text-ink-400 hover:!text-ink-200'}`}
        />
      </div>
    </div>
  );
}
