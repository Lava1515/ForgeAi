// Toggle: an on/off switch (role="switch"). Controlled.
// Props: checked, onChange(nextChecked: boolean), label (visible text right of the switch), disabled,
//        aria-label (needed when there is no label), className.
//   <Toggle checked={enabled} onChange={setEnabled} label="Auto release" />
import React, { forwardRef, useId } from 'react';
import { useFieldControl, useFieldLabelId } from './Field.jsx';

const Toggle = forwardRef(function Toggle({ checked = false, onChange, label, disabled = false, invalid = false, className = '', ...rest }, ref) {
  const labelId = useId();
  const field = useFieldControl({ ...rest, invalid }); // inside a Field: its id, help and error text
  const fieldLabelId = useFieldLabelId();
  // Named by the Field's label and by its own label, in that order, so neither is lost.
  const labelledBy = [fieldLabelId, label ? labelId : null].filter(Boolean).join(' ') || undefined;
  return (
    <button
      ref={ref}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={`inline-flex items-center gap-2 rounded-lg text-xs text-ink-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-ink-900 disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      {...rest}
      {...field}
    >
      <span className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-150 ${checked ? 'border-ember-500 bg-ember-500' : 'border-ink-700 bg-ink-800'}`} aria-hidden="true">
        <span className={`absolute left-0.5 h-3.5 w-3.5 rounded-full transition-transform duration-150 ${checked ? 'translate-x-4 bg-ink-950' : 'translate-x-0 bg-ink-300'}`} />
      </span>
      {label && <span id={labelId}>{label}</span>}
    </button>
  );
});

export default Toggle;
