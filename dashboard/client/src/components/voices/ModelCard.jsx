// The "Active Model" card of the Voices page: model name, licence, the preferred voice and the collapsible sample script.
import React from 'react';
import { Copy, Check } from 'lucide-react';
import Panel from '../../ui/Panel.jsx';
import Badge from '../../ui/Badge.jsx';

const RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-400/70 rounded';

export default function ModelCard({ data, preferredVoice, showScript, scriptCopied, onCopyScript }) {
  return (
    <Panel className="bg-ink-900/60 border border-ink-800">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-ink-100 text-sm">Active Model</span>
            <Badge tone="accent">Apache-2.0</Badge>
            <Badge tone="neutral">Local CUDA</Badge>
          </div>
          <p className="text-xs font-mono text-ink-400 break-all">
            {data?.model || 'Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice'}
          </p>
          <p className="text-xs text-ink-400">
            Commercial monetization allowed. Recorded in{' '}
            <code className="text-ink-300">licenses/register.json</code>. No paid APIs or external network calls.
          </p>
        </div>
        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
          <div className="text-right">
            <span className="text-caption text-ink-400 uppercase tracking-wider block">Preferred Voice</span>
            <span className="text-xs font-mono font-medium text-ember-300 capitalize">{preferredVoice}</span>
          </div>
        </div>
      </div>

      {/* Collapsible Sample Script */}
      {showScript && data?.script && (
        <div className="mt-4 pt-4 border-t border-ink-800 space-y-2">
          <div className="flex items-center justify-between text-xs text-ink-400">
            <span className="font-medium text-ink-200">Standard Test Passage (20s Target)</span>
            <button
              type="button"
              onClick={onCopyScript}
              className={`inline-flex items-center gap-1 text-ink-400 hover:text-ember-300 transition-colors ${RING}`}
              title="Copy script"
            >
              {scriptCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>{scriptCopied ? 'Copied' : 'Copy script'}</span>
            </button>
          </div>
          <p className="text-xs text-ink-300 italic bg-ink-950/70 p-3 rounded-lg border border-ink-800/80 leading-relaxed font-serif">
            &ldquo;{data.script}&rdquo;
          </p>
        </div>
      )}
    </Panel>
  );
}
