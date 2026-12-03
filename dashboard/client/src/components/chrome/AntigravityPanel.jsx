import React from 'react';
import { LogIn, RefreshCw, AlertTriangle, CheckCircle2 } from 'lucide-react';
import Button from '../../ui/Button.jsx';
import Field from '../../ui/Field.jsx';
import Input from '../../ui/Input.jsx';

export default function AntigravityPanel({
  isMobile,
  status,
  statusLabel,
  email,
  onEmailChange,
  onSave,
  testing,
  onTest,
  testResult,
  error,
}) {
  const { ready, configured, account, reason, quotaExceeded, quotaReason } = status;

  return (
    <div
      className={`${
        isMobile
          ? 'mt-2.5 w-full'
          : 'absolute z-overlay left-full bottom-0 ml-2.5 w-[min(20.625rem,calc(100vw-5rem))]'
      } card bg-ink-900 border border-ink-750 p-4 space-y-3.5 shadow-2xl animate-in text-ink-100`}
    >
      {/* Status Header */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-ink-800">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              quotaExceeded
                ? 'bg-danger-500 animate-pulse'
                : ready
                  ? 'bg-success-400 shadow-dot-success'
                  : configured
                    ? 'bg-danger-400'
                    : 'bg-ink-500'
            }`}
            aria-hidden="true"
          />
          <span className="text-compact font-semibold text-ink-100 truncate">
            {statusLabel}
          </span>
        </div>
        <span className="font-mono text-caption px-2 py-0.5 rounded-md bg-ink-800/90 text-ink-300 border border-ink-700/60 shrink-0">
          Antigravity
        </span>
      </div>

      {/* Plain-words explanation */}
      <p className="text-xs text-ink-300 leading-relaxed">
        agy calls go through your Google account with the Antigravity CLI. When it is disconnected or out of quota, those calls stop until it is back.
      </p>

      {/* Quota Exceeded Alert Card */}
      {quotaExceeded && (
        <div className="p-3 rounded-xl bg-danger-950/40 border border-danger-500/30 text-danger-200 space-y-1.5 animate-in">
          <div className="font-semibold flex items-center gap-1.5 text-danger-300 text-xs">
            <AlertTriangle className="w-4 h-4 shrink-0 text-danger-400" aria-hidden="true" />
            <span>Out of Tokens (Quota Reached)</span>
          </div>
          <p className="text-xs text-ink-200 break-words leading-relaxed">
            {quotaReason || 'Individual quota reached on this account.'}
          </p>
          <p className="text-caption text-ink-400 pt-0.5">
            agy calls wait until the quota resets.
          </p>
        </div>
      )}

      {/* Reason when blocked/not ready */}
      {configured && !ready && !quotaExceeded && (
        <div className="p-3 rounded-xl bg-danger-950/30 border border-danger-500/30 text-xs text-danger-200 flex items-start gap-2 animate-in">
          <AlertTriangle className="w-4 h-4 shrink-0 text-danger-400 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            {reason || 'Antigravity CLI is not logged in'}. agy calls stop until you log in.
          </p>
        </div>
      )}

      {/* Primary OAuth Action Button */}
      <div>
        <a
          href="/api/agy/login"
          className={`${
            account
              ? 'btn btn-secondary w-full min-h-control-lg px-4 text-compact font-medium'
              : 'btn btn-ember w-full min-h-control-lg px-4 text-compact font-semibold shadow-md'
          } inline-flex items-center justify-center gap-2 rounded-xl transition-all active:scale-[0.98]`}
          title="Log in with Google to authenticate Antigravity CLI or switch account"
        >
          <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{account ? 'Switch Google Account' : 'Log in with Google'}</span>
        </a>
      </div>

      {/* Terminal fallback command when not logged in */}
      {!account && (
        <div className="p-2.5 rounded-xl bg-ink-950 border border-ink-800 text-xs text-ink-400 space-y-1">
          <p>Or authenticate in terminal:</p>
          <code className="block p-1.5 rounded bg-ink-900 border border-ink-750 text-ink-200 font-mono text-caption select-all break-all">
            docker exec -it -e HOME=/forgeai/data/agy forgeai-dashboard agy
          </code>
        </div>
      )}

      {/* Email form to set authorized account */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(email);
        }}
        className="space-y-2 pt-2 border-t border-ink-800/80"
      >
        <Field
          id="agy-email-input"
          label="Authorized Google Account"
          help={
            <>
              Target account:{' '}
              <span className="text-ink-200 font-mono">
                {configured || 'nobody'}
              </span>
            </>
          }
        >
          <div className="flex gap-2">
            <Input
              type="email"
              size="lg"
              required
              value={email}
              onChange={(e) => onEmailChange(e.target.value)}
              placeholder="pro-account@gmail.com"
              aria-label="Google account for Antigravity CLI"
              className="!h-10 !px-3.5 !text-compact flex-1 min-w-0"
            />
            <Button
              type="submit"
              variant="secondary"
              className="!h-10 !px-4 !text-compact shrink-0 active:scale-[0.98]"
            >
              Save
            </Button>
          </div>
        </Field>
      </form>

      {/* Secondary Actions: Check Quota and Turn Off */}
      <div className="flex items-center gap-2 pt-1">
        <Button
          variant="secondary"
          icon={<RefreshCw className={`w-3.5 h-3.5 shrink-0 ${testing ? 'animate-spin text-ember-400' : 'text-ink-400'}`} aria-hidden="true" />}
          disabled={testing}
          onClick={onTest}
          className="min-h-control h-9 !px-3.5 text-xs flex-1 active:scale-[0.98]"
          title="Probe CLI to test token/quota status"
        >
          <span>{testing ? 'Checking...' : 'Check Quota'}</span>
        </Button>
        {configured && (
          <Button
            variant="danger"
            onClick={() => onSave('')}
            className="min-h-control h-9 !px-3.5 text-xs shrink-0 active:scale-[0.98]"
            title="Disconnect the Antigravity CLI"
          >
            Turn off
          </Button>
        )}
      </div>

      {/* Quota Test Result feedback */}
      {testResult && (
        <div
          className={`p-2.5 rounded-xl border text-xs flex items-start gap-2 animate-in ${
            testResult.ok
              ? 'bg-success-950/40 border-success-500/30 text-success-300'
              : 'bg-danger-950/40 border-danger-500/30 text-danger-300'
          }`}
        >
          {testResult.ok ? (
            <CheckCircle2 className="w-4 h-4 text-success-400 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-danger-400 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <span className="break-words leading-relaxed">
            {testResult.ok ? testResult.message : testResult.error}
          </span>
        </div>
      )}

      {/* Error notification */}
      {error && (
        <div role="alert" className="p-2.5 rounded-xl bg-danger-950/40 border border-danger-500/30 text-danger-300 text-xs flex items-start gap-2 animate-in">
          <AlertTriangle className="w-4 h-4 text-danger-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="break-words leading-relaxed">{error}</span>
        </div>
      )}
    </div>
  );
}
