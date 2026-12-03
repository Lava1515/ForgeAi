import React from 'react';
import { Terminal, ArrowDown } from 'lucide-react';
import Button from '../../ui/Button.jsx';
import Checkbox from '../../ui/Checkbox.jsx';
import EmptyState from '../../ui/EmptyState.jsx';

function getSourceBadge(source = 'SYS') {
  const s = source.toUpperCase();
  switch (s) {
    case 'GEMINI':
      return 'bg-ink-800 text-ink-200 border-ink-700';
    case 'TTS':
      return 'bg-success-500/10 text-success-400 border-success-500/30';
    case 'ERROR':
      return 'bg-danger-500/10 text-danger-400 border-danger-500/30';
    case 'STAGE':
      return 'bg-ink-800 text-ink-100 border-ink-700';
    default:
      return 'bg-ink-800 text-ink-400 border-ink-700/50';
  }
}

export default function LoggerStream({
  scrollRef,
  onScroll,
  filteredLogs,
  selectedTaskId,
  hasActiveFilters,
  onResetFilters,
  autoScroll,
  onAutoScrollChange,
  showDebug,
  onShowDebugChange,
  isScrolledUp,
  onScrollToBottom,
}) {
  return (
    <>
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="flex-1 min-h-0 p-3 sm:p-4 font-mono text-xs overflow-y-auto space-y-1.5 select-text bg-ink-950"
      >
        {filteredLogs.length === 0 ? (
          <EmptyState
            icon={Terminal}
            title="No logs yet"
            description={
              hasActiveFilters
                ? 'Nothing matches these filters.'
                : 'Start a Make a short job or run a channel action and server logs stream in here.'
            }
            action={
              hasActiveFilters ? (
                <Button size="sm" variant="secondary" onClick={onResetFilters}>
                  Reset all filters
                </Button>
              ) : null
            }
            className="h-full !border-0"
          />
        ) : (
          filteredLogs.map((log, idx) => {
            const timeStr = log.timestamp
              ? new Date(log.timestamp).toLocaleTimeString()
              : new Date().toLocaleTimeString();

            return (
              <div
                key={log.id || idx}
                className="flex flex-wrap items-start gap-x-2 gap-y-1 leading-relaxed hover:bg-ink-900/60 px-2 py-1 rounded transition group border border-transparent hover:border-ink-800/40"
              >
                <span className="text-ink-400 text-caption shrink-0 font-mono select-none pt-0.5">
                  {timeStr}
                </span>

                {selectedTaskId === 'all' && log.taskTitle && (
                  <span
                    title={`Task: ${log.taskTitle}`}
                    className="text-micro max-w-[85px] truncate text-ink-400 bg-ink-900/80 px-1.5 py-0.5 rounded border border-ink-800 shrink-0 font-mono"
                  >
                    {log.taskTitle}
                  </span>
                )}

                {/* Python logger names (qwen_tts.core.models...) are long; show the last segment */}
                <span
                  title={log.source || 'SYS'}
                  className={`text-2xs uppercase font-semibold px-1.5 py-0.5 rounded border shrink-0 max-w-[110px] truncate font-mono ${getSourceBadge(log.source)}`}
                >
                  {(log.source || 'SYS').split('.').pop()}
                </span>

                {/* Below 14rem of room the message wraps under the badges at full width */}
                <span
                  className={`[overflow-wrap:anywhere] whitespace-pre-wrap flex-1 min-w-[14rem] ${
                    log.source === 'ERROR' || log.level === 'error'
                      ? 'text-danger-300'
                      : log.level === 'warn'
                        ? 'text-warning-300'
                        : log.level === 'debug'
                          ? 'text-ink-400'
                          : log.source === 'STAGE'
                            ? 'text-ink-50 font-medium'
                            : 'text-ink-200'
                  }`}
                >
                  {log.message}
                </span>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Bar */}
      <div className="px-4 sm:px-5 py-2.5 bg-ink-900/80 border-t border-ink-800/80 flex items-center justify-between shrink-0 text-xs font-mono text-ink-400">
        <Checkbox
          label="Auto-scroll"
          checked={autoScroll}
          onChange={(e) => onAutoScrollChange(e.target.checked)}
          className="items-center [&>input]:mt-0 [&>label]:text-caption [&>label]:text-ink-400"
        />

        <Checkbox
          label="Debug logs"
          title="Also show debug lines: prompts, ffmpeg commands, per-sentence TTS detail"
          checked={showDebug}
          onChange={(e) => onShowDebugChange(e.target.checked)}
          className="items-center [&>input]:mt-0 [&>label]:text-caption [&>label]:text-ink-400"
        />

        {isScrolledUp && (
          <Button
            size="sm"
            variant="secondary"
            icon={<ArrowDown className="w-3 h-3" aria-hidden="true" />}
            onClick={onScrollToBottom}
            className="!h-6 !px-2 !bg-ember-500/10 hover:!bg-ember-500/20 !text-ember-300 !border-ember-500/30 !text-caption"
          >
            To bottom
          </Button>
        )}
      </div>
    </>
  );
}
