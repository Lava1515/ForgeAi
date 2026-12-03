// Select: the browser's own <select>, styled like Input (so it stays keyboard and screen-reader friendly).
// Props: size 'md' | 'sm' | 'lg', invalid, options (optional [{ value, label, disabled }] or ['a', 'b']; or pass <option> children),
//        and every <select> prop (value, onChange, disabled, ...).
// Inside a <Field> it is wired like Input.
//   <Select value={route} onChange={(e) => setRoute(e.target.value)} options={routes} aria-label="Route" />
import React, { forwardRef } from 'react';
import { controlClass } from './controls.js';
import { useFieldControl } from './Field.jsx';

const Select = forwardRef(function Select({ size = 'md', invalid, options, className = '', children, ...rest }, ref) {
  const aria = useFieldControl({ ...rest, invalid });
  return (
    <select ref={ref} {...rest} {...aria} className={controlClass(size, `cursor-pointer ${className}`)}>
      {options
        ? options.map((o) => {
          const opt = typeof o === 'object' ? o : { value: o, label: o };
          return <option key={opt.value} value={opt.value} disabled={opt.disabled}>{opt.label}</option>;
        })
        : children}
    </select>
  );
});

export default Select;
