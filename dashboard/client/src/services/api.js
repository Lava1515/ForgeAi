const BASE_URL = import.meta.env?.VITE_API_BASE_URL || '';

// The one place the active channel is stored. Before 2026-12-03 App.jsx also wrote 'forgeai.channel.activeId';
// that key is read once below (copied over when this one is missing) and never written again.
export const ACTIVE_CHANNEL_KEY = 'forgeai_active_channel_id';
const LEGACY_ACTIVE_CHANNEL_KEY = 'forgeai.channel.activeId';

let currentActiveChannelId = (() => {
  try {
    const stored = localStorage.getItem(ACTIVE_CHANNEL_KEY);
    if (stored) return stored;
    const legacy = localStorage.getItem(LEGACY_ACTIVE_CHANNEL_KEY);
    if (legacy) {
      try { localStorage.setItem(ACTIVE_CHANNEL_KEY, legacy); } catch { /* storage is read-only: still use the old value */ }
      return legacy;
    }
    return 'default';
  } catch {
    return 'default';
  }
})();

export const getActiveChannelId = () => currentActiveChannelId;

export function setActiveChannelId(id) {
  currentActiveChannelId = id || 'default';
  try {
    localStorage.setItem(ACTIVE_CHANNEL_KEY, currentActiveChannelId);
  } catch {}
}

/**
 * Common fetch wrapper with JSON parsing and basic error handling
 */
export async function request(endpoint, options = {}) {
  const url = `${BASE_URL}${endpoint}`;
  const { channelId, ...fetchOptions } = options;
  const activeId = channelId === undefined ? currentActiveChannelId : channelId;
  const headers = {
    'Content-Type': 'application/json',
    ...(activeId ? { 'x-channel-id': activeId } : {}),
    ...(options.headers || {})
  };

  const response = await fetch(url, { ...fetchOptions, headers });
  
  if (!response.ok) {
    let errorMsg = `HTTP ${response.status} ${response.statusText}`;
    let errData = null;
    try {
      errData = await response.json();
      if (errData && errData.error) {
        errorMsg = errData.error;
      }
    } catch (e) {
      // Ignore parse failure, use fallback
    }
    const error = new Error(errorMsg);
    error.status = response.status;
    error.data = errData;
    throw error;
  }

  return response.json();
}

export async function getStatus() {
  return request('/api/status');
}

export async function sendControl(action, payload = {}) {
  return request('/api/control', {
    method: 'POST',
    body: JSON.stringify({ action, ...payload })
  });
}

export async function getAgy() {
  return request('/api/agy');
}

export async function setAgy(email) {
  return request('/api/agy', { method: 'PUT', body: JSON.stringify({ email }) });
}

export async function getProducts() {
  return request('/api/products');
}

// flags: any of { liked, saved, future_upload } as booleans.
export async function updateProduct(draftId, flags) {
  return request(`/api/products/${encodeURIComponent(draftId)}`, { method: 'PATCH', body: JSON.stringify(flags) });
}

export async function deleteProduct(draftId) {
  return request(`/api/products/${draftId}`, {
    method: 'DELETE'
  });
}

// Channels
export async function getChannels() {
  return request('/api/channels');
}

export async function createChannel(channelData) {
  return request('/api/channels', {
    method: 'POST',
    body: JSON.stringify(channelData)
  });
}

export async function updateChannel(id, updates) {
  return request(`/api/channels/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(updates)
  });
}

export async function deleteChannel(id) {
  return request(`/api/channels/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
}

export async function switchChannel(channelId) {
  const result = await request('/api/channels/switch', {
    method: 'POST',
    body: JSON.stringify({ channel_id: channelId }),
  });
  if (result?.active_channel_id) {
    setActiveChannelId(result.active_channel_id);
  }
  return result;
}

// replay: also receive the server's recent events first, so a reloaded page catches up on running jobs.
export function subscribeEvents(onEvent, onError, { replay = false } = {}) {
  const url = `${BASE_URL}/api/events${replay ? '?replay=1' : ''}`;
  let es = null;
  let closed = false;

  const open = async () => {
    if (closed) return;
    es = new EventSource(url);

    es.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data);
        const normalized = (parsed?.data && typeof parsed.data === 'object')
          ? { ...parsed.data, ...parsed }
          : parsed;
        if (onEvent) onEvent(normalized);
      } catch (err) {
        console.error('Failed to parse SSE event data:', err);
      }
    };

    es.onerror = (err) => {
      if (onError) onError(err);
      if (es.readyState === 2 && !closed) setTimeout(() => { if (!closed) open(); }, 5000); // CLOSED: reopen
    };
  };
  open();

  return () => {
    closed = true;
    if (es) es.close();
  };
}

export const youtubeConnectUrl = `${BASE_URL}/api/youtube/connect`;
// Signs in one named ForgeAi channel; Google asks which account to use.
export const youtubeConnectUrlFor = (channelId) => `${BASE_URL}/api/youtube/connect?channel=${encodeURIComponent(channelId)}`;

export async function getYoutubeStatus() {
  return request('/api/youtube/status');
}

// publishAt (ISO): uploaded private with YouTube's own schedule (status.publishAt); YouTube makes it public at that time.
// when: 'slot' (publishAt is the free slot the owner saw), 'time' (a time he picked) or 'now'. channelId: the ForgeAi channel it goes to.
export async function publishToYoutube(draftId, { privacy, madeForKids, tags, title, publishAt, overLimit, channelId, when }) {
  return request(`/api/youtube/publish/${encodeURIComponent(draftId)}`, { method: 'POST', body: JSON.stringify({ privacy, madeForKids, tags, title, publishAt, overLimit, channelId, when }) });
}

// The channels a draft can go to (signed in or not, next free slot of each).
export async function getPublishInfo(draftId) {
  return request(`/api/youtube/publish-info/${encodeURIComponent(draftId)}`);
}

// The Scheduled list: per channel what waits and what went public lately, and the finished videos not yet published.
export async function getYoutubeSchedule() {
  return request('/api/youtube/schedule');
}

// Clears a schedule; the video stays private (or unlisted for older schedules) on YouTube.
export async function cancelYoutubeSchedule(draftId) {
  return request(`/api/youtube/schedule/${encodeURIComponent(draftId)}/cancel`, { method: 'POST' });
}

// An upload that was cut off: action 'found' (video = the link or ID it has on YouTube) or 'retry' (it is not there, upload again).
export async function settleCutOffUpload(draftId, { action, video }) {
  return request(`/api/youtube/cutoff/${encodeURIComponent(draftId)}`, { method: 'POST', body: JSON.stringify({ action, video }) });
}

export async function suggestYoutubeTags(draftId) {
  return request(`/api/youtube/tags/${encodeURIComponent(draftId)}`, { method: 'POST' });
}

export async function getChannel(channelId) {
  return request('/api/channel', { channelId });
}

export async function scanChannel() {
  return request('/api/channel/scan', { method: 'POST' });
}

export async function testAgy() {
  return request('/api/agy/test', { method: 'POST' });
}

// Growth module reports (KAN-245)
export async function getGrowthReport(channelId) {
  const qs = channelId ? `?channel_id=${encodeURIComponent(channelId)}` : '';
  return request(`/api/growth/report${qs}`);
}

export async function refreshGrowthReport({ channelId, force = false } = {}) {
  return request('/api/growth/report/refresh', {
    method: 'POST',
    body: JSON.stringify({ channel_id: channelId, force }),
  });
}

// Growth module strategy and topic picking (KAN-247)
export async function getGrowthStrategy(channelId) {
  const qs = channelId ? `?channel_id=${encodeURIComponent(channelId)}` : '';
  return request(`/api/growth/strategy${qs}`);
}

export async function saveGrowthStrategy({ channelId, content_pillar, upload_cadence, positioning } = {}) {
  return request('/api/growth/strategy', {
    method: 'POST',
    body: JSON.stringify({ channel_id: channelId, content_pillar, upload_cadence, positioning }),
  });
}

export async function generateGrowthStrategy({ channelId, force = true } = {}) {
  return request('/api/growth/strategy/generate', {
    method: 'POST',
    body: JSON.stringify({ channel_id: channelId, force }),
  });
}

export async function getGrowthIdeas(channelId) {
  const qs = channelId ? `?channel_id=${encodeURIComponent(channelId)}` : '';
  return request(`/api/growth/ideas${qs}`);
}

export async function generateGrowthIdeas({ channelId, force = true } = {}) {
  return request('/api/growth/ideas/generate', {
    method: 'POST',
    body: JSON.stringify({ channel_id: channelId, force }),
  });
}

// Growth module A/B target channel (KAN-251)
export async function getGrowthABChannel(channelId) {
  const qs = channelId ? `?channel_id=${encodeURIComponent(channelId)}` : '';
  return request(`/api/growth/ab-channel${qs}`);
}

export async function saveGrowthABChannel({ channelId, growth_ab_channel } = {}) {
  return request('/api/growth/ab-channel', {
    method: 'POST',
    body: JSON.stringify({ channel_id: channelId, growth_ab_channel }),
  });
}

// Claude CLI account (data/claude): status, the manual login (link, then the pasted code) and a one-call test.
export async function getClaude() {
  return request('/api/claude');
}

export async function setClaudeUse(use) {
  return request('/api/claude', { method: 'PUT', body: JSON.stringify({ use }) });
}

export async function startClaudeLogin() {
  return request('/api/claude/login', { method: 'POST' });
}

export async function finishClaudeLogin(code) {
  return request('/api/claude/login/code', { method: 'POST', body: JSON.stringify({ code }) });
}

export async function testClaude() {
  return request('/api/claude/test', { method: 'POST' });
}

// "Make a short" (forge-short skill in one headless Claude session; the queue lives on the server). Nothing here publishes.
export async function getForgeShortOptions() {
  return request('/api/forge-short/options');
}

export async function listForgeShortJobs() {
  return request('/api/forge-short/jobs');
}

export async function getForgeShortJob(id) {
  return request('/api/forge-short/jobs/' + encodeURIComponent(id));
}

export async function startForgeShortJob(body) {
  return request('/api/forge-short/jobs', { method: 'POST', body: JSON.stringify(body) });
}

// The same video with another narrator (the picture is not built again). -> { job }
export async function redoForgeShortVoice(draft, voice) {
  return request('/api/forge-short/revoice', { method: 'POST', body: JSON.stringify({ draft, voice }) });
}

export async function cancelForgeShortJob(id) {
  return request('/api/forge-short/jobs/' + encodeURIComponent(id) + '/cancel', { method: 'POST' });
}

export async function resumeForgeShortJob(id) {
  return request('/api/forge-short/jobs/' + encodeURIComponent(id) + '/resume', { method: 'POST' });
}

export const forgeShortFileUrl = (id, kind) => `${BASE_URL}/api/forge-short/jobs/${encodeURIComponent(id)}/${kind}`;
