// Textarea: a multi-line input that looks like Input.
// Props: size 'md' (default) | 'sm', invalid, mono, resizable (default true; false adds resize-none), rows (default 3), and every <textarea> prop.
// There is no 'lg': the h-11 `.input` look has a fixed height that a textarea must not have.
// Inside a <Field> it is wired like Input.
//   <Field label="Notes"><Textarea rows={4} value={v} onChange={...} /></Field>
import React, { forwardRef } from 'react';
import { controlClass } from './controls.js';
import { useFieldControl } from './Field.jsx';

const Textarea = forwardRef(function Textarea({ size = 'md', invalid, mono = false, resizable = true, rows = 3, className = '', ...rest }, ref) {
  const aria = useFieldControl({ ...rest, invalid });
  const extra = `${mono ? 'font-mono ' : ''}${resizable ? '' : 'resize-none '}${className}`;
  return <textarea ref={ref} rows={rows} {...rest} {...aria} className={controlClass(size === 'sm' ? 'sm' : 'md', extra)} />;
});

export default Textarea;
