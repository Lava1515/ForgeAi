export const PRESET_GENRES = [
  { id: 'mystery', label: 'Mystery & Unexplained', icon: '🕵️' },
  { id: 'history', label: 'History & Chronicles', icon: '🏛️' },
  { id: 'computers', label: 'Tech & Computers', icon: '💻' },
  { id: 'oddly_satisfying', label: 'Oddly Satisfying', icon: '✨' },
  { id: 'space', label: 'Space & Astronomy', icon: '🚀' },
  { id: 'science', label: 'Science & Anomalies', icon: '🔬' },
  { id: 'general', label: 'General / Variety', icon: '🎭' },
];

// Slot times of a channel (local time): the Publish box's "Next free slot" uses them.
export const slotsToText = (slots) => (Array.isArray(slots) && slots.length ? slots : ['15:00', '21:00']).join(', ');

export const CHANNEL_VIDEO_TYPES = [
  { id: 'factual', label: 'Factual' },
  { id: 'whatif', label: 'What if' },
  { id: 'history', label: 'History' },
  { id: 'teardown', label: 'Teardown' },
];

export function initChannelForm(channel) {
  if (!channel) {
    return {
      name: '',
      description: '',
      genre: 'mystery',
      customGenre: '',
      youtubeChannelId: '',
      apiKey: '',
      clientId: '',
      clientSecret: '',
      audioMode: '',
      captions: '',
      madeForKids: '',
      style: '',
      maxDailyPosts: 2,
      slotsText: slotsToText(),
      videoTypes: CHANNEL_VIDEO_TYPES.map(({ id }) => id),
      growthProfilePrompts: false,
      growthTopicPicking: false,
      fsRoute: '',
      fsLength: '',
      fsVoice: '',
      fsCount: '',
      fsTime: '',
      fsFollow: '',
      fsQueries: '',
      niche: '',
      language: 'en',
      avoid: '',
    };
  }
  const isPreset = PRESET_GENRES.some((g) => g.id === channel.genre);
  const fs0 = channel.forge_short ?? {};
  return {
    name: channel.name || '',
    description: channel.description || '',
    genre: isPreset ? channel.genre : 'custom',
    customGenre: isPreset ? '' : (channel.genre || ''),
    youtubeChannelId: channel.youtube_channel_id || '',
    apiKey: channel.api_key || '',
    clientId: channel.client_id || '',
    clientSecret: channel.client_secret || '',
    audioMode: channel.audio_mode || '',
    captions: channel.captions == null ? '' : String(channel.captions),
    madeForKids: channel.made_for_kids == null ? '' : String(channel.made_for_kids),
    style: channel.style || '',
    maxDailyPosts: channel.max_daily_posts || 2,
    slotsText: slotsToText(channel.slots),
    videoTypes: Array.isArray(channel.video_types)
      ? channel.video_types
      : CHANNEL_VIDEO_TYPES.map(({ id }) => id),
    growthProfilePrompts: channel.growth_profile_prompts === true,
    growthTopicPicking: channel.growth_topic_picking === true,
    // "Make a short defaults" (channel field forge_short). '' means not set. The daily On/Off switch lives on the Make a short page.
    fsRoute: fs0.route || '',
    fsLength: fs0.length ? String(fs0.length) : '',
    fsVoice: fs0.voice || '',
    fsCount: fs0.daily?.count ? String(fs0.daily.count) : '',
    fsTime: fs0.daily?.time || '',
    // What the planner's trending scan follows (forge_short.trending): one YouTube handle or search phrase per line.
    fsFollow: (fs0.trending?.channels ?? []).join('\n'),
    fsQueries: (fs0.trending?.queries ?? []).join('\n'),
    niche: channel.profile?.niche || '',
    language: channel.profile?.language || 'en',
    avoid: Array.isArray(channel.profile?.avoid)
      ? channel.profile.avoid.join('\n')
      : (channel.profile?.avoid || ''),
  };
}

export function buildChannelPayload(channel, form) {
  const {
    name,
    description,
    genre,
    customGenre,
    audioMode,
    captions,
    madeForKids,
    style,
    maxDailyPosts,
    slotsText,
    videoTypes,
    growthProfilePrompts,
    growthTopicPicking,
    youtubeChannelId,
    apiKey,
    clientId,
    clientSecret,
    niche,
    language,
    avoid,
    fsRoute,
    fsLength,
    fsVoice,
    fsCount,
    fsTime,
    fsFollow,
    fsQueries,
  } = form;

  const effectiveGenre = genre === 'custom' ? (customGenre.trim() || 'general') : genre;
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
  const dailyNew = {
    ...(typeof oldDaily.enabled === 'boolean' ? { enabled: oldDaily.enabled } : {}),
    ...(fsCount ? { count: Number(fsCount) } : {}),
    ...(fsTime ? { time: fsTime } : {}),
  };
  const lines = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);
  const follow = lines(fsFollow);
  const queries = lines(fsQueries);
  const forgeShort = {
    ...(fsRoute ? { route: fsRoute } : {}),
    ...(fsLength ? { length: Number(fsLength) } : {}),
    ...(fsVoice ? { voice: fsVoice } : {}),
    ...(Object.keys(dailyNew).length ? { daily: dailyNew } : {}),
    ...(follow.length || queries.length
      ? { trending: { ...(follow.length ? { channels: follow } : {}), ...(queries.length ? { queries } : {}) } }
      : {}),
  };

  return {
    ...(Object.keys(forgeShort).length ? { forge_short: forgeShort } : (channel?.forge_short ? { forge_short: null } : {})),
    name: name.trim(),
    description: description.trim(),
    genre: effectiveGenre,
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
    profile,
  };
}
