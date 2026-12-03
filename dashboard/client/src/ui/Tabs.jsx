// Tabs: the section switch (Library: Videos | Scheduled, Insights, Voices). Looks like SectionHost in components/Library.jsx.
// Props: tabs [{ id, label, icon?, count? }], value (the active id), onChange(id), label (accessible name of the group),
//        variant 'segmented' (default, the boxed switch) | 'underline' (the tab strip inside ChannelModal),
//        idPrefix (give the SAME idPrefix to Tabs and to each TabPanel to link them for screen readers; without it the
//        tabs still work but are not linked to a panel), className.
// Keyboard: Left/Right (and Up/Down) move to the neighbour, Home/End jump to the ends; only the active tab is in the Tab order.
//   <Tabs label="Library section" tabs={sections} value={section} onChange={setSection} idPrefix="lib" />
//   <TabPanel idPrefix="lib" id="products" active={section === 'products'}>...</TabPanel>
import React, { useId, useRef } from 'react';

const WRAP = {
  segmented: 'inline-flex flex-wrap gap-1 p-1 rounded-xl bg-ink-950 border border-ink-800',
  underline: 'flex items-center gap-4 border-b border-ink-800',
};

const tabId = (prefix, id) => `${prefix}-tab-${id}`;
const panelId = (prefix, id) => `${prefix}-panel-${id}`;

export default function Tabs({ tabs = [], value, onChange, label, variant = 'segmented', idPrefix, className = '' }) {
  const auto = useId();
  const prefix = idPrefix || auto;
  const hasActive = tabs.some((t) => t.id === value); // with no active tab the first one stays reachable by keyboard
  const listRef = useRef(null);

  const move = (e, index) => {
    const last = tabs.length - 1;
    let next = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = index === last ? 0 : index + 1;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = index === 0 ? last : index - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = last;
    if (next == null) return;
    e.preventDefault();
    onChange?.(tabs[next].id);
    listRef.current?.querySelector(`[data-tab-index="${next}"]`)?.focus();
  };

  return (
    <div ref={listRef} role="tablist" aria-label={label} className={`${WRAP[variant] || WRAP.segmented} ${className}`}>
      {tabs.map((t, i) => {
        const active = t.id === value;
        const Icon = t.icon;
        const look = variant === 'underline'
          ? `py-3 text-xs font-semibold flex items-center gap-2 border-b-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-400/70 ${active ? 'border-ember-500 text-ember-400' : 'border-transparent text-ink-400 hover:text-ink-200'}`
          : `chip min-h-control px-3 py-1.5 text-xs ${active ? 'chip-active' : ''}`;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={tabId(prefix, t.id)}
            aria-selected={active}
            aria-controls={idPrefix ? panelId(prefix, t.id) : undefined}
            tabIndex={active || (!hasActive && i === 0) ? 0 : -1}
            data-tab-index={i}
            onClick={() => onChange?.(t.id)}
            onKeyDown={(e) => move(e, i)}
            className={look}
          >
            {Icon && <Icon className="w-3.5 h-3.5" aria-hidden="true" />}
            {t.label}
            {t.count != null && <span className="ml-1.5 font-mono text-xs text-ink-400">{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

// The content of one tab. Mounted only while active unless keepMounted (then it is hidden instead).
export function TabPanel({ idPrefix, id, active, keepMounted = false, className = '', children }) {
  if (!active && !keepMounted) return null;
  return (
    <div role="tabpanel" id={idPrefix ? panelId(idPrefix, id) : undefined} aria-labelledby={idPrefix ? tabId(idPrefix, id) : undefined} hidden={!active} className={className}>
      {children}
    </div>
  );
}
