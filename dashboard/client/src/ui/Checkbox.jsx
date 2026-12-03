// Checkbox: a native checkbox with its label text, in the ember accent (or green with tone="success").
// Props: label (text or node, clickable), description (small text under the label), tone 'accent' (default) | 'success',
//        and every <input type="checkbox"> prop (checked, onChange, disabled, ...). For a checkbox with no visible label pass aria-label.
//   <Checkbox label="Auto-scroll" checked={on} onChange={(e) => setOn(e.target.checked)} />
import React, { forwardRef, useId } from 'react';
import { useFieldControl } from './Field.jsx';

const ACCENT = { accent: 'accent-ember-500', success: 'accent-emerald-500' };

const Checkbox = forwardRef(function Checkbox({ label, description, tone = 'accent', className = '', id, ...rest }, ref) {
  const autoId = useId();
  const aria = useFieldControl({ ...rest, id });
  const inputId = aria.id ?? `cb-${autoId}`;
  return (
    <div className={`flex items-start gap-2 ${className}`}>
      <input ref={ref} type="checkbox" {...rest} {...aria} id={inputId} className={`mt-0.5 h-4 w-4 shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${ACCENT[tone] || ACCENT.accent}`} />
      {(label || description) && (
        <label htmlFor={inputId} className="min-w-0 cursor-pointer select-none text-xs leading-snug text-ink-300">
          {label}
          {description && <span className="mt-0.5 block text-caption text-ink-400">{description}</span>}
        </label>
      )}
    </div>
  );
});

export default Checkbox;
