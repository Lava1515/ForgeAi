// ErrorState: a page-sized "this did not load" box with the reason and an optional Retry button.
// Props: title (default "Could not load this"), message (the reason, plain words), onRetry (adds the Retry button), retrying (shows it busy), className.
//   <ErrorState message={error} onRetry={load} />
import React from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';
import Button from './Button.jsx';

export default function ErrorState({ title = 'Could not load this', message, onRetry, retrying = false, className = '' }) {
  return (
    <div role="alert" className={`ui-error-state flex flex-col items-center justify-center text-center gap-2 py-12 px-6 rounded-xl border border-dashed border-rose-500/30 bg-rose-500/5 ${className}`}>
      <AlertTriangle className="w-5 h-5 text-rose-400" aria-hidden="true" />
      <p className="text-sm font-medium text-ink-200">{title}</p>
      {message && <p className="text-sm text-rose-300 max-w-prose break-words">{message}</p>}
      {onRetry && <div className="mt-2"><Button size="sm" icon={RotateCw} loading={retrying} onClick={onRetry}>Retry</Button></div>}
    </div>
  );
}
