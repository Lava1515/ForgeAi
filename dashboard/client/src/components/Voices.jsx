import React, { useState, useEffect, useRef, useMemo } from 'react';
import { RotateCcw, Mic, FileText } from 'lucide-react';
import PageHeader from '../ui/PageHeader.jsx';
import Button from '../ui/Button.jsx';
import Badge from '../ui/Badge.jsx';
import Banner from '../ui/Banner.jsx';
import EmptyState from '../ui/EmptyState.jsx';
import { getVoices } from '../services/voicesApi.js';
import ModelCard from './voices/ModelCard.jsx';
import VoicesToolbar from './voices/VoicesToolbar.jsx';
import VoiceCard from './voices/VoiceCard.jsx';
import useSamplePlayer from './voices/useSamplePlayer.js';
import useCopyFlash from './voices/useCopyFlash.js';
import { chooseVoices } from './voices/voiceList.js';

// The built-in speakers: browse, listen, copy an id, mark a preferred voice. The player and the lists are in ./voices/.
export default function Voices() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [voicesData, setVoicesData] = useState(null);
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('all'); // all, native, accents, male, female
  const [sortBy, setSortBy] = useState('default'); // default, name, duration
  const [showScript, setShowScript] = useState(false);
  const [copied, copy] = useCopyFlash();
  const player = useSamplePlayer();

  // Preferred voice state
  const [preferredVoice, setPreferredVoice] = useState(() => {
    try {
      return localStorage.getItem('forgeai_preferred_voice') || 'ryan';
    } catch {
      return 'ryan';
    }
  });

  const asked = useRef(0);
  const fetchVoices = async () => {
    const mine = ++asked.current; // an answer that arrives late (or after the page closed) is dropped
    setLoading(true);
    setError(null);
    try {
      const data = await getVoices();
      if (mine === asked.current) setVoicesData(data);
    } catch (err) {
      if (mine === asked.current) setError(err.message || 'Failed to load voices');
    } finally {
      if (mine === asked.current) setLoading(false);
    }
  };

  useEffect(() => {
    fetchVoices();
    return () => { asked.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectPreferred = (id) => {
    setPreferredVoice(id);
    try {
      localStorage.setItem('forgeai_preferred_voice', id);
    } catch {}
  };

  const filteredVoices = useMemo(
    () => chooseVoices(voicesData?.voices, { search, category: filterCategory, sortBy }),
    [voicesData, search, filterCategory, sortBy],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Voice Library"
        title="Qwen Voices"
        badge={<Badge tone="accent">{voicesData?.totalVoices || 9} Speakers</Badge>}
        subtitle="Browse and listen to the 9 built-in speakers from Qwen3-TTS. Pre-rendered samples were recorded under standard narration conditions on local GPU."
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              onClick={fetchVoices}
              disabled={loading}
              title="Refresh voice samples"
              aria-label="Refresh voice samples"
              icon={<RotateCcw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />}
            >
              <span className="hidden sm:inline">Refresh</span>
            </Button>
            <Button
              variant={showScript ? 'primary' : 'secondary'}
              onClick={() => setShowScript(!showScript)}
              aria-pressed={showScript}
              title="View sample narration script"
              icon={FileText}
            >
              <span>Sample Script</span>
            </Button>
          </div>
        }
      />

      {error && (
        <Banner
          tone="error"
          title="Error loading voices"
          action={
            <button
              type="button"
              onClick={fetchVoices}
              className="text-xs font-medium text-rose-300 hover:text-rose-100 underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/60"
            >
              Retry
            </button>
          }
        >
          {error}
        </Banner>
      )}
      {player.error && <Banner tone="error" onDismiss={player.clearError}>{player.error}</Banner>}

      <ModelCard
        data={voicesData}
        preferredVoice={preferredVoice}
        showScript={showScript}
        scriptCopied={copied === 'script'}
        onCopyScript={() => voicesData?.script && copy(voicesData.script, 'script')}
      />

      <VoicesToolbar
        search={search} onSearch={setSearch}
        category={filterCategory} onCategory={setFilterCategory}
        sortBy={sortBy} onSort={setSortBy}
        muted={player.muted} onToggleMute={player.toggleMute}
      />

      {/* Voices Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" aria-busy="true">
          <span className="sr-only" role="status">Loading voices</span>
          {[...Array(6)].map((_, i) => (
            <div key={i} aria-hidden="true" className="h-56 rounded-2xl bg-ink-900/40 border border-ink-800/60 animate-pulse p-5" />
          ))}
        </div>
      ) : filteredVoices.length === 0 ? (
        <EmptyState
          icon={Mic}
          title="No voices found"
          description={search ? `No voices matched "${search}". Try clearing your filter.` : 'No voice samples available.'}
          action={
            search ? (
              <Button variant="secondary" onClick={() => { setSearch(''); setFilterCategory('all'); }}>
                Reset search
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredVoices.map((voice) => (
            <VoiceCard
              key={voice.id}
              voice={voice}
              isPlaying={player.playingId === voice.id}
              isPreferred={preferredVoice === voice.id}
              time={player.times[voice.id]}
              copied={copied === voice.id}
              onCopyId={(id) => copy(id, id)}
              onSelect={handleSelectPreferred}
              onTogglePlay={player.toggle}
              onSeek={player.seek}
            />
          ))}
        </div>
      )}
    </div>
  );
}
