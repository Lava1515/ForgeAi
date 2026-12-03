// Button: the one button. Looks like the .btn classes the pages use today.
// Props: variant 'primary' | 'secondary' (default) | 'ghost' | 'danger'; size 'sm' | 'md' (default) ('lg' is kept for old callers);
//        icon (a lucide component or an element, shown left), iconRight (same, shown right),
//        loading (shows a spinner, disables the button and keeps its width), type (default "button"),
//        className, and every <button> prop (onClick, disabled, aria-*, ...). `ref` goes to the <button>.
//   <Button variant="primary" icon={Play} loading={busy} onClick={start}>Make a short</Button>
import React, { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';

// Focus ring on every variant (keyboard only); pressed feedback is the 1px push in .btn plus a darker fill.
const RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-ink-900';
const VARIANTS = {
  primary: `btn-ember border-transparent active:bg-ember-600 ${RING}`,
  secondary: `btn-secondary active:bg-ink-850 ${RING}`,
  ghost: `border-transparent bg-transparent text-ink-400 hover:text-ink-100 hover:bg-ink-850 active:bg-ink-800 ${RING}`,
  danger: `btn-danger active:bg-rose-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-ink-900`,
};
const SIZES = { sm: '!h-8 !px-3', md: '', lg: '!h-11 !px-5 !text-sm !rounded-xl' };

const renderIcon = (Icon) => (React.isValidElement(Icon) ? Icon : <Icon className="w-3.5 h-3.5" aria-hidden="true" />);
const SPINNER_TONE = { primary: 'text-ember-200', secondary: 'text-ink-300', ghost: 'text-ink-300', danger: 'text-rose-300' };
// Label hidden but still taking its room: text goes transparent, child elements invisible, the spinner stays.
const HIDE_LABEL = '!text-transparent [&>*:not(.ui-btn-spinner)]:invisible';

const Button = forwardRef(function Button({ variant = 'secondary', size = 'md', loading = false, icon, iconRight, type = 'button', disabled, className = '', children, ...rest }, ref) {
  const spinner = <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />;
  // With an icon the spinner takes its place. Without one it sits on top of the hidden label, so the width does not change.
  const overlay = loading && !icon && !iconRight;
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`btn relative ${VARIANTS[variant] || VARIANTS.secondary} ${SIZES[size] || ''} ${overlay ? HIDE_LABEL : ''} ${className}`}
      {...rest}
    >
      {overlay && <span className={`ui-btn-spinner absolute inset-0 flex items-center justify-center ${SPINNER_TONE[variant] || SPINNER_TONE.secondary}`}>{spinner}</span>}
      {loading && icon ? spinner : icon && renderIcon(icon)}
      {children}
      {loading && !icon && iconRight ? spinner : iconRight && renderIcon(iconRight)}
    </button>
  );
});

export default Button;
