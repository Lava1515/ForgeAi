import React from 'react';
import {
  Terminal,
  X,
  Copy,
  Check,
  Trash2,
  Search,
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
} from 'lucide-react';
import IconButton from '../../ui/IconButton.jsx';
import Input from '../../ui/Input.jsx';
import Select from '../../ui/Select.jsx';

export const SOURCE_FILTERS = ['ALL', 'GEMINI', 'TTS', 'WARN/ERR'];

function getStatusIcon(status) {
  switch (status) {
    case 'running':
      return <RefreshCw className="w-3 h-3 text-ember-400 animate-spin" aria-hidden="true" />;
    case 'completed':
      return <CheckCircle2 className="w-3 h-3 text-success-400" aria-hidden="true" />;
    case 'failed':
      return <AlertCircle className="w-3 h-3 text-danger-400" aria-hidden="true" />;
    default:
      return <Clock className="w-3 h-3 text-ink-400" aria-hidden="true" />;
  }
}

export default function LoggerToolbar({
  totalCount,
  filteredCount,
  isRunning,
  copied,
  onCopyLogs,
  onClearLogs,
  onClose,
  tasks,
  selectedTaskId,
  onSelectedTaskIdChange,
  selectedSource,
  onSelectedSourceChange,
  searchQuery,
  onSearchQueryChange,
}) {
  const currentTask =
    selectedTaskId !== 'all' && selectedTaskId !== 'system'
      ? tasks.find((t) => (t.id || t.run_id) === selectedTaskId)
      : null;

  return (
    <>
      {/* Drawer Header */}
      <div className="px-4 sm:px-5 py-3.5 bg-ink-900/70 border-b border-ink-800/80 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-ember-500/10 border border-ember-500/20 flex items-center justify-center shrink-0">
            <Terminal className="w-4 h-4 text-ember-400" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold tracking-tight text-ink-50 truncate">
                Logs
              </h2>
              {isRunning && (
                <span className="flex items-center gap-1 font-mono text-2xs text-ember-300 bg-ember-500/10 px-2 py-0.5 rounded-full border border-ember-500/30 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-ember-400 animate-pulse" aria-hidden="true" />
                  LIVE
                </span>
              )}
            </div>
            <p className="text-caption text-ink-400 font-mono truncate">
              {filteredCount} of {totalCount} events logged
            </p>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="flex items-center gap-1 shrink-0 ml-2">
          <IconButton
            icon={copied ? <Check className="w-4 h-4 text-success-400" aria-hidden="true" /> : Copy}
            size="sm"
            onClick={onCopyLogs}
            disabled={filteredCount === 0}
            title="Copy filtered logs"
            aria-label="Copy filtered logs"
          />
          <IconButton
            icon={Trash2}
            size="sm"
            onClick={onClearLogs}
            disabled={totalCount === 0}
            className="hover:!text-danger-400"
            title="Clear all logs"
            aria-label="Clear all logs"
          />
          <div className="h-4 w-px bg-ink-800 mx-1" aria-hidden="true" />
          <IconButton
            icon={X}
            size="sm"
            onClick={onClose}
            aria-label="Close telemetry drawer"
            title="Close logs panel (Esc)"
          />
        </div>
      </div>

      {/* Filtering Controls */}
      <div className="px-4 sm:px-5 py-3 bg-ink-900/30 border-b border-ink-800/80 space-y-2.5 shrink-0">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Select
            size="sm"
            aria-label="Filter by task"
            value={selectedTaskId}
            onChange={(e) => onSelectedTaskIdChange(e.target.value)}
            className="font-mono !px-2.5 !py-1.5 text-ink-200"
          >
            <option value="all">All tasks ({totalCount})</option>
            <option value="system">System</option>
            {tasks.map((task) => {
              const taskId = task.id || task.run_id;
              return (
                <option key={taskId} value={taskId}>
                  {task.status === 'running' ? '● ' : task.status === 'failed' ? '✕ ' : ''}
                  {task.title}
                </option>
              );
            })}
          </Select>

          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-ink-400 pointer-events-none" aria-hidden="true" />
            <Input
              type="text"
              size="sm"
              mono
              placeholder="Search logs"
              aria-label="Search logs"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              className="!pl-7 !pr-7 !py-1.5 text-ink-200"
            />
            {searchQuery && (
              <IconButton
                icon={<X className="w-3.5 h-3.5" aria-hidden="true" />}
                size="sm"
                aria-label="Clear search"
                onClick={() => onSearchQueryChange('')}
                className="absolute right-1 top-1 !h-6 !w-6"
              />
            )}
          </div>
        </div>

        {/* Source Badges Row */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
          <span className="text-2xs font-mono text-ink-400 uppercase tracking-wider mr-0.5 shrink-0">Source:</span>
          {SOURCE_FILTERS.map((src) => {
            const isActive = selectedSource === src;
            return (
              <button
                key={src}
                type="button"
                aria-pressed={isActive}
                onClick={() => onSelectedSourceChange(src)}
                className={`h-6 px-2 rounded text-2xs font-mono transition shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-400/70 ${
                  isActive
                    ? 'bg-ember-500/15 border border-ember-500/50 text-ember-200'
                    : 'bg-ink-900 border border-ink-800 text-ink-400 hover:text-ink-200 hover:border-ink-700'
                }`}
              >
                {src}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Task Banner */}
      {currentTask && (
        <div className="px-4 sm:px-5 py-2 bg-ink-900/40 border-b border-ink-800/80 flex items-center justify-between text-xs font-mono shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {getStatusIcon(currentTask.status)}
            <span className="text-ink-200 font-medium truncate">{currentTask.title}</span>
            <span className="text-ink-400 text-2xs">[{currentTask.currentStage || currentTask.status}]</span>
          </div>
          <button
            type="button"
            onClick={() => onSelectedTaskIdChange('all')}
            className="text-caption text-ember-400 hover:underline shrink-0 ml-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-400/70"
          >
            View all
          </button>
        </div>
      )}
    </>
  );
}
