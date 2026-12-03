import React from 'react';
import { Terminal, RefreshCw } from 'lucide-react';
import { NAV_ITEMS, navHostOf } from '../nav.js';
import { useApp } from '../app/AppContext.jsx';
import IconButton from '../ui/IconButton.jsx';
import ChannelSwitcher from './ChannelSwitcher.jsx';
import PipelineControls from './PipelineControls.jsx';
import AntigravityAccount from './AntigravityAccount.jsx';
import ClaudeAccount from './ClaudeAccount.jsx';

export default function Sidebar() {
  const {
    activeTab, setActiveTab, status, isRunning,
    channels, activeChannel, onSwitchChannel, onOpenChannelModal,
    isLoggerOpen, onToggleLogger, logCount, onControlAction, onRefresh,
  } = useApp();

  return (
    // Only the groups scroll: an overflow container would clip the channel dropdown, which opens sideways in rail mode.
    <nav aria-label="Main" className="w-16 lg:w-56 shrink-0 h-full flex flex-col bg-ink-900 border-r border-ink-800 px-2 lg:px-3 py-3 gap-1">
      <ChannelSwitcher channels={channels} activeChannel={activeChannel} onSwitchChannel={onSwitchChannel} onOpenChannelModal={onOpenChannelModal} />

      <div className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1 space-y-1 mt-3">
      {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
        const isActive = navHostOf(activeTab) === id;
        return (
          // A sidebar entry: no shared Button looks like it (full width, no border, left aligned), so it keeps its classes.
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            aria-current={isActive ? 'page' : undefined}
            aria-label={label}
            title={label}
            className={`w-full flex items-center justify-center lg:justify-start gap-2.5 h-9 px-2.5 rounded-lg text-compact transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-400/70 ${
              isActive ? 'bg-ember-500/10 text-ember-300 font-medium' : 'text-ink-400 hover:text-ink-100 hover:bg-ink-850'
            }`}
          >
            <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-ember-400' : 'text-ink-400'}`} aria-hidden="true" />
            <span className="hidden lg:inline flex-1 text-left truncate">{label}</span>
          </button>
        );
      })}
      </div>

      <div className="border-t border-ink-800 pt-3 mt-2 space-y-3">
        <PipelineControls status={status} isRunning={isRunning} onControlAction={onControlAction} />

        <AntigravityAccount />
        <ClaudeAccount />

        <div className="hidden lg:flex items-center justify-end px-1">
          <IconButton size="sm" icon={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />} onClick={onRefresh} aria-label="Refresh dashboard data" />
        </div>

        {/* The Logs switch: three looks (open, running, idle) that no shared part has, so it keeps its classes. */}
        <button
          type="button"
          onClick={onToggleLogger}
          aria-label={`Logs${logCount ? ` ${logCount}` : ''}`}
          aria-pressed={isLoggerOpen}
          title="Toggle live execution logs"
          className={`w-full flex items-center justify-center lg:justify-start gap-2 h-9 px-2.5 rounded-lg text-xs font-mono border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-400/70 ${
            isLoggerOpen ? 'bg-ink-800 border-ink-700 text-ember-400'
              : isRunning ? 'bg-ember-500/10 border-ember-500/30 text-ember-300'
              : 'border-transparent text-ink-400 hover:text-ink-200 hover:bg-ink-850'
          }`}
        >
          <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden lg:inline flex-1 text-left">Logs</span>
          {logCount > 0 && <span className="hidden lg:inline px-1.5 rounded-full text-xs tabular-nums bg-ink-800 text-ink-400">{logCount}</span>}
        </button>
      </div>
    </nav>
  );
}
