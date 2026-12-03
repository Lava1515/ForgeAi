import React from 'react';
import { Radio, AlertTriangle, Check } from 'lucide-react';
import Panel from '../../ui/Panel.jsx';
import Button from '../../ui/Button.jsx';
import Badge from '../../ui/Badge.jsx';
import Field from '../../ui/Field.jsx';
import Select from '../../ui/Select.jsx';
import Skeleton from '../../ui/Skeleton.jsx';
import EmptyState from '../../ui/EmptyState.jsx';
import ErrorState from '../../ui/ErrorState.jsx';

export default function GrowthAbTests({
  abData,
  selectedAbChannel,
  onSelectAbChannel,
  onSaveAbChannel,
  savingAbChannel,
  activeChannel,
  boundAccountName,
  channelId,
  loading,
  error,
  retrying,
  onRetry,
}) {
  const candidates = Array.isArray(abData?.candidates) ? abData.candidates : [];
  const selectedCandidate = candidates.find((c) => c.id === selectedAbChannel) || null;
  const currentTargetId = abData?.growth_ab_channel || activeChannel?.growth_ab_channel || channelId;
  const currentTargetCandidate = candidates.find((c) => c.id === currentTargetId) || null;

  return (
    <Panel className="p-5 space-y-4 border-ink-800 bg-ink-950/80">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-ink-800/80 pb-3">
        <div className="flex items-center gap-2.5">
          <Radio className="w-5 h-5 text-ember-400 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-ink-50">Channel for title and thumbnail tests</h3>
            <p className="text-xs text-ink-400">
              The channel the growth tests run on. Defaults to the current channel.
            </p>
          </div>
        </div>
        {selectedCandidate && (
          <div className="flex items-center gap-2">
            {selectedCandidate.is_current ? (
              <Badge tone="accent">Default (Current Channel)</Badge>
            ) : selectedCandidate.eligible ? (
              <Badge tone="success">Eligible Target</Badge>
            ) : (
              <Badge tone="warn">Ineligible</Badge>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <div aria-busy="true" className="space-y-3 pt-1">
          <span className="sr-only">Loading A/B channel configuration...</span>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        </div>
      ) : error && !abData ? (
        <ErrorState
          title="Could not load A/B target channels"
          message={error}
          onRetry={onRetry}
          retrying={retrying}
        />
      ) : candidates.length === 0 ? (
        <EmptyState
          icon={Radio}
          title="No channels available"
          description="Add a channel in Channel Settings to configure title and thumbnail tests."
        />
      ) : (
        <div className="space-y-4 pt-1">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="min-w-0">
              <Field
                id="growth-ab-channel"
                label="Select A/B Target Channel"
                help="To target a different channel, that channel must have its YouTube Data API key saved and be connected via OAuth."
              >
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <Select
                    value={selectedAbChannel}
                    disabled={candidates.length === 0}
                    onChange={(e) => onSelectAbChannel(e.target.value)}
                    className="min-w-0 flex-1 !bg-ink-900"
                  >
                    {candidates.map((c) => {
                      const label = `${c.name}${c.is_current ? ' (Current - Default)' : ''}${!c.eligible && !c.is_current ? ` [Cannot select: ${c.reason}]` : ''}`;
                      return (
                        <option key={c.id} value={c.id} disabled={!c.eligible && !c.is_current}>
                          {label}
                        </option>
                      );
                    })}
                  </Select>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    className="shrink-0"
                    loading={savingAbChannel}
                    disabled={
                      candidates.length === 0 ||
                      selectedAbChannel === currentTargetId ||
                      (selectedCandidate && !selectedCandidate.eligible && !selectedCandidate.is_current)
                    }
                    onClick={onSaveAbChannel}
                    icon={Check}
                  >
                    {savingAbChannel ? 'Saving...' : 'Set Target'}
                  </Button>
                </div>
              </Field>
            </div>

            <div className="p-3.5 rounded-xl bg-ink-900/60 border border-ink-800/80 space-y-1.5 text-xs">
              <span className="text-caption font-mono uppercase tracking-wider text-ink-400 block">
                Active A/B Target
              </span>
              <p className="text-sm font-semibold text-ember-300 truncate">
                {currentTargetCandidate?.name || activeChannel?.name || 'Current Channel'}
              </p>
              <div className="text-caption space-y-0.5 text-ink-400">
                <p className="truncate">
                  Bound: {currentTargetCandidate?.bound_account?.channel || boundAccountName || 'Not connected'}
                </p>
                <p>
                  API Key: {currentTargetCandidate?.has_api_key ? 'Saved (Masked)' : 'Missing'}
                </p>
              </div>
            </div>
          </div>

          {selectedCandidate && !selectedCandidate.eligible && !selectedCandidate.is_current && (
            <div className="p-3 bg-warning-500/10 border border-warning-500/20 rounded-xl text-xs text-warning-300 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-warning-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <span className="font-semibold text-warning-200">Cannot target "{selectedCandidate.name}": </span>
                <span>{selectedCandidate.reason}. </span>
                <span className="text-warning-400 block mt-0.5">
                  Open Channel Settings from the sidebar to save its YouTube Data API Key and connect its YouTube account.
                </span>
              </div>
            </div>
          )}

          <div className="pt-2">
            <span className="text-xs font-semibold text-ink-300 block mb-2">
              Configured Channel A/B Readiness:
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {candidates.map((c) => {
                const isSelected = c.id === currentTargetId;
                const isCurrent = c.is_current;
                const canPick = c.eligible || isCurrent;
                return (
                  <div
                    key={c.id}
                    className={`p-3 rounded-xl border text-xs transition ${
                      isSelected
                        ? 'border-ember-500/50 bg-ember-500/10 shadow-sm'
                        : 'border-ink-800/70 bg-ink-950/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className="font-medium text-ink-100 truncate">{c.name}</span>
                      {isCurrent ? (
                        <span className="text-2xs font-mono text-ember-400 bg-ember-500/15 px-1.5 py-0.5 rounded">Default</span>
                      ) : c.eligible ? (
                        <span className="text-2xs font-mono text-success-400 bg-success-500/15 px-1.5 py-0.5 rounded">Ready</span>
                      ) : (
                        <span className="text-2xs font-mono text-danger-400 bg-danger-500/15 px-1.5 py-0.5 rounded">Missing</span>
                      )}
                    </div>
                    <div className="text-caption text-ink-400 space-y-0.5">
                      <p className="truncate">
                        Account: <span className={c.bound_account?.channel ? 'text-success-400' : 'text-ink-400'}>{c.bound_account?.channel || 'None'}</span>
                      </p>
                      <p>
                        Data API Key: <span className={c.has_api_key ? 'text-success-400' : 'text-danger-400'}>{c.has_api_key ? 'Saved' : 'Missing'}</span>
                      </p>
                    </div>
                    {!canPick && c.reason && (
                      <p className="text-2xs text-danger-400/90 mt-1.5 leading-tight italic border-t border-ink-800/60 pt-1">
                        {c.reason}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}
