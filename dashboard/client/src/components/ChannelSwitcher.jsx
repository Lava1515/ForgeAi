import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check, Tv, Settings, Plus } from 'lucide-react';
import Button from '../ui/Button.jsx';
import IconButton from '../ui/IconButton.jsx';

export default function ChannelSwitcher({ channels = [], activeChannel, onSwitchChannel, onOpenChannelModal }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        data-cy="channel-switcher"
        aria-label="Switch channel"
        aria-expanded={open}
        className="w-full flex items-center gap-2.5 p-2 rounded-xl border border-transparent hover:border-ink-800 hover:bg-ink-850 transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-400/70"
      >
        <span className="h-7 w-7 rounded-md bg-ember-500 flex items-center justify-center shadow-glow-ember shrink-0">
          <span className="block h-2.5 w-2.5 rounded-pip bg-ink-950" />
        </span>
        <span className="hidden lg:block min-w-0 flex-1">
          <span className="block text-compact font-semibold text-ink-50 leading-tight">ForgeAI</span>
          <span className="block text-caption text-ink-400 truncate leading-tight">
            {activeChannel?.name || 'No channel'}{activeChannel?.genre ? ` · ${activeChannel.genre}` : ''}
          </span>
        </span>
        <ChevronDown className={`hidden lg:block w-3.5 h-3.5 text-ink-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {open && (
        <div className="absolute z-overlay mt-2 w-[min(18rem,calc(100vw-1.5rem))] left-0 top-full max-lg:left-full max-lg:top-0 max-lg:ml-2 max-lg:mt-0 bg-ink-900 border border-ink-800 rounded-xl shadow-2xl p-2 space-y-1 animate-in">
          <div className="px-2 py-1.5 flex items-center justify-between border-b border-ink-800 label">
            <span>Channels ({channels.length})</span>
          </div>
          <div className="max-h-60 overflow-y-auto space-y-0.5 py-1">
            {channels.length === 0 ? (
              <p className="px-2.5 py-3 text-xs text-ink-400 text-center">No channels yet</p>
            ) : (
              channels.map((chan) => {
                const isActive = chan.id === (activeChannel?.id || 'default');
                const boundAccount = chan.bound_account || chan.token;
                const boundName = boundAccount?.channel;

                return (
                  <div key={chan.id} className={`group flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs ${isActive ? 'bg-ember-500/10 text-ember-300 font-medium' : 'text-ink-300 hover:bg-ink-850 hover:text-ink-100'}`}>
                    <button
                      type="button"
                      onClick={() => { onSwitchChannel?.(chan.id); setOpen(false); }}
                      className="flex items-center gap-2.5 flex-1 min-w-0 text-left rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-400/70"
                    >
                      {isActive
                        ? <Check className="w-3.5 h-3.5 text-ember-400 shrink-0" aria-hidden="true" />
                        : <Tv className="w-3.5 h-3.5 text-ink-400 shrink-0" aria-hidden="true" />}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate leading-tight font-medium">{chan.name}</span>
                        <span className="block text-2xs text-ink-400 capitalize leading-tight">
                          {chan.genre || 'General'}
                        </span>
                        {boundName ? (
                          <span className="block text-2xs text-success-400 truncate leading-tight mt-0.5" title={`Signed in as the YouTube channel ${boundName}`}>
                            Signed in as {boundName}
                          </span>
                        ) : (
                          <span className="block text-2xs text-ink-400 truncate leading-tight mt-0.5">
                            Not signed in
                          </span>
                        )}
                      </span>
                    </button>
                    <IconButton
                      icon={<Settings className="w-3.5 h-3.5" aria-hidden="true" />}
                      size="sm"
                      aria-label={`Configure ${chan.name}`}
                      title={`Configure ${chan.name}`}
                      onClick={() => { setOpen(false); onOpenChannelModal?.(chan); }}
                      className="!h-7 !w-7 rounded-md"
                    />
                  </div>
                );
              })
            )}
          </div>
          <div className="pt-1 border-t border-ink-800">
            <Button
              variant="secondary"
              icon={<Plus className="w-3.5 h-3.5 text-ember-400" aria-hidden="true" />}
              onClick={() => { setOpen(false); onOpenChannelModal?.(null); }}
              className="w-full"
            >
              Add New Channel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
