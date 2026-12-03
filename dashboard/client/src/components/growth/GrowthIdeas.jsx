import React from 'react';
import { Lightbulb, RefreshCw, Sparkles } from 'lucide-react';
import Panel from '../../ui/Panel.jsx';
import Button from '../../ui/Button.jsx';
import Badge from '../../ui/Badge.jsx';
import Skeleton from '../../ui/Skeleton.jsx';
import EmptyState from '../../ui/EmptyState.jsx';
import ErrorState from '../../ui/ErrorState.jsx';

export default function GrowthIdeas({
  ideas,
  generatingIdeas,
  onGenerateIdeas,
  loading,
  error,
  retrying,
  onRetry,
}) {
  const hasIdeas = Array.isArray(ideas) && ideas.length > 0;

  return (
    <Panel className="p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-ink-800/80 pb-3">
        <div className="flex items-center gap-2.5">
          <Lightbulb className="w-5 h-5 text-ember-400 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-ink-50">Topic Ideas Feeding AutoPilot</h3>
            <p className="text-xs text-ink-400">
              Pillar-focused concepts and competitor gap discoveries. Off-pillar topics rank below on-pillar ideas.
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          loading={generatingIdeas}
          onClick={onGenerateIdeas}
          icon={RefreshCw}
        >
          {generatingIdeas ? 'Researching Ideas...' : 'Generate Fresh Ideas'}
        </Button>
      </div>

      {loading ? (
        <div aria-busy="true" className="space-y-2.5">
          <span className="sr-only">Loading topic ideas...</span>
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : error && !hasIdeas ? (
        <ErrorState
          title="Could not load topic ideas"
          message={error}
          onRetry={onRetry}
          retrying={retrying}
        />
      ) : hasIdeas ? (
        <div className="space-y-2.5">
          {ideas.map((item, idx) => (
            <div
              key={idx}
              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border transition ${
                item.on_pillar
                  ? 'bg-ink-950/70 border-ember-500/30 hover:border-ember-500/50'
                  : 'bg-ink-950/40 border-ink-800/60 hover:border-ink-800 text-ink-400'
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <span
                  className={`flex items-center justify-center w-6 h-6 rounded-full text-xs font-mono tabular-nums shrink-0 mt-0.5 ${
                    item.on_pillar ? 'bg-ember-500/20 text-ember-300 font-bold' : 'bg-ink-800 text-ink-400'
                  }`}
                >
                  {item.rank || idx + 1}
                </span>
                <div className="min-w-0">
                  <p className={`text-xs font-semibold ${item.on_pillar ? 'text-ink-50' : 'text-ink-300'}`}>
                    {item.topic || item.theme}
                  </p>
                  {item.reason && (
                    <p className="text-caption text-ink-400 mt-1 leading-relaxed">
                      {item.reason}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                <Badge tone={item.on_pillar ? 'accent' : 'neutral'}>
                  {item.on_pillar ? 'ON-PILLAR' : 'OFF-PILLAR'}
                </Badge>
                {item.score != null && (
                  <span className="text-caption font-mono tabular-nums text-ink-400 px-2 py-0.5 rounded bg-ink-900 border border-ink-800">
                    Score: {item.score}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Lightbulb}
          title="No topic ideas yet"
          description='No ranked ideas have been generated yet. Click "Generate Fresh Ideas" to run ideate and competitor gap discovery.'
          action={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={generatingIdeas}
              onClick={onGenerateIdeas}
              icon={Sparkles}
            >
              {generatingIdeas ? 'Running Gap Analysis...' : 'Discover Topic Ideas'}
            </Button>
          }
        />
      )}
    </Panel>
  );
}
