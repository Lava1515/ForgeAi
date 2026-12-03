import React from 'react';
import { BarChart2 } from 'lucide-react';
import Panel from '../../ui/Panel.jsx';
import Badge from '../../ui/Badge.jsx';
import Skeleton from '../../ui/Skeleton.jsx';
import EmptyState from '../../ui/EmptyState.jsx';
import ErrorState from '../../ui/ErrorState.jsx';
import { timeAgo } from '../../utils/format.js';
import { formatNumber, ageViews, stopRuleFor } from './growthFormat.js';

export default function GrowthOverTime({
  channelStats,
  loading,
  error,
  retrying,
  onRetry,
}) {
  const hasVideos = Array.isArray(channelStats?.videos) && channelStats.videos.length > 0;

  return (
    <Panel className="p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 border-b border-ink-800/80 pb-3">
        <div>
          <h3 className="text-sm font-semibold text-ink-50">Growth over time</h3>
          <p className="text-xs text-ink-400">Views recorded at the same video age and views gained in the latest 24 hours.</p>
        </div>
        <span className="text-caption text-ink-400">
          {channelStats?.scanned_at ? `Last scan ${timeAgo(channelStats.scanned_at)}` : 'Scan history unavailable'}
        </span>
      </div>

      {loading ? (
        <div aria-busy="true" className="space-y-3">
          <span className="sr-only">Loading growth over time telemetry...</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
          <Skeleton className="h-32 w-full" />
        </div>
      ) : error && !channelStats ? (
        <ErrorState
          title="Could not load channel scan data"
          message={error}
          onRetry={onRetry}
          retrying={retrying}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {['short', 'video'].map((format) => {
              const rule = stopRuleFor(channelStats?.scanned_at ? channelStats.videos || [] : null, format);
              const tone = rule.state === 'Stop rule reached' ? 'error' : rule.state === 'Stop rule not reached' ? 'success' : 'warn';
              return (
                <div key={format} className="p-3 rounded-xl bg-ink-900/50 border border-ink-800/80 flex items-start justify-between gap-3">
                  <div>
                    <span className="text-caption uppercase tracking-wider text-ink-400">
                      {format === 'short' ? 'Shorts' : 'Videos'} stop rule
                    </span>
                    <p className="text-xs text-ink-300 mt-1 tabular-nums">
                      {format !== 'short'
                        ? 'Pilot thresholds apply to Shorts only'
                        : rule.judged == null
                          ? 'No channel scan data'
                          : `${rule.judged}/20 videos with 7-day views`}
                      {rule.typical != null ? ` · median ${formatNumber(rule.typical)} · best ${formatNumber(rule.best)}` : ''}
                    </p>
                  </div>
                  <Badge tone={tone}>{rule.state}</Badge>
                </div>
              );
            })}
          </div>

          {hasVideos ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-xs">
                <thead>
                  <tr className="text-left text-2xs uppercase tracking-wider text-ink-400 border-b border-ink-800">
                    <th className="py-2 pr-3 font-medium">Video</th>
                    <th className="py-2 px-3 font-medium text-right">1 day</th>
                    <th className="py-2 px-3 font-medium text-right">2 days</th>
                    <th className="py-2 px-3 font-medium text-right">7 days</th>
                    <th className="py-2 px-3 font-medium text-right">Last 24 h</th>
                    <th className="py-2 px-3 font-medium text-right" title="Share of viewers who did not swipe away at the start (engaged views out of all views)">Stayed</th>
                    <th className="py-2 pl-3 font-medium text-right" title="Average share of the video that was watched">Watched</th>
                  </tr>
                </thead>
                <tbody>
                  {channelStats.videos.map((video) => (
                    <tr key={video.video_id} className="border-b border-ink-800/50 last:border-0">
                      <td className="py-2.5 pr-3 max-w-[320px]">
                        <a href={video.url} target="_blank" rel="noreferrer" className="text-ink-200 hover:text-ember-300 truncate block">
                          {video.title || video.video_id}
                        </a>
                        <span className="text-2xs text-ink-400">{video.format === 'short' ? 'Short' : 'Video'}</span>
                      </td>
                      {[1, 2, 7].map((days) => {
                        const value = ageViews(video, days);
                        return (
                          <td key={days} className="py-2.5 px-3 text-right font-mono tabular-nums text-ink-300">
                            {value == null ? <span className="text-ink-400">Unavailable</span> : formatNumber(value)}
                          </td>
                        );
                      })}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink-300">
                        {video.views_24h == null ? <span className="text-ink-400">Unavailable</span> : formatNumber(video.views_24h)}
                      </td>
                      {[video.stayed_percent, video.retention_percent].map((value, i) => (
                        <td key={i} className={`py-2.5 ${i ? 'pl-3' : 'px-3'} text-right font-mono tabular-nums text-ink-300`}>
                          {value == null ? <span className="text-ink-400">Not yet</span> : `${Math.round(value)}%`}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={BarChart2}
              className="py-6"
              title="Per-video growth data unavailable"
              description="Per-video growth data unavailable. Run a channel scan to start collecting snapshots."
            />
          )}

          <p className="text-2xs text-ink-400">
            Shorts stop rule: after 20 Shorts have 7-day data, it is reached when the median is below 300 views and none passed 10,000.
          </p>
        </>
      )}
    </Panel>
  );
}
