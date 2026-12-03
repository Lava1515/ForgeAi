// Input: a text-like input (text, number, time, datetime-local, search ...) that looks like the hand-written ones.
// Props: size 'md' (default, dialog forms) | 'sm' (compact) | 'lg' (the h-11 `.input` look), invalid, mono (monospace text),
//        and every normal <input> prop (value, onChange, placeholder, type, ...). `ref` goes to the <input>.
// Inside a <Field> it gets its id, aria-describedby, aria-invalid and aria-required by itself.
//   <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
import React, { forwardRef } from 'react';
import { controlClass } from './controls.js';
import { useFieldControl } from './Field.jsx';

const Input = forwardRef(function Input({ size = 'md', invalid, mono = false, className = '', ...rest }, ref) {
  const aria = useFieldControl({ ...rest, invalid });
  return <input ref={ref} {...rest} {...aria} className={controlClass(size, `${mono ? 'font-mono ' : ''}${className}`)} />;
});

export default Input;
