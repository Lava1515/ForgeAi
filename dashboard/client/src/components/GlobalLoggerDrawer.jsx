import React, { useState, useEffect, useRef, useMemo } from 'react';
import usePersisted from '../usePersisted.js';
import LoggerToolbar from './chrome/LoggerToolbar.jsx';
import LoggerStream from './chrome/LoggerStream.jsx';
import { filterLogs, formatLogsForClipboard } from './chrome/loggerUtils.js';

const DEFAULT_WIDTH = 540;
const MIN_WIDTH = 340;

export default function GlobalLoggerDrawer({
  isOpen,
  onClose,
  logs = [],
  tasks = [],
  onClearLogs,
  isRunning = false,
}) {
  const [selectedTaskId, setSelectedTaskId] = useState('all');
  const [selectedSource, setSelectedSource] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const [copied, setCopied] = useState(false);
  const [isScrolledUp, setIsScrolledUp] = useState(false);
  // Normal mode hides debug lines (prompts, ffmpeg commands, per-sentence TTS detail)
  const [showDebug, setShowDebug] = usePersisted('app.loggerDebug', false);

  // Persisted panel width for side-by-side view
  const [width, setWidth] = usePersisted('app.loggerWidth', DEFAULT_WIDTH);
  const [isDragging, setIsDragging] = useState(false);

  const startXRef = useRef(0);
  const startWidthRef = useRef(width);
  const scrollRef = useRef(null);
  const copyTimerRef = useRef(null);

  useEffect(() => () => clearTimeout(copyTimerRef.current), []);

  // Responsive check for small viewports (<768px falls back to slide-over)
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 768;
  });

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const effectiveWidth = useMemo(() => {
    if (typeof window === 'undefined') return width;
    const maxAllowedWidth = Math.max(MIN_WIDTH, Math.min(1200, Math.floor(window.innerWidth * 0.75)));
    return Math.max(MIN_WIDTH, Math.min(maxAllowedWidth, width));
  }, [width]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const filteredLogs = useMemo(
    () => filterLogs(logs, { selectedTaskId, selectedSource, searchQuery, showDebug }),
    [logs, selectedTaskId, selectedSource, searchQuery, showDebug],
  );

  useEffect(() => {
    if (!isOpen) return undefined;
    setIsScrolledUp(false);
    const timer = setTimeout(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && autoScroll && !isScrolledUp && scrollRef.current) {
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
    }
  }, [filteredLogs, isOpen, autoScroll, isScrolledUp]);

  const handleScroll = () => {
    if (!scrollRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scrollRef.current;
    setIsScrolledUp(scrollHeight - (scrollTop + clientHeight) > 80);
  };

  const scrollToBottom = () => {
    setIsScrolledUp(false);
    setAutoScroll(true);
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    startXRef.current = e.clientX;
    startWidthRef.current = effectiveWidth;
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // fallback if capture not available
    }
  };

  const handlePointerMove = (e) => {
    if (!isDragging) return;
    const deltaX = startXRef.current - e.clientX;
    const maxAllowedWidth = Math.max(MIN_WIDTH, Math.min(1200, Math.floor(window.innerWidth * 0.75)));
    setWidth(Math.max(MIN_WIDTH, Math.min(maxAllowedWidth, startWidthRef.current + deltaX)));
  };

  const handlePointerUp = (e) => {
    if (isDragging) {
      setIsDragging(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  useEffect(() => {
    if (!isDragging) return undefined;
    const onGlobalUp = () => setIsDragging(false);
    window.addEventListener('pointerup', onGlobalUp);
    return () => window.removeEventListener('pointerup', onGlobalUp);
  }, [isDragging]);

  useEffect(() => {
    if (isDragging) {
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';
    } else {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    }
    return () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, [isDragging]);

  const handleCopyLogs = () => {
    navigator.clipboard.writeText(formatLogsForClipboard(filteredLogs));
    setCopied(true);
    clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
  };

  const hasActiveFilters = Boolean(searchQuery || selectedSource !== 'ALL' || selectedTaskId !== 'all');
  const resetFilters = () => {
    setSelectedTaskId('all');
    setSelectedSource('ALL');
    setSearchQuery('');
  };

  if (!isOpen) return null;

  const panelContent = (
    <div className="flex-1 flex flex-col min-h-0 bg-ink-950 overflow-hidden">
      <LoggerToolbar
        totalCount={logs.length}
        filteredCount={filteredLogs.length}
        isRunning={isRunning}
        copied={copied}
        onCopyLogs={handleCopyLogs}
        onClearLogs={onClearLogs}
        onClose={onClose}
        tasks={tasks}
        selectedTaskId={selectedTaskId}
        onSelectedTaskIdChange={setSelectedTaskId}
        selectedSource={selectedSource}
        onSelectedSourceChange={setSelectedSource}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
      />
      <LoggerStream
        scrollRef={scrollRef}
        onScroll={handleScroll}
        filteredLogs={filteredLogs}
        selectedTaskId={selectedTaskId}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={resetFilters}
        autoScroll={autoScroll}
        onAutoScrollChange={setAutoScroll}
        showDebug={showDebug}
        onShowDebugChange={setShowDebug}
        isScrolledUp={isScrolledUp}
        onScrollToBottom={scrollToBottom}
      />
    </div>
  );

  if (isMobile) {
    return (
      <div className="fixed inset-0 z-overlay overflow-hidden md:hidden">
        <div
          className="fixed inset-0 bg-black/60 transition-opacity animate-in fade-in duration-200"
          onClick={onClose}
          aria-hidden="true"
        />
        <div className="fixed inset-y-0 right-0 max-w-full flex">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Logs"
            className="w-screen max-w-md bg-ink-950 border-l border-ink-800 shadow-2xl flex flex-col animate-in slide-in-from-right duration-300"
          >
            {panelContent}
          </div>
        </div>
      </div>
    );
  }

  return (
    <aside
      aria-label="Logs"
      style={{ width: `${effectiveWidth}px` }}
      className={`relative self-stretch h-full shrink-0 flex flex-col bg-ink-950 border-l border-ink-800 z-drawer transition-[width] duration-75 ease-out ${
        isDragging ? 'select-none !transition-none' : ''
      }`}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize logs panel"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => setWidth(DEFAULT_WIDTH)}
        className="absolute -left-2 top-0 bottom-0 w-4 cursor-col-resize z-handle group flex items-center justify-center select-none"
        title="Drag to resize width · Double-click to reset"
      >
        <div
          className={`w-1 h-14 rounded-full transition-all ${
            isDragging
              ? 'bg-ember-400 h-20 shadow-dot-ember'
              : 'bg-ink-700/60 group-hover:bg-ember-500/80 group-hover:h-16'
          }`}
        />
      </div>

      {panelContent}
    </aside>
  );
}
