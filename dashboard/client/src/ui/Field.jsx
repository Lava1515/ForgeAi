// Field: a label, optional help text and error text around ONE control, with the ids and aria attributes wired.
// Props: label (text or node), help (text under the control), error (text; turns the control red and is read out),
//        required (shows a * and sets aria-required), id (optional; made up when missing; give the id HERE, not on the control:
//        inside a Field the control always takes the Field's id),
//        hideLabel (keeps the label for screen readers only), className, children (an Input, Select, Textarea, Checkbox or Toggle).
// The control reads its id, aria-describedby, aria-invalid and aria-required from here, so it needs no props of its own:
//   <Field label="Channel name" help="Shown in the sidebar" error={err}><Input value={v} onChange={...} /></Field>
// useFieldControl(props) is what Input, Select and Textarea call; use it when you build another control.
import React, { createContext, useContext, useId } from 'react';

const FieldContext = createContext(null);

// The id of the Field's own <label>, or undefined outside a Field (Toggle uses it to keep both names).
export const useFieldLabelId = () => useContext(FieldContext)?.labelId;

export function useFieldControl(props = {}) {
  const field = useContext(FieldContext);
  const describedBy = [props['aria-describedby'], field?.describedBy].filter(Boolean).join(' ') || undefined;
  return {
    id: field?.id ?? props.id, // inside a Field the Field's id wins, so its label always points at the control
    'aria-describedby': describedBy,
    'aria-invalid': props['aria-invalid'] ?? (props.invalid || field?.invalid ? true : undefined),
    'aria-required': props['aria-required'] ?? (field?.required ? true : undefined),
  };
}

export default function Field({ label, help, error, required = false, id, htmlFor, hideLabel = false, className = '', children }) {
  const autoId = useId();
  const controlId = htmlFor || id || `field-${autoId}`;
  const helpId = help ? `${controlId}-help` : null;
  const errorId = error ? `${controlId}-error` : null;
  const describedBy = [errorId, helpId].filter(Boolean).join(' ') || undefined;
  return (
    <FieldContext.Provider value={{ id: controlId, labelId: label ? `${controlId}-label` : undefined, describedBy, invalid: Boolean(error), required }}>
      <div className={`ui-field ${className}`}>
        {label && (
          <label id={`${controlId}-label`} htmlFor={controlId} className={hideLabel ? 'sr-only' : 'block text-xs font-medium text-ink-300 mb-1.5'}>
            {label}
            {required && <span aria-hidden="true" className="ml-0.5 text-danger-400">*</span>}
            {required && <span className="sr-only"> (required)</span>}
          </label>
        )}
        {children}
        {help && <p id={helpId} className="mt-1.5 text-caption leading-snug text-ink-400">{help}</p>}
        {error && <p id={errorId} role="alert" className="mt-1.5 text-caption leading-snug text-danger-300">{error}</p>}
      </div>
    </FieldContext.Provider>
  );
}
