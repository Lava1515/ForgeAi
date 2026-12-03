import React from 'react';
import { Target, Edit3, Sparkles, Check } from 'lucide-react';
import Panel from '../../ui/Panel.jsx';
import Button from '../../ui/Button.jsx';
import Field from '../../ui/Field.jsx';
import Input from '../../ui/Input.jsx';
import Textarea from '../../ui/Textarea.jsx';
import Skeleton from '../../ui/Skeleton.jsx';
import EmptyState from '../../ui/EmptyState.jsx';
import ErrorState from '../../ui/ErrorState.jsx';

export default function GrowthStrategy({
  strategy,
  editingStrategy,
  onStartEdit,
  onCancelEdit,
  editPillar,
  onChangePillar,
  editCadence,
  onChangeCadence,
  editPositioning,
  onChangePositioning,
  onSaveStrategy,
  savingStrategy,
  onGenerateStrategy,
  generatingStrategy,
  loading,
  error,
  retrying,
  onRetry,
}) {
  return (
    <Panel className="p-5 space-y-4 border-ember-500/20 bg-ink-950/80">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-ink-800/80 pb-3">
        <div className="flex items-center gap-2.5">
          <Target className="w-5 h-5 text-ember-400 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-ink-50">Channel Content Strategy &amp; Pillar</h3>
            <p className="text-xs text-ink-400">
              Picks one focused content pillar and upload cadence to feed AutoPilot topic picking.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {strategy && !editingStrategy && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onStartEdit}
              icon={Edit3}
            >
              Edit Strategy
            </Button>
          )}
          <Button
            type="button"
            variant={strategy ? 'secondary' : 'primary'}
            size="sm"
            loading={generatingStrategy}
            onClick={onGenerateStrategy}
            icon={Sparkles}
          >
            {generatingStrategy ? 'Analyzing Strategy...' : strategy ? 'Regenerate AI Strategy' : 'Generate Strategy'}
          </Button>
        </div>
      </div>

      {loading ? (
        <div aria-busy="true" className="space-y-3 pt-1">
          <span className="sr-only">Loading content strategy...</span>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Skeleton className="h-24 md:col-span-2" />
            <Skeleton className="h-24" />
          </div>
        </div>
      ) : error && !strategy && !editingStrategy ? (
        <ErrorState
          title="Could not load content strategy"
          message={error}
          onRetry={onRetry}
          retrying={retrying}
        />
      ) : editingStrategy ? (
        <form onSubmit={onSaveStrategy} className="space-y-4 pt-2">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field
              id="growth-edit-pillar"
              label="Content Pillar"
              required
              help="Primary thematic focus for all upcoming Shorts."
            >
              <Input
                type="text"
                value={editPillar}
                onChange={(e) => onChangePillar(e.target.value)}
                placeholder="e.g. Everyday Mechanism Forensics & 3D Cutaways"
                required
              />
            </Field>

            <Field
              id="growth-edit-cadence"
              label="Upload Cadence"
              help="Target publication frequency matched to channel size tier."
            >
              <Input
                type="text"
                value={editCadence}
                onChange={(e) => onChangeCadence(e.target.value)}
                placeholder="e.g. 1 short per day"
              />
            </Field>
          </div>

          <Field id="growth-edit-positioning" label="Positioning Statement / Angle">
            <Textarea
              value={editPositioning}
              onChange={(e) => onChangePositioning(e.target.value)}
              rows={2}
              resizable={false}
              placeholder="What differentiates this channel from competitors and what outcome viewers get..."
            />
          </Field>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onCancelEdit}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={savingStrategy}
              icon={Check}
            >
              {savingStrategy ? 'Saving...' : 'Save Strategy'}
            </Button>
          </div>
        </form>
      ) : strategy ? (
        <div className="space-y-4 pt-1">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-ink-900/60 border border-ink-800/80 md:col-span-2">
              <span className="text-caption font-mono uppercase tracking-wider text-ink-400 block mb-1">
                Active Content Pillar
              </span>
              <p className="text-base font-semibold text-ember-300">
                {strategy.content_pillar || 'Not Defined'}
              </p>
              {strategy.positioning && (
                <p className="text-xs text-ink-300 mt-2 leading-relaxed italic border-l-2 border-ember-500/40 pl-2.5">
                  "{strategy.positioning}"
                </p>
              )}
            </div>

            <div className="p-4 rounded-xl bg-ink-900/60 border border-ink-800/80 space-y-2">
              <span className="text-caption font-mono uppercase tracking-wider text-ink-400 block">
                Recommended Cadence
              </span>
              <p className="text-lg font-bold font-mono text-ink-100">
                {strategy.upload_cadence || '1 short per day'}
              </p>
              {strategy.cadence_details && (
                <p className="text-caption text-ink-400 leading-normal">
                  {strategy.cadence_details}
                </p>
              )}
            </div>
          </div>

          {Array.isArray(strategy.content_pillars) && strategy.content_pillars.length > 1 && (
            <div className="pt-2">
              <span className="text-xs font-semibold text-ink-300 block mb-2">Supporting Pillars &amp; Sub-Themes:</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                {strategy.content_pillars.map((p, idx) => (
                  <div key={idx} className="p-3 rounded-lg bg-ink-900/40 border border-ink-800/60 text-xs">
                    <span className="font-medium text-ink-200 block">{p.name}</span>
                    {p.description && <span className="text-caption text-ink-400 mt-0.5 block">{p.description}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <EmptyState
          icon={Target}
          title="No strategy stored yet"
          description="No strategy is stored for this channel yet. Generate an AI content pillar and upload cadence based on channel profile intelligence."
        />
      )}
    </Panel>
  );
}
