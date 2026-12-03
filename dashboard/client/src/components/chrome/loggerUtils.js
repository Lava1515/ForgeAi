export function filterLogs(logs, { selectedTaskId, selectedSource, searchQuery, showDebug }) {
  return logs.filter((log) => {
    if (!showDebug && log.level === 'debug') return false;

    if (selectedTaskId !== 'all') {
      const logRunId = log.run_id || 'system';
      if (selectedTaskId === 'system') {
        if (logRunId !== 'system' && logRunId !== 'sys') return false;
      } else if (logRunId !== selectedTaskId) {
        return false;
      }
    }

    if (selectedSource !== 'ALL') {
      const src = (log.source || 'SYS').toUpperCase();
      if (selectedSource === 'WARN/ERR') {
        if (src !== 'ERROR' && log.level !== 'error' && log.level !== 'warn') return false;
      } else if (src !== selectedSource) {
        return false;
      }
    }

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      const msg = (log.message || '').toLowerCase();
      const src = (log.source || '').toLowerCase();
      const taskTitle = (log.taskTitle || '').toLowerCase();
      if (!msg.includes(query) && !src.includes(query) && !taskTitle.includes(query)) {
        return false;
      }
    }

    return true;
  });
}

export function formatLogsForClipboard(logs) {
  return logs
    .map((l) => `[${l.timestamp || ''}] [${(l.level || 'info').toUpperCase()}] [${l.taskTitle || l.run_id || 'SYS'}] [${l.source || 'SYS'}] ${l.message || ''}`)
    .join('\n');
}
