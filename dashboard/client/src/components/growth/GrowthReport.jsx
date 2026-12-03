import React from 'react';
import { TrendingUp, Compass, Zap, Sparkles, Award } from 'lucide-react';
import Panel from '../../ui/Panel.jsx';
import Button from '../../ui/Button.jsx';
import Badge from '../../ui/Badge.jsx';
import StatTile from '../../ui/StatTile.jsx';
import Skeleton from '../../ui/Skeleton.jsx';
import EmptyState from '../../ui/EmptyState.jsx';
import ErrorState from '../../ui/ErrorState.jsx';
import GrowthOverTime from './GrowthOverTime.jsx';
import { formatNumber, scoreTone, impactTone } from './growthFormat.js';

export default function GrowthReport({
  report,
  channelStats,
  refreshing,
  onRefreshReport,
  loadingReport,
  reportError,
  retryingReport,
  onRetryReport,
  loadingChannelStats,
  channelStatsError,
  retryingChannelStats,
  onRetryChannelStats,
}) {
  const isEmpty = !report || report.empty;

  return (
    <>
      <GrowthOverTime
        channelStats={channelStats}
        loading={loadingChannelStats}
        error={channelStatsError}
        retrying={retryingChannelStats}
        onRetry={onRetryChannelStats}
      />

      {loadingReport ? (
        <div aria-busy="true" className="space-y-4">
          <span className="sr-only">Loading growth report...</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="h-20 w-full" />
            ))}
          </div>
          <Skeleton className="h-44 w-full" />
        </div>
      ) : reportError && !report ? (
        <Panel className="p-8">
          <ErrorState
            title="Could not load growth report"
            message={reportError}
            onRetry={onRetryReport}
            retrying={retryingReport}
          />
        </Panel>
      ) : isEmpty ? (
        <Panel className="p-8">
          <EmptyState
            icon={TrendingUp}
            title={report?.reason === 'no_scan_data' ? 'No Channel Scan Found' : 'No Growth Report Generated Yet'}
            description={
              report?.message ||
              'A channel scan provides the baseline views, velocity, and theme performance required to run the Growth audit. Run a channel scan or click Refresh Report.'
            }
            action={
              <Button
                variant="primary"
                size="sm"
                loading={refreshing}
                onClick={() => onRefreshReport(true)}
                icon={Sparkles}
              >
                {refreshing ? 'Analyzing Channel...' : 'Generate Growth Report'}
              </Button>
            }
          />
        </Panel>
      ) : (
        <>
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="label">Baseline numbers</span>
              <span className="text-caption font-mono text-ink-400">
                Settled comparison cohort
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              <StatTile
                label="Baseline Shorts"
                value={report.baseline?.shorts_count ?? '-'}
                hint="Analyzed video volume"
              />
              <StatTile
                label="Total Views"
                value={formatNumber(report.baseline?.total_views)}
                hint="Audience reach pool"
                accent
              />
              <StatTile
                label="Subscribers"
                value={report.baseline?.subscribers ?? '-'}
                hint="Channel subscriber base"
              />
              <StatTile
                label="Median Velocity"
                value={`${report.baseline?.median_views_per_hour ?? 0}/h`}
                hint="Views/hr benchmark"
              />
            </div>
          </div>

          {report.scores && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Panel className="p-5 md:col-span-2 space-y-4">
                <div className="flex items-center justify-between border-b border-ink-800/80 pb-2">
                  <div className="flex items-center gap-2">
                    <Award className="w-4 h-4 text-ember-400" aria-hidden="true" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-ink-200">
                      Channel Audit Scorecard
                    </span>
                  </div>
                  <Badge tone={scoreTone(report.scores.overall)}>
                    Overall: {report.scores.overall}
                  </Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 pt-1">
                  <div className="p-3 rounded-lg bg-ink-950/60 border border-ink-800/70">
                    <span className="text-caption text-ink-400 block font-medium">Technical SEO</span>
                    <span className="text-xl font-bold font-mono tabular-nums text-ink-100 mt-0.5 block">
                      {report.scores.seo || 'B'}
                    </span>
                    <span className="text-2xs text-ink-400 block mt-1">Title &amp; Tag coverage</span>
                  </div>
                  <div className="p-3 rounded-lg bg-ink-950/60 border border-ink-800/70">
                    <span className="text-caption text-ink-400 block font-medium">Performance</span>
                    <span className="text-xl font-bold font-mono tabular-nums text-ink-100 mt-0.5 block">
                      {report.scores.performance || 'B'}
                    </span>
                    <span className="text-2xs text-ink-400 block mt-1">Velocity &amp; reach</span>
                  </div>
                  <div className="p-3 rounded-lg bg-ink-950/60 border border-ink-800/70">
                    <span className="text-caption text-ink-400 block font-medium">Content Strategy</span>
                    <span className="text-xl font-bold font-mono tabular-nums text-ink-100 mt-0.5 block">
                      {report.scores.strategy || 'B'}
                    </span>
                    <span className="text-2xs text-ink-400 block mt-1">Pillar &amp; theme fit</span>
                  </div>
                  <div className="p-3 rounded-lg bg-ink-950/60 border border-ink-800/70">
                    <span className="text-caption text-ink-400 block font-medium">Monetization</span>
                    <span className="text-xl font-bold font-mono tabular-nums text-ink-100 mt-0.5 block">
                      {report.scores.monetization || 'C'}
                    </span>
                    <span className="text-2xs text-ink-400 block mt-1">YPP readiness</span>
                  </div>
                </div>
              </Panel>

              <Panel className="p-5 flex flex-col justify-between border-ember-500/20 bg-ink-900/90">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-ember-400">
                    <Compass className="w-4 h-4" aria-hidden="true" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-ember-300">
                      Suggested Next Step
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-ink-50 pt-1">
                    {report.next_subskill?.label || 'Hook & Retention Optimization'}
                  </h3>
                  <p className="text-xs text-ink-400 leading-relaxed">
                    {report.next_subskill?.reason ||
                      'Prioritize the first 3 seconds of each short to elevate audience retention beyond 70%.'}
                  </p>
                </div>
                <div className="pt-4 border-t border-ink-800/80 flex items-center justify-between">
                  <Badge tone="accent">
                    Skill: {report.next_subskill?.id || 'hook'}
                  </Badge>
                  <span className="text-caption text-ink-400 font-mono">Automated advice</span>
                </div>
              </Panel>
            </div>
          )}

          <Panel className="p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-ink-800/80 pb-2">
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-ember-400" aria-hidden="true" />
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-200">
                  Top Priority Recommendations
                </span>
              </div>
              <span className="text-caption font-mono tabular-nums text-ink-400">
                {report.top_actions?.length || 0} actionable items
              </span>
            </div>

            <div className="space-y-2.5">
              {Array.isArray(report.top_actions) && report.top_actions.length > 0 ? (
                report.top_actions.map((act, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-ink-950/60 border border-ink-800 hover:border-ink-700 transition"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="flex items-center justify-center w-5 h-5 rounded-full bg-ink-800 text-caption font-mono tabular-nums text-ink-300 shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-ink-100">
                          {act.action}
                        </p>
                        {act.details && (
                          <p className="text-caption text-ink-400 mt-0.5 leading-relaxed">
                            {act.details}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      {act.category && (
                        <span className="text-2xs uppercase font-mono text-ink-400 px-1.5 py-0.5 rounded bg-ink-900 border border-ink-800">
                          {act.category}
                        </span>
                      )}
                      <Badge tone={impactTone(act.impact)}>
                        {act.impact || 'High'} Impact
                      </Badge>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-xs text-ink-400 py-3">No actions reported.</p>
              )}
            </div>
          </Panel>

          {report.channel_data_summary?.best && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Panel className="p-4 space-y-2">
                <span className="label">Leading Themes</span>
                <ol className="space-y-1.5 text-xs text-ink-300">
                  {report.channel_data_summary.best.themes?.slice(0, 4).map((t, i) => (
                    <li key={i} className="flex justify-between gap-2">
                      <span className="truncate">{t.name || '-'}</span>
                      <span className="font-mono tabular-nums text-ember-400 shrink-0">{t.views_per_hour}/h</span>
                    </li>
                  )) || <li className="text-ink-400">None detected</li>}
                </ol>
              </Panel>
              <Panel className="p-4 space-y-2">
                <span className="label">Winning Voices</span>
                <ol className="space-y-1.5 text-xs text-ink-300">
                  {report.channel_data_summary.best.voices?.slice(0, 4).map((v, i) => (
                    <li key={i} className="flex justify-between gap-2">
                      <span className="truncate">{v.name || '-'}</span>
                      <span className="font-mono tabular-nums text-ember-400 shrink-0">{v.views_per_hour}/h</span>
                    </li>
                  )) || <li className="text-ink-400">None detected</li>}
                </ol>
              </Panel>
              <Panel className="p-4 space-y-2">
                <span className="label">Winning Styles</span>
                <ol className="space-y-1.5 text-xs text-ink-300">
                  {report.channel_data_summary.best.styles?.slice(0, 4).map((s, i) => (
                    <li key={i} className="flex justify-between gap-2">
                      <span className="truncate">{s.name || s.style || '-'}</span>
                      <span className="font-mono tabular-nums text-ember-400 shrink-0">{s.views_per_hour}/h</span>
                    </li>
                  )) || <li className="text-ink-400">None detected</li>}
                </ol>
              </Panel>
            </div>
          )}
        </>
      )}
    </>
  );
}
