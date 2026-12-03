import React, { useEffect, useRef, useState } from 'react';
import { Bot, ChevronDown } from 'lucide-react';
import * as api from '../services/api.js';
import usePolling from '../hooks/usePolling.js';
import AntigravityPanel from './chrome/AntigravityPanel.jsx';

// The Google account Antigravity CLI (agy) must be logged in as. The server only runs agy when its login matches this
// exact account; otherwise agy calls stop (there are no API keys).
export default function AntigravityAccount({ variant = 'sidebar' }) {
  const [status, setStatus] = useState(null);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const detailsRef = useRef(null);
  const [isOpen, setIsOpen] = useState(false);

  const load = () => api.getAgy().then(setStatus).catch(() => {});

  usePolling(load, 30000, { whenVisible: true });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('agy_logged_in')) {
      params.delete('agy_logged_in');
      const newUrl = window.location.pathname + (params.toString() ? `?${params.toString()}` : '') + window.location.hash;
      window.history.replaceState({}, '', newUrl);
    }
  }, []);

  // Close popover when clicking outside or pressing Escape in sidebar mode
  useEffect(() => {
    if (!isOpen || variant === 'mobile') return undefined;
    const close = () => {
      detailsRef.current?.removeAttribute('open');
      setIsOpen(false);
    };
    const onDown = (e) => { if (detailsRef.current && !detailsRef.current.contains(e.target)) close(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [isOpen, variant]);

  if (!status?.available) return null;

  const save = async (value) => {
    setError('');
    setTestResult(null);
    try {
      setStatus(await api.setAgy(value));
      setEmail('');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setError('');
    setTestResult(null);
    try {
      const res = await api.testAgy();
      if (res.status) setStatus(res.status);
      setTestResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setTesting(false);
    }
  };

  const { ready, configured, account, reason, quotaExceeded, quotaReason } = status;

  const hoverTitle = quotaExceeded
    ? `Out of tokens: ${quotaReason || 'Individual quota reached'}. agy calls wait until it resets.`
    : ready
      ? `Antigravity CLI on ${account}`
      : reason || (configured ? 'Antigravity CLI blocked' : 'Antigravity CLI off');

  const statusTone = quotaExceeded
    ? 'rose'
    : ready
      ? 'emerald'
      : configured
        ? 'rose'
        : 'ink';

  const statusLabel = quotaExceeded
    ? 'Out of tokens'
    : ready
      ? `Connected as ${account}`
      : configured
        ? 'Blocked'
        : 'Off';

  const isMobile = variant === 'mobile';

  return (
    <details
      ref={detailsRef}
      onToggle={(e) => setIsOpen(e.currentTarget.open)}
      className={`${isMobile ? 'w-full' : 'relative'} group`}
    >
      <summary
        className={`cursor-pointer list-none select-none transition-all outline-none focus-visible:ring-2 focus-visible:ring-ember-500/70 [&::-webkit-details-marker]:hidden ${
          isMobile
            ? 'w-full min-h-touch px-3 py-2.5 rounded-xl border border-ink-800 bg-ink-850/60 hover:bg-ink-850 flex items-center justify-between gap-3'
            : 'w-full min-h-control-lg px-1 lg:px-2.5 py-2 rounded-xl border border-transparent hover:border-ink-800 hover:bg-ink-850/80 flex items-center justify-center lg:justify-between gap-2.5 group-open:bg-ink-850/90 group-open:border-ink-800'
        }`}
        title={hoverTitle}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 relative transition-colors ${
              statusTone === 'emerald'
                ? 'bg-success-500/15 text-success-400 ring-1 ring-success-500/30'
                : statusTone === 'rose'
                  ? 'bg-danger-500/15 text-danger-400 ring-1 ring-danger-500/30'
                  : 'bg-ink-800 text-ink-400'
            }`}
          >
            <Bot className="w-4 h-4 shrink-0" aria-hidden="true" />
            {!isMobile && (
              <span
                className={`lg:hidden absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-ink-900 ${
                  quotaExceeded
                    ? 'bg-danger-500 animate-pulse'
                    : ready
                      ? 'bg-success-400'
                      : configured
                        ? 'bg-danger-400'
                        : 'bg-ink-600'
                }`}
              />
            )}
          </div>

          <div className={`${isMobile ? 'block' : 'hidden lg:block'} min-w-0 text-left`}>
            <div className="text-compact font-medium text-ink-100 leading-snug truncate">
              agy
            </div>
            <div
              className={`text-xs leading-snug truncate ${
                quotaExceeded
                  ? 'text-danger-400 font-semibold'
                  : ready
                    ? 'text-success-400 font-mono'
                    : configured
                      ? 'text-danger-400'
                      : 'text-ink-400'
              }`}
            >
              {quotaExceeded
                ? 'Out of tokens'
                : ready
                  ? account
                  : configured
                    ? 'CLI blocked'
                    : 'Off'}
            </div>
          </div>
        </div>

        <ChevronDown
          className={`${
            isMobile ? 'block' : 'hidden lg:block'
          } w-4 h-4 text-ink-400 transition-transform duration-200 group-open:rotate-180 shrink-0`}
          aria-hidden="true"
        />
      </summary>

      <AntigravityPanel
        isMobile={isMobile}
        status={status}
        statusLabel={statusLabel}
        email={email}
        onEmailChange={setEmail}
        onSave={save}
        testing={testing}
        onTest={handleTest}
        testResult={testResult}
        error={error}
      />
    </details>
  );
}
