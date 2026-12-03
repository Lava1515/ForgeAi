// IconButton: a square button with only an icon. It MUST have an aria-label (it is also used as the hover tooltip).
// Props: icon (a lucide component or an element), aria-label (required), variant 'ghost' (default) | 'secondary' | 'danger',
//        size 'sm' (32px) | 'md' (36px, default), loading, and every <button> prop. `ref` goes to the <button>.
//   <IconButton icon={X} aria-label="Close dialog" onClick={onClose} />
import React, { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';

const RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-400/70';
const VARIANTS = {
  ghost: `text-ink-400 hover:text-ink-100 hover:bg-ink-800 active:bg-ink-750 ${RING}`,
  secondary: `border border-ink-700 bg-ink-900 text-ink-300 hover:border-ink-600 hover:text-ink-50 active:bg-ink-850 ${RING}`,
  danger: 'text-rose-300 hover:bg-rose-500/15 active:bg-rose-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/60',
};
const SIZES = { sm: 'h-8 w-8', md: 'h-9 w-9' };

const IconButton = forwardRef(function IconButton({ icon: Icon, variant = 'ghost', size = 'md', loading = false, type = 'button', disabled, className = '', title, ...rest }, ref) {
  if (import.meta.env?.DEV && !rest['aria-label'] && !rest['aria-labelledby']) console.error('IconButton needs an aria-label');
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      title={title ?? rest['aria-label']}
      className={`inline-flex shrink-0 items-center justify-center rounded-lg transition-[background-color,border-color,color,transform] duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:translate-y-0 ${VARIANTS[variant] || VARIANTS.ghost} ${SIZES[size] || SIZES.md} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : Icon && (React.isValidElement(Icon) ? Icon : <Icon className="h-4 w-4" aria-hidden="true" />)}
    </button>
  );
});

export default IconButton;
