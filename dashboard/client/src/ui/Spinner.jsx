// Spinner: a turning ring for "working" moments. Decorative unless you give it a label.
// Props: size 'sm' (14px) | 'md' (16px, default) | 'lg' (24px), label (text read out by screen readers; shows role="status"), className.
//   <Spinner label="Loading videos" />
import React from 'react';
import { Loader2 } from 'lucide-react';

const SIZES = { sm: 'h-3.5 w-3.5', md: 'h-4 w-4', lg: 'h-6 w-6' };

export default function Spinner({ size = 'md', label, className = '' }) {
  const icon = <Loader2 className={`animate-spin text-ember-400 ${SIZES[size] || SIZES.md} ${className}`} aria-hidden="true" />;
  return label ? <span role="status" className="inline-flex items-center">{icon}<span className="sr-only">{label}</span></span> : icon;
}
