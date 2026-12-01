import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Tv,
  Key,
  Save,
  Trash2,
  ExternalLink,
} from 'lucide-react';
import * as api from '../services/api.js';
import Button from '../ui/Button.jsx';
import Banner from '../ui/Banner.jsx';

const PRESET_GENRES = [
  { id: 'mystery', label: 'Mystery & Unexplained', icon: '🕵️' },
  { id: 'history', label: 'History & Chronicles', icon: '🏛️' },
  { id: 'computers', label: 'Tech & Computers', icon: '💻' },
  { id: 'oddly_satisfying', label: 'Oddly Satisfying', icon: '✨' },
  { id: 'psychology', label: 'Psychology & Mind', icon: '🧠' },
  { id: 'space', label: 'Space & Astronomy', icon: '🚀' },
  { id: 'science', label: 'Science & Anomalies', icon: '🔬' },
  { id: 'general', label: 'General / Variety', icon: '🎭' },
];
// Slot times of a channel (local time): the Publish box's "Next free slot" uses them.
const slotsToText = (slots) => (Array.isArray(slots) && slots.length ? slots : ['15:00', '21:00']).join(', ');
const CHANNEL_VIDEO_TYPES = [
  { id: 'factual', label: 'Factual' },
  { id: 'whatif', label: 'What if' },
  { id: 'history', label: 'History' },
  { id: 'teardown', label: 'Teardown' },
];

export default function ChannelModal({
  channel = null,
  onClose,
  onSaved,
  onDeleted,
}) {
  const isEditing = Boolean(channel?.id);

  const [name, setName] = useState(channel?.name || '');
  const [description, setDescription] = useState(channel?.description || '');
  const [genre, setGenre] = useState(channel?.genre || 'mystery');
  const [customGenre, setCustomGenre] = useState('');
  const [youtubeChannelId, setYoutubeChannelId] = useState(channel?.youtube_channel_id || '');
  const [apiKey, setApiKey] = useState(channel?.api_key || '');
  const [clientId, setClientId] = useState(channel?.client_id || '');
  const [clientSecret, setClientSecret] = useState(channel?.client_secret || '');
  
  const [engine, setEngine] = useState(channel?.engine || 'classic');
  const [audioMode, setAudioMode] = useState(channel?.audio_mode || '');
  const [captions, setCaptions] = useState(channel?.captions == null ? '' : String(channel.captions));
  const [madeForKids, setMadeForKids] = useState(channel?.made_for_kids == null ? '' : String(channel.made_for_kids));
  const [style, setStyle] = useState(channel?.style || '');
  const [maxDailyPosts, setMaxDailyPosts] = useState(channel?.max_daily_posts || 2);
  const [slotsText, setSlotsText] = useState(slotsToText(channel?.slots));
  const [videoTypes, setVideoTypes] = useState(Array.isArray(channel?.video_types) ? channel.video_types : CHANNEL_VIDEO_TYPES.map(({ id }) => id));
  const [growthProfilePrompts, setGrowthProfilePrompts] = useState(channel?.growth_profile_prompts === true);
  const [growthTopicPicking, setGrowthTopicPicking] = useState(channel?.growth_topic_picking === true);

  const [niche, setNiche] = useState(channel?.profile?.niche || '');
  const [language, setLanguage] = useState(channel?.profile?.language || 'en');
  const [avoid, setAvoid] = useState(
    Array.isArray(channel?.profile?.avoid)
      ? channel.profile.avoid.join('\n')
      : (channel?.profile?.avoid || '')
  );

  // "Make a short defaults" (channel field forge_short). '' means not set. The daily On/Off switch lives on the Make a short page.
  const fs0 = channel?.forge_short ?? {};
  const [fsRoute, setFsRoute] = useState(fs0.route || '');
  const [fsLength, setFsLength] = useState(fs0.length ? String(fs0.length) : '');
  const [fsVoice, setFsVoice] = useState(fs0.voice || '');
  const [fsCount, setFsCount] = useState(fs0.daily?.count ? String(fs0.daily.count) : '');
  const [fsTime, setFsTime] = useState(fs0.daily?.time || '');
  // What the planner's trending scan follows (forge_short.trending): one YouTube handle or search phrase per line.
  const [fsFollow, setFsFollow] = useState((fs0.trending?.channels ?? []).join('\n'));
  const [fsQueries, setFsQueries] = useState((fs0.trending?.queries ?? []).join('\n'));
  const [fsOptions, setFsOptions] = useState(null);
  useEffect(() => { api.getForgeShortOptions().then(setFsOptions).catch(() => {}); }, []);

  const [activeTab, setActiveTab] = useState('general'); // 'general' | 'keys'
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // If initial channel prop changes, sync state
  useEffect(() => {
    if (channel) {
      setName(channel.name || '');
      setDescription(channel.description || '');
      const isPreset = PRESET_GENRES.some(g => g.id === channel.genre);
      setGenre(isPreset ? channel.genre : 'custom');
      setCustomGenre(isPreset ? '' : (channel.genre || ''));
      setYoutubeChannelId(channel.youtube_channel_id || '');
      setApiKey(channel.api_key || '');
      setClientId(channel.client_id || '');
      setClientSecret(channel.client_secret || '');
      setEngine(channel.engine || 'classic');
      setAudioMode(channel.audio_mode || '');
      setCaptions(channel.captions == null ? '' : String(channel.captions));
      setMadeForKids(channel.made_for_kids == null ? '' : String(channel.made_for_kids));
      setStyle(channel.style || '');
      setMaxDailyPosts(channel.max_daily_posts || 2);
      setSlotsText(slotsToText(channel.slots));
      setVideoTypes(Array.isArray(channel.video_types) ? channel.video_types : CHANNEL_VIDEO_TYPES.map(({ id }) => id));
      setGrowthProfilePrompts(channel.growth_profile_prompts === true);
      setGrowthTopicPicking(channel.growth_topic_picking === true);
      setFsRoute(channel.forge_short?.route || '');
      setFsLength(channel.forge_short?.length ? String(channel.forge_short.length) : '');
      setFsVoice(channel.forge_short?.voice || '');
      setFsCount(channel.forge_short?.daily?.count ? String(channel.forge_short.daily.count) : '');
      setFsTime(channel.forge_short?.daily?.time || '');
      setFsFollow((channel.forge_short?.trending?.channels ?? []).join('\n'));
      setFsQueries((channel.forge_short?.trending?.queries ?? []).join('\n'));
      setNiche(channel.profile?.niche || '');
      setLanguage(channel.profile?.language || 'en');
      setAvoid(
        Array.isArray(channel.profile?.avoid)
          ? channel.profile.avoid.join('\n')
          : (channel.profile?.avoid || '')
      );
    } else {
      setName('');
      setDescription('');
      setGenre('mystery');
      setCustomGenre('');
      setYoutubeChannelId('');
      setApiKey('');
      setClientId('');
      setClientSecret('');
      setEngine('classic');
      setAudioMode('');
      setCaptions('');
      setMadeForKids('');
      setStyle('');
      setMaxDailyPosts(2);
      setSlotsText(slotsToText());
      setVideoTypes(CHANNEL_VIDEO_TYPES.map(({ id }) => id));
      setGrowthProfilePrompts(false);
      setGrowthTopicPicking(false);
      setFsRoute(''); setFsLength(''); setFsVoice(''); setFsCount(''); setFsTime(''); setFsFollow(''); setFsQueries('');
      setNiche('');
      setLanguage('en');
      setAvoid('');
    }
    setError('');

    setSuccessMsg('');
    setConfirmDelete(false);
  }, [channel]);

  const effectiveGenre = genre === 'custom' ? (customGenre.trim() || 'general') : genre;

  const handleGetApiKey = (e) => {
    e?.preventDefault?.();
    // Opens Credentials page and YouTube Data API v3 library in new tabs without sending any network request
    window.open('https://console.cloud.google.com/apis/library/youtube.googleapis.com', '_blank', 'noopener,noreferrer');
    window.open('https://console.cloud.google.com/apis/credentials', '_blank', 'noopener,noreferrer');
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    if (!name.trim()) {
      setError('Channel name is required.');
      return;
    }
    if (!effectiveGenre) {
      setError('Channel genre is required.');
      return;
    }

    setIsSaving(true);
    setError('');

    const trimmedNiche = niche.trim().slice(0, 200);
    const trimmedLanguage = language.trim() || 'en';
    const avoidPhrases = avoid
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 10);

    const isDefaultProfile =
      !trimmedNiche &&
      trimmedLanguage === 'en' &&
      avoidPhrases.length === 0;

    const profile = isDefaultProfile
      ? null
      : {
          niche: trimmedNiche,
          language: trimmedLanguage,
          avoid: avoidPhrases,
        };

    // Only what was filled in is sent; the daily On/Off stays as it is. All empty on a channel that had none: the field is left out.
    const oldDaily = channel?.forge_short?.daily ?? {};
    const dailyNew = { ...(typeof oldDaily.enabled === 'boolean' ? { enabled: oldDaily.enabled } : {}), ...(fsCount ? { count: Number(fsCount) } : {}), ...(fsTime ? { time: fsTime } : {}) };
    const lines = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);
    const follow = lines(fsFollow); const queries = lines(fsQueries);
    const forgeShort = {
      ...(fsRoute ? { route: fsRoute } : {}), ...(fsLength ? { length: Number(fsLength) } : {}), ...(fsVoice ? { voice: fsVoice } : {}),
      ...(Object.keys(dailyNew).length ? { daily: dailyNew } : {}),
      ...(follow.length || queries.length ? { trending: { ...(follow.length ? { channels: follow } : {}), ...(queries.length ? { queries } : {}) } } : {}),
    };
    const payload = {
      ...(Object.keys(forgeShort).length ? { forge_short: forgeShort } : (channel?.forge_short ? { forge_short: null } : {})),
      name: name.trim(),
      description: description.trim(),
      genre: effectiveGenre,
      engine,
      audio_mode: audioMode || null,
      captions: captions === '' ? null : captions === 'true',
      made_for_kids: madeForKids === '' ? null : madeForKids === 'true',
      kids_length_s: channel?.kids_length_s ?? null,
      kids_video_model: channel?.kids_video_model || null,
      kids_clip_seconds: channel?.kids_clip_seconds ?? null,
      style: style === 'viral_v1' ? 'viral_v1' : '',
      max_daily_posts: Number(maxDailyPosts) || 2,
      slots: slotsText.split(/[\s,;]+/).filter(Boolean),
      video_types: videoTypes,
      growth_profile_prompts: growthProfilePrompts,
      growth_topic_picking: growthTopicPicking,
      youtube_channel_id: youtubeChannelId.trim(),
      api_key: apiKey.trim(),
      client_id: clientId.trim(),
      ...(clientSecret.trim() ? { client_secret: clientSecret.trim() } : {}),
      profile
    };

    try {
      let saved;
      if (isEditing) {
        saved = await api.updateChannel(channel.id, payload);
      } else {
        saved = await api.createChannel(payload);
      }
      onSaved?.(saved);
      onClose?.();
    } catch (err) {
      setError(`Save failed: ${err.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    try {
      await api.deleteChannel(channel.id);
      onDeleted?.(channel.id);
      onClose?.();
    } catch (err) {
      setError(`Delete failed: ${err.message}`);
    }
  };

  const boundAccount = channel?.bound_account || channel?.token;
  const boundAccountName = boundAccount?.channel;

  const modalContent = (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/80 backdrop-blur-sm animate-in fade-in duration-200"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div 
        role="dialog"
        aria-modal="true"
        aria-labelledby="channel-modal-title"
        className="bg-ink-900 border border-ink-800 rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-ink-800 bg-ink-900/60">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-ember-500/10 border border-ember-500/20 rounded-xl text-ember-400">
              <Tv className="w-5 h-5" />
            </div>
            <div>
              <h2 id="channel-modal-title" className="text-base font-semibold text-ink-50 flex items-center gap-2">
                {isEditing ? `Channel settings: ${channel.name}` : 'Add a channel'}
              </h2>
              <p className="text-xs text-ink-400">
                Channel name, video types, publish slots and the YouTube sign-in.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 text-ink-400 hover:text-ink-100 rounded-lg hover:bg-ink-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center px-6 border-b border-ink-800 bg-ink-950/40 gap-4">
          <button
            type="button"
            onClick={() => setActiveTab('general')}
            className={`py-3 text-xs font-semibold flex items-center gap-2 border-b-2 transition ${
              activeTab === 'general'
                ? 'border-ember-500 text-ember-400'
                : 'border-transparent text-ink-400 hover:text-ink-200'
            }`}
          >
            <Tv className="w-3.5 h-3.5" /> Channel
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('keys')}
            className={`py-3 text-xs font-semibold flex items-center gap-2 border-b-2 transition ${
              activeTab === 'keys'
                ? 'border-ember-500 text-ember-400'
                : 'border-transparent text-ink-400 hover:text-ink-200'
            }`}
          >
            <Key className="w-3.5 h-3.5" /> YouTube sign-in and keys
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <Banner tone="danger">
              {error}
            </Banner>
          )}

          {successMsg && (
            <Banner tone="success">
              {successMsg}
            </Banner>
          )}

          {/* TAB 1: General Info & Genre */}
          {activeTab === 'general' && (
            <div className="space-y-5">
              <label className="flex items-start gap-3 rounded-xl border border-ink-800 bg-ink-950/50 p-3">
                <input type="checkbox" checked={growthProfilePrompts} onChange={(e) => setGrowthProfilePrompts(e.target.checked)} className="mt-0.5 accent-ember-500" />
                <span><span className="block text-sm font-medium text-ink-100">Use growth profile prompts</span><span className="block text-xs text-ink-400">Tailor hooks, titles, descriptions, and tags to this channel. Off by default.</span></span>
              </label>
              <div>
                <label className="block text-xs font-medium text-ink-300 mb-1.5">
                  Channel Name <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Dark File Mysteries, ChronoChronicles, CodeForge"
                  className="w-full px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm text-ink-100 placeholder-ink-600 focus:outline-none focus:border-ember-500/70 transition shadow-inner"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-300 mb-1.5">
                  Channel Description / Focus
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  placeholder="Brief summary of the target audience, tone, and subject matter..."
                  className="w-full px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm text-ink-100 placeholder-ink-600 focus:outline-none focus:border-ember-500/70 transition resize-none shadow-inner"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-300 mb-1.5">
                  Niche
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={niche}
                  onChange={(e) => setNiche(e.target.value)}
                  placeholder="e.g. geography oddities, borders and country comparisons shown on a map"
                  className="w-full px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm text-ink-100 placeholder-ink-600 focus:outline-none focus:border-ember-500/70 transition shadow-inner"
                />
                <p className="text-[11px] text-ink-400 mt-1">
                  What this channel is about. Videos pick their theme inside it.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-ink-300 mb-1.5">Format</label>
                  <div className="px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm text-ink-100">Narrated</div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-ink-300 mb-1.5">Language</label>
                  <input
                    type="text"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    placeholder="en"
                    className="w-full px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm text-ink-100 placeholder-ink-600 focus:outline-none focus:border-ember-500/70 transition shadow-inner"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-300 mb-1.5">
                  Avoid
                </label>
                <textarea
                  value={avoid}
                  onChange={(e) => setAvoid(e.target.value)}
                  rows={3}
                  placeholder={"current wars\ndisputed borders"}
                  className="w-full px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm text-ink-100 placeholder-ink-600 focus:outline-none focus:border-ember-500/70 transition resize-none shadow-inner"
                />
                <p className="text-[11px] text-ink-400 mt-1">
                  Up to 10 short phrases (topics to stay away from), entered one per line.
                </p>
              </div>

              <fieldset className="grid grid-cols-2 sm:grid-cols-5 gap-3" data-forge-short-defaults>
                <legend className="block text-xs font-medium text-ink-300 mb-2">Make a short defaults (empty = not set)</legend>
                {[
                  ['Route', fsRoute, setFsRoute, [['', 'Not set'], ...(fsOptions?.routes ?? ['auto', 'unreal']).map((r) => [r, r])]],
                  ['Length', fsLength, setFsLength, [['', 'Not set'], ['30', '30 s'], ['60', '60 s']]],
                  ['Voice', fsVoice, setFsVoice, [['', 'Not set'], ...(fsOptions?.voices ?? []).map((v) => [v.id, v.who.split(' (')[0]])]],
                  ['Daily shorts (1 to 4)', fsCount, setFsCount, [['', 'Not set'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']]],
                ].map(([label, value, setter, items]) => (
                  <div key={label}>
                    <label className="block text-xs font-medium text-ink-300 mb-1.5">{label}</label>
                    <select value={value} onChange={(e) => setter(e.target.value)} className="w-full px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm text-ink-100 focus:outline-none focus:border-ember-500/70 transition shadow-inner">
                      {items.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                    </select>
                  </div>
                ))}
                <div>
                  <label className="block text-xs font-medium text-ink-300 mb-1.5">Daily time (07:00 to 20:59)</label>
                  <input type="time" min="07:00" max="20:59" value={fsTime} onChange={(e) => setFsTime(e.target.value)} className="w-full px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm text-ink-100 focus:outline-none focus:border-ember-500/70 transition shadow-inner" />
                </div>
                <div className="col-span-2 sm:col-span-3">
                  <label className="block text-xs font-medium text-ink-300 mb-1.5">Channels to follow for trending topics (one @handle per line, up to 12)</label>
                  <textarea rows={3} value={fsFollow} onChange={(e) => setFsFollow(e.target.value)} placeholder="@somechannel" className="w-full px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm text-ink-100 focus:outline-none focus:border-ember-500/60 font-mono" />
                </div>
                <div className="col-span-2 sm:col-span-2">
                  <label className="block text-xs font-medium text-ink-300 mb-1.5">Search words for trending topics (one per line, up to 6)</label>
                  <textarea rows={3} value={fsQueries} onChange={(e) => setFsQueries(e.target.value)} className="w-full px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm text-ink-100 focus:outline-none focus:border-ember-500/60 font-mono" />
                </div>
                <p className="col-span-2 sm:col-span-5 text-[11px] text-ink-400">
                  Before the planner picks a topic, the dashboard reads the newest Shorts of these channels and searches these words, and shows the planner what is being watched this week. Each search word costs 100 of YouTube's 10,000 daily request units.
                </p>
                <p className="col-span-2 sm:col-span-5 text-[11px] text-ink-400">
                  Used by the Make a short page: Auto picks this route and voice for this channel. The daily switch is on that page and is off until you press it; it makes drafts only.
                </p>
              </fieldset>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <fieldset className="sm:col-span-3">
                  <legend className="block text-xs font-medium text-ink-300 mb-2">Video types for this channel</legend>
                  <div className="flex flex-wrap gap-4">
                    {CHANNEL_VIDEO_TYPES.map(({ id, label }) => (
                      <label key={id} className="flex items-center gap-2 text-sm text-ink-200">
                        <input
                          type="checkbox"
                          checked={videoTypes.includes(id)}
                          onChange={(e) => setVideoTypes((current) => e.target.checked ? [...current, id] : current.filter((type) => type !== id))}
                          className="accent-ember-500"
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                  <p className="text-[11px] text-ink-400 mt-1">A channel can handle more than one type.</p>
                </fieldset>
                <div>
                  <label className="block text-xs font-medium text-ink-300 mb-1.5">Max videos going public per day</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={maxDailyPosts}
                    onChange={(e) => setMaxDailyPosts(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm text-ink-100 focus:outline-none focus:border-ember-500/70 transition shadow-inner"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-300 mb-1.5" htmlFor="channel-slots">Publish slots (your local time)</label>
                  <input
                    id="channel-slots"
                    type="text"
                    value={slotsText}
                    onChange={(e) => setSlotsText(e.target.value)}
                    placeholder="15:00, 21:00"
                    className="w-full px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm font-mono text-ink-100 focus:outline-none focus:border-ember-500/70 transition shadow-inner"
                  />
                  <p className="text-[11px] text-ink-400 mt-1">"Next free slot" in the Publish box uses these. At least 4 hours apart, up to 6.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-ink-300 mb-1.5">Made for Kids</label>
                  <select value={madeForKids} onChange={(e) => setMadeForKids(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm text-ink-100 focus:outline-none focus:border-ember-500/70 transition shadow-inner">
                    <option value="">Auto</option>
                    <option value="true">Yes</option>
                    <option value="false">No</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-300 mb-2">
                  Genre <span className="text-rose-400">*</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                  {PRESET_GENRES.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setGenre(preset.id);
                        setCustomGenre('');
                      }}
                      className={`p-2.5 rounded-xl border text-left text-xs font-medium flex items-center gap-2 transition ${
                        genre === preset.id
                          ? 'border-ember-500/50 bg-ember-500/10 text-ember-300 font-semibold'
                          : 'border-ink-800 bg-ink-950/60 text-ink-400 hover:text-ink-200 hover:border-ink-700'
                      }`}
                    >
                      <span className="text-base">{preset.icon}</span>
                      <span className="truncate">{preset.label}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setGenre('custom')}
                    className={`p-2.5 rounded-xl border text-left text-xs font-medium flex items-center gap-2 transition ${
                      genre === 'custom'
                        ? 'border-ember-500/50 bg-ember-500/10 text-ember-300 font-semibold'
                        : 'border-ink-800 bg-ink-950/60 text-ink-400 hover:text-ink-200 hover:border-ink-700'
                    }`}
                  >
                    <span className="text-base">🎨</span>
                    <span>Custom Genre...</span>
                  </button>
                </div>

                {genre === 'custom' && (
                  <input
                    type="text"
                    value={customGenre}
                    onChange={(e) => setCustomGenre(e.target.value)}
                    placeholder="Enter custom genre (e.g. true crime, woodworking, cyber security)"
                    className="w-full px-3.5 py-2.5 bg-ink-950 border border-ember-500/50 rounded-xl text-sm text-ink-100 placeholder-ink-600 focus:outline-none focus:border-ember-500 transition shadow-inner"
                  />
                )}
              </div>

            </div>
          )}

          {/* API keys and YouTube sign-in */}
          {activeTab === 'keys' && (
            <div className="space-y-5">
              <div className="p-3.5 bg-ink-950/60 border border-ink-800 rounded-xl text-xs text-ink-400 space-y-1">
                <p className="font-semibold text-ink-300 flex items-center gap-1.5">
                  <Key className="w-3.5 h-3.5 text-ember-400" /> Stays on this PC
                </p>
                <p>
                  What you enter here is saved on this PC only, in <code className="text-ink-200">data/channels.json</code>.
                </p>
              </div>

              {/* The channel's YouTube sign-in */}
              <div className="p-3.5 bg-ink-950/60 border border-ink-800 rounded-xl text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-ink-300 flex items-center gap-1.5">
                    <Tv className="w-3.5 h-3.5 text-ember-400" /> YouTube sign-in
                  </span>
                  {boundAccountName ? (
                    <span className="text-[10px] font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
                      Signed in
                    </span>
                  ) : (
                    <span className="text-[10px] font-medium text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full">
                      Not signed in
                    </span>
                  )}
                </div>
                {boundAccountName ? (
                  <p className="text-ink-200">
                    <span className="font-medium text-emerald-400">{boundAccountName}</span>
                  </p>
                ) : (
                  <p className="text-ink-500 text-[11px]">
                    No YouTube account bound for this channel.
                  </p>
                )}
                {channel?.id && (
                  <a
                    href={api.youtubeConnectUrlFor(channel.id)}
                    className="chip inline-flex items-center gap-1.5 min-h-[32px] h-8 text-xs"
                    title="Google asks which account to use; choose the one that owns this channel"
                  >
                    <Tv className="w-3.5 h-3.5 text-ember-400" /> {boundAccountName ? 'Reconnect YouTube for this channel' : 'Connect YouTube for this channel'}
                  </a>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-300 mb-1.5">
                  YouTube Channel ID
                </label>
                <input
                  type="text"
                  value={youtubeChannelId}
                  onChange={(e) => setYoutubeChannelId(e.target.value)}
                  placeholder="e.g. UCrYSf42sxY0hEa2pWSZ140w"
                  className="w-full px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm text-ink-100 placeholder-ink-600 focus:outline-none focus:border-ember-500/70 transition shadow-inner"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-ink-300">
                    YouTube Data API Key (Optional)
                  </label>
                  <button
                    type="button"
                    onClick={handleGetApiKey}
                    className="h-6 px-2.5 text-[11px] font-medium rounded-lg bg-ink-800 hover:bg-ink-700 text-ink-200 hover:text-ink-50 inline-flex items-center gap-1.5 transition border border-ink-700/80"
                    title="Opens Google Cloud Console Credentials and YouTube Data API v3 library in new tabs (sends no request)"
                  >
                    <ExternalLink className="w-3 h-3 text-ember-400" />
                    Get an API key
                  </button>
                </div>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={channel?.has_api_key ? '•••••••• (API key saved - enter new key to replace)' : 'AIzaSy...'}
                  className="w-full px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm text-ink-100 placeholder-ink-600 focus:outline-none focus:border-ember-500/70 transition font-mono shadow-inner"
                />
                <div className="mt-2 text-[11px] text-ink-400 space-y-0.5 border-l-2 border-ember-500/40 pl-2.5 bg-ink-950/40 py-1.5 rounded-r-lg">
                  <p className="leading-tight">Step 1: Enable the YouTube Data API v3 in Google Cloud Console.</p>
                  <p className="leading-tight">Step 2: Create Credentials &rarr; API key, and paste it here.</p>
                </div>
                <p className="text-[11px] text-ink-500 mt-1">
                  Used for channel ranking, competitor analytics, and view tracking. Stays masked and never logged or exposed.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-ink-300 mb-1.5">
                    OAuth Client ID (Optional Override)
                  </label>
                  <input
                    type="password"
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    placeholder="xxxxxxxx.apps.googleusercontent.com"
                    className="w-full px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm text-ink-100 placeholder-ink-600 focus:outline-none focus:border-ember-500/70 transition font-mono shadow-inner"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-300 mb-1.5">
                    OAuth Client Secret (Optional Override)
                  </label>
                  <input
                    type="password"
                    value={clientSecret}
                    onChange={(e) => setClientSecret(e.target.value)}
                    placeholder="GOCSPX-..."
                    className="w-full px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm text-ink-100 placeholder-ink-600 focus:outline-none focus:border-ember-500/70 transition font-mono shadow-inner"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-ink-800 bg-ink-950/60">
          <div>
            {isEditing && (
              <Button
                variant="danger"
                size="sm"
                onClick={handleDelete}
                icon={Trash2}
              >
                {confirmDelete ? 'Click Again to Confirm' : 'Delete Channel'}
              </Button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <Button
              variant="secondary"
              size="sm"
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleSave}
              disabled={isSaving}
              loading={isSaving}
              icon={Save}
            >
              {isEditing ? 'Save' : 'Add channel'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
