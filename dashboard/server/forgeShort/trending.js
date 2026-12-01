// "Make a short": what is doing well on YouTube right now, for the planner (owner, 2026-12-01: "no question list; scan the trending videos
// each time and choose something related to them"). claude-pro · claude-fable-5-2 · 2026-12-01.
// Read-only YouTube Data API calls with the channel's own sign-in or API key. Which channels and which search words are followed comes from the
// channel field forge_short.trending: no niche is written here. Titles from YouTube are untrusted text: they are cleaned, cut and only ever
// shown to the planner as a list of what viewers watch; the planner may reuse a subject, never a title's wording.
import fs from 'node:fs';
import path from 'node:path';

const API = 'https://www.googleapis.com/youtube/v3';
export const MAX_FOLLOWED = 12;
export const MAX_QUERIES = 6;
export const WINDOW_DAYS = 14;      // videos older than this are not "right now"
export const MAX_SHORT_S = 180;     // YouTube's own limit for a Short
export const KEEP = 30;             // how many videos of the followed channels the planner is shown
export const PER_CHANNEL = 6;        // one busy channel never fills the list: its fastest few are enough to see what it is doing
export const KEEP_SEARCH = 20;      // and how many from the search words (a search also returns unrelated videos, so it never crowds the followed ones out)
export const CACHE_MS = 3 * 60 * 60 * 1000; // several jobs queued together share one scan (a search costs 100 of the 10,000 daily quota units)
const HANDLE_RE = /^@[A-Za-z0-9._-]{3,30}$/;
const UC_RE = /^UC[A-Za-z0-9_-]{22}$/;

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** Strict check of forge_short.trending for the channel API. Returns the cleaned object or throws TypeError. */
export function validateTrending(value) {
  if (!plain(value)) throw new TypeError('Invalid forge_short trending');
  for (const k of Object.keys(value)) if (!['channels', 'queries'].includes(k)) throw new TypeError(`Invalid forge_short trending: unknown field "${k}"`);
  const out = {};
  if (value.channels !== undefined) {
    if (!Array.isArray(value.channels) || value.channels.length > MAX_FOLLOWED) throw new TypeError(`Invalid forge_short trending channels (a list of up to ${MAX_FOLLOWED})`);
    out.channels = value.channels.map((c) => {
      const s = String(c ?? '').trim();
      if (!HANDLE_RE.test(s) && !UC_RE.test(s)) throw new TypeError('Invalid forge_short trending channel (a YouTube handle like @name, or a channel id that starts with UC)');
      return s;
    });
  }
  if (value.queries !== undefined) {
    if (!Array.isArray(value.queries) || value.queries.length > MAX_QUERIES) throw new TypeError(`Invalid forge_short trending queries (a list of up to ${MAX_QUERIES})`);
    out.queries = value.queries.map((q) => {
      const s = clean(q, 60);
      if (s.length < 2) throw new TypeError('Invalid forge_short trending query (2 to 60 characters)');
      return s;
    });
  }
  return out;
}

/** ISO 8601 duration (PT1M5S) -> seconds. */
export function secondsOf(iso) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(iso ?? ''));
  return m ? (Number(m[1] || 0) * 86400) + (Number(m[2] || 0) * 3600) + (Number(m[3] || 0) * 60) + Number(m[4] || 0) : 0;
}

async function get(pathname, params, auth, fetchFn, signal) {
  const url = `${API}/${pathname}?${new URLSearchParams({ ...params, ...(auth?.key ? { key: auth.key } : {}) })}`;
  const res = await fetchFn(url, { headers: auth?.bearer ? { Authorization: `Bearer ${auth.bearer}` } : {}, signal });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(`YouTube (${res.status}): ${clean(data.error?.message || 'request failed', 160)}`);
  return data;
}

/** Pure: the list the planner sees. Shorts of the last WINDOW_DAYS, fastest first (views per day), one line each. */
export function rank(items, { now = Date.now(), ownChannelId = null, keep = KEEP, perChannel = Infinity } = {}) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    const id = it?.id; if (!id || seen.has(id)) continue; seen.add(id);
    if (ownChannelId && it.snippet?.channelId === ownChannelId) continue;
    const duration = secondsOf(it.contentDetails?.duration);
    const published = Date.parse(it.snippet?.publishedAt || '');
    if (!duration || duration > MAX_SHORT_S || !Number.isFinite(published)) continue;
    const ageDays = (now - published) / 86400000;
    if (ageDays < 0 || ageDays > WINDOW_DAYS) continue;
    const views = Number(it.statistics?.viewCount || 0);
    out.push({
      title: clean(it.snippet?.title, 120), channel: clean(it.snippet?.channelTitle, 60), channel_id: UC_RE.test(it.snippet?.channelId ?? '') ? it.snippet.channelId : null, views,
      age_days: Math.round(ageDays * 10) / 10, views_per_day: Math.round(views / Math.max(ageDays, 0.25)), duration_s: duration,
      found_by: it.found_by, url: `https://www.youtube.com/shorts/${id}`,
    });
  }
  const count = new Map();
  return out.sort((a, b) => b.views_per_day - a.views_per_day).filter((v) => {
    const key = v.channel_id || v.channel; const n = (count.get(key) ?? 0) + 1; count.set(key, n);
    return n <= perChannel;
  }).slice(0, keep);
}

/**
 * One scan. `settings` is the channel's forge_short.trending ({ channels, queries }). Returns { scanned_at, window_days, followed, queries,
 * videos, errors }; a part that fails is named in `errors` and the rest is still returned. Throws only when nothing at all could be read.
 */
export async function scanTrending({ settings, auth, ownChannelId = null, fetchFn = fetch, now = Date.now(), signal = undefined }) {
  const channels = settings?.channels ?? []; const queries = settings?.queries ?? [];
  if (!channels.length && !queries.length) throw new Error('This channel follows no channels and has no search words (forge_short.trending is empty).');
  if (!auth?.bearer && !auth?.key) throw new Error('This channel has no YouTube sign-in and no API key.');
  const ids = new Map(); // video id -> how it was found
  const errors = [];
  for (const ch of channels) {
    try {
      const found = await get('channels', { part: 'contentDetails', ...(UC_RE.test(ch) ? { id: ch } : { forHandle: ch }) }, auth, fetchFn, signal);
      const uploads = found.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
      if (!uploads) throw new Error('no such channel');
      const list = await get('playlistItems', { part: 'contentDetails', playlistId: uploads, maxResults: '50' }, auth, fetchFn, signal);
      for (const it of list.items ?? []) { const id = it.contentDetails?.videoId; if (id && !ids.has(id)) ids.set(id, `channel ${ch}`); }
    } catch (e) { if (signal?.aborted) throw e; errors.push(`${ch}: ${clean(e.message, 160)}`); }
  }
  const after = new Date(now - WINDOW_DAYS * 86400000).toISOString();
  for (const q of queries) {
    try {
      const found = await get('search', { part: 'id', q, type: 'video', videoDuration: 'short', order: 'viewCount', publishedAfter: after, maxResults: '25' }, auth, fetchFn, signal);
      for (const it of found.items ?? []) { const id = it.id?.videoId; if (id && !ids.has(id)) ids.set(id, `search "${q}"`); }
    } catch (e) { if (signal?.aborted) throw e; errors.push(`search "${q}": ${clean(e.message, 160)}`); }
  }
  const items = [];
  const all = [...ids.keys()];
  for (let i = 0; i < all.length; i += 50) {
    try {
      const page = await get('videos', { part: 'snippet,contentDetails,statistics', id: all.slice(i, i + 50).join(','), maxResults: '50' }, auth, fetchFn, signal);
      for (const it of page.items ?? []) items.push({ ...it, found_by: ids.get(it.id) });
    } catch (e) { if (signal?.aborted) throw e; errors.push(`video details: ${clean(e.message, 160)}`); }
  }
  const followedItems = items.filter((it) => it.found_by.startsWith('channel '));
  const videos = [...rank(followedItems, { now, ownChannelId, perChannel: PER_CHANNEL }), ...rank(items.filter((it) => !it.found_by.startsWith('channel ')), { now, ownChannelId, keep: KEEP_SEARCH, perChannel: 2 })];
  if (!videos.length && errors.length) throw new Error(errors.join('; ').slice(0, 400));
  return { scanned_at: new Date(now).toISOString(), window_days: WINDOW_DAYS, followed: channels, queries, videos, errors };
}

/** The scan for one ForgeAi channel, at most once per CACHE_MS (kept in <cacheDir>/trending_<channel id>.json). Returns null when the channel follows nothing. */
export async function trendingFor(channel, { cacheDir, authFor, fetchFn = fetch, now = Date.now(), scan = scanTrending, signal = undefined } = {}) {
  const settings = channel?.forge_short?.trending;
  if (!plain(settings) || (!(settings.channels ?? []).length && !(settings.queries ?? []).length)) return null;
  const file = path.join(cacheDir, `trending_${String(channel.id).replace(/[^A-Za-z0-9_-]/g, '_')}.json`);
  const same = (c) => JSON.stringify([c?.followed ?? [], c?.queries ?? []]) === JSON.stringify([settings.channels ?? [], settings.queries ?? []]);
  try {
    const cached = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (same(cached) && now - Date.parse(cached.scanned_at) < CACHE_MS && cached.videos?.length) return cached;
  } catch { /* no cache yet */ }
  const result = await scan({ settings, auth: await authFor(channel), ownChannelId: channel.youtube_channel_id || channel.token?.channel_id || null, fetchFn, now, signal });
  if (signal?.aborted) return null;
  try { fs.mkdirSync(cacheDir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(result, null, 1)); } catch { /* the cache is only a saving */ }
  return result;
}
