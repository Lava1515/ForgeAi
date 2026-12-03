import React from 'react';
import { Search } from 'lucide-react';
import Panel from '../../ui/Panel.jsx';
import Field from '../../ui/Field.jsx';
import Input from '../../ui/Input.jsx';

// Filter chips (All / Saved / Liked) and search box for the Library catalog.
export default function LibraryToolbar({ filters, filter, onFilterChange, products, search, onSearchChange }) {
  return (
    <Panel className="p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Filter library">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={filter === f.id}
              onClick={() => onFilterChange(f.id)}
              className={`chip min-h-control px-3 py-1.5 text-xs ${filter === f.id ? 'chip-active' : ''}`}
            >
              {f.label}
              <span className="ml-1.5 font-mono text-xs text-ink-400">
                {f.id === 'all' ? products.length : products.filter((p) => p[f.id]).length}
              </span>
            </button>
          ))}
        </div>
      </div>

      <Field label="Search library" hideLabel>
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400 pointer-events-none" aria-hidden="true" />
          <Input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search by title or tag"
            className="pl-10 pr-4 h-11"
          />
        </div>
      </Field>
    </Panel>
  );
}
