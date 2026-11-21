import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { askGemini, GEMINI_LITE_MODEL } from './gemini.js';
import { sendGeneric5xx } from './redact.js';
import { getAllChannels, getActiveChannel, getChannelToken, saveChannelToken, getChannelById, safeChildDir, isSafeId, setChannelYoutubeChannelId } from './channelsManager.js';
import { channelSlots, nextFreeSlot, slotProblem, takenTimes, localDay } from './publishSlots.js';
import { readCostSummary } from '../perf/creationCost.js';
import { autoReleaseTick, readReleaseLog } from './autoRelease.js';
import { syncUploaderResults } from './uploader.js';

// YouTube publishing: one-time OAuth sign-in (uploads need the channel owner's consent; API keys can't upload),
// then resumable uploads of finished video drafts.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = process.env.FORGEAI_ROOT || path.resolve(__dirname, '../../../');
const DRAFTS_DIR = process.env.FORGEAI_DRAFTS_DIR || path.join(REPO_ROOT, 'output/drafts');
const TOKEN_FILE = process.env.YOUTUBE_TOKEN_FILE || path.join(REPO_ROOT, 'data/youtube_token.json');
const REDIRECT_URI = process.env.YOUTUBE_REDIRECT_URI || 'http://localhost:3000/api/youtube/callback';
// Full youtube scope: needed to schedule (status.publishAt) and to cancel a schedule or check its state with videos.update/list.
const FULL_SCOPE = 'https://www.googleapis.com/auth/youtube';
const canSchedule = (token) => String(token?.scope || '').split(' ').includes(FULL_SCOPE);
const MAX_SCHEDULE_DAYS = 60;
export const PRIVACY = ['private', 'unlisted', 'public'];

const STATE_TTL_MS = 15 * 60 * 1000; // a sign-in link is good for 15 minutes
const pendingStates = new Map(); // OAuth CSRF guard: state -> { channelId, at (ms) }
export const signInStatesWaiting = () => pendingStates.size; // for the test: expired links are dropped as new ones are made
export const publishing = new Set(); // drafts mid-upload or mid-send (routes/uploader.js shares it), so one video never leaves twice

const clientId = () => process.env.YOUTUBE_CLIENT_ID;
const clientSecret = () => process.env.YOUTUBE_CLIENT_SECRET;

export function readToken(req = null, draftChannelId = null) {
  // A scheduled draft belongs to its recorded channel, regardless of the UI's active channel.
  if (draftChannelId) {
    const targetToken = getChannelToken(draftChannelId);
    return targetToken?.refresh_token ? targetToken : null;
  }
  if (req) {
    const channel = getActiveChannel(req);
    if (channel?.id) {
      const channelTok = getChannelToken(channel.id);
      if (channelTok?.refresh_token) return channelTok;
    }
  }
  return readLegacyToken();
}

function readLegacyToken() {
  try {
    return JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));
  } catch {
    return null;
  }
}

// The ForgeAi channel a video that was already uploaded belongs to: the one recorded when it went up.
export const channelOfVideo = (meta) => meta.youtube?.channel_id || meta.channel_id || null;

// The sign-in for any call about an already uploaded video (cancel, status check, release): the recorded channel's own token, never the
// dashboard's active channel and never another channel's. The legacy single-token file is used ONLY by old drafts that carry no channel at
// all (they were uploaded before ForgeAi had channels, so the 'default' channel was the only sign-in there was).
// -> { token } | { error, code, status }
export function tokenForVideo(meta) {
  const id = channelOfVideo(meta);
  if (!id) {
    const token = getChannelToken('default') || readLegacyToken();
    return token?.refresh_token ? { token } : { error: 'This video has no channel recorded and the old single sign-in is gone: connect YouTube, then try again.', code: 'not_connected', status: 401 };
  }
  const token = getChannelToken(id);
  if (!token?.refresh_token) {
    const name = getChannelById(id)?.name || id;
    return { error: `This video is on the channel "${name}", and that channel is not connected. Connect YouTube for "${name}" first.`, code: 'not_connected', status: 401 };
  }
  const expected = meta.youtube?.youtube_channel_id;
  if (expected && token.channel_id && token.channel_id !== expected) {
    return { error: `The sign-in saved for "${getChannelById(id)?.name || id}" is not the YouTube channel this video is on (${expected}). Connect YouTube for that channel with the right account.`, code: 'wrong_account', status: 409 };
  }
  return { token };
}

async function googleToken(params) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId(), client_secret: clientSecret(), ...params }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`Google sign-in failed: ${data.error_description || data.error || res.status}`);
    // invalid_grant on a saved sign-in: Google no longer accepts it (expired, or access was withdrawn). Only a new Connect fixes it.
    if (data.error === 'invalid_grant' && params.grant_type === 'refresh_token') err.code = 'signin_expired';
    throw err;
  }
  return data;
}

// A saved sign-in counts only until Google refuses it; a refused one stays on file marked expired_at, and a new Connect replaces it.
const signedIn = (token) => Boolean(token?.refresh_token && !token.expired_at);
const expiredWords = (name) => `The YouTube sign-in for "${name}" has expired or was withdrawn at Google. Nothing was sent. Press Connect YouTube for "${name}" and sign in again.`;
// Google refused a channel's saved sign-in: remember it, so every page shows the channel as not signed in, and answer in plain words.
function answerSignInExpired(res, channelId) {
  const token = channelId ? getChannelToken(channelId) : null;
  if (token?.refresh_token && !token.expired_at) saveChannelToken(channelId, { ...token, expired_at: new Date().toISOString() });
  const name = getChannelById(channelId)?.name || channelId || 'this channel';
  return res.status(401).json({ code: 'not_connected', error: expiredWords(name) });
}

async function googleError(res) {
  const data = await res.json().catch(() => ({}));
  const reason = data.error?.errors?.[0]?.reason;
  return `YouTube HTTP ${res.status}${reason ? ` (${reason})` : ''}: ${data.error?.message || res.statusText}`;
}

const clean = (s = '') => String(s).replace(/[<>]/g, '').trim();

// YouTube tags: no "#", no spaces or punctuation, deduped (case-insensitive).
// YouTube ignores every description hashtag past 15, and caps tags at 500 characters in total.
export function normalizeTags(list = []) {
  const seen = new Set();
  const tags = [];
  for (const raw of list) {
    const tag = String(raw).replace(/[^\p{L}\p{N}_]/gu, '');
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    tags.push(tag);
  }
  const fitted = [];
  let chars = 0;
  for (const tag of tags.slice(0, 15)) {
    if ((chars += tag.length + 1) > 500) break;
    fitted.push(tag);
  }
  return fitted;
}

export const AI_NOTICE = '(Visual simulation and narration created with the assistance of 3D modeling and AI.)';
export const DEFAULT_MAX_DAILY_POSTS = 2;

const CALENDAR_WORDS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'ינואר', 'פברואר', 'מרץ', 'מרס', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר', 'ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const CLOCK_WORDS = new Set(['t', 'z', 'st', 'nd', 'rd', 'th', 'am', 'pm', 'utc', 'gmt', 'יום', '年', '月', '日', '時', '分', '秒']);
// A token counts as a real word unless it is digits, a clock mark, or a calendar name (full, or an abbreviation of 3+ letters; Hebrew may carry the prefix ב).
function isRealWord(token) {
  const t = token.toLowerCase();
  if (/^\p{N}+$/u.test(t) || CLOCK_WORDS.has(t)) return false;
  const forms = [t, t.replace(/^ב/u, '')];
  return !forms.some((f) => f.length >= 3 && CALENDAR_WORDS.some((w) => w.startsWith(f)) || CALENDAR_WORDS.includes(f));
}

// Return a user-facing error, or null when a draft's editable listing title is suitable to upload.
export function uploadTitleError(value, draftId) {
  const title = clean(value);
  if (!title) return 'Add a title before uploading this video.';
  if (title.length > 100) return 'The title must be 100 characters or fewer.';
  if (title === String(draftId ?? '')) return 'Replace the draft ID with a title that describes the video.';
  // A title with no real word is refused: only digits, separators, month or weekday names (English and Hebrew), clock marks.
  const words = title.replace(/(\p{N})(?=\p{L})|(\p{L})(?=\p{N})/gu, '$1$2 ').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  if (!words.some(isRealWord)) return 'Use a descriptive title; a date, a time or digits alone cannot be uploaded.';
  return null;
}

// Title/description/tags from the draft's metadata; YouTube rejects < and > in titles.
// tags: the user's chosen tags; defaults to the draft's own hashtags.
export function buildSnippet(meta, tags, language = 'en') {
  const listing = meta.listing_copy || {};
  const chosen = normalizeTags(tags || [...(meta.social?.hashtags || []), ...(listing.tags || [])]);
  const title = clean(listing.title || meta.product?.title || meta.social?.caption || '');
  const narration = clean(meta.script || '');
  // First line: one sentence saying what the video shows. Not repeated when the narration already opens with it.
  const lead = clean(listing.description || '') || narration || title;
  const firstSentence = lead.split(/(?<=[.!?])\s+/u)[0].slice(0, 150);
  const summary = narration.startsWith(firstSentence) ? '' : (/[.!?]$/u.test(firstSentence) ? firstSentence : `${firstSentence}.`);
  const hashtags = chosen.slice(0, 5).map((t) => `#${t}`).join(' ');
  const description = [summary, narration, AI_NOTICE, hashtags].filter(Boolean).join('\n\n').slice(0, 5000);
  const snippet = { title, description, tags: chosen, categoryId: '24', defaultLanguage: language || 'en' };
  snippet.defaultAudioLanguage = language || 'en';
  return snippet;
}

const YT_CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// The ForgeAi channel a request is about: ?channel=<id> (a plain id of a channel that exists), else the active one.
// -> { channel } or { error, code }.
function channelFromRequest(req, wanted = req.query?.channel) {
  if (wanted !== undefined && wanted !== '') {
    if (!isSafeId(wanted)) return { error: 'That is not a channel id.', code: 400 };
    const found = (getAllChannels() || []).find((c) => c.id === wanted);
    return found ? { channel: found } : { error: `There is no channel "${wanted}" in ForgeAi.`, code: 404 };
  }
  return { channel: getActiveChannel(req) };
}

export function youtubeStatusHandler(req, res) {
  const picked = channelFromRequest(req);
  if (picked.error) return res.status(picked.code).json({ error: picked.error });
  // A channel's own sign-in only: another channel's token is never shown as this one's.
  const token = picked.channel?.id ? getChannelToken(picked.channel.id) : readToken(req);
  res.json({
    configured: Boolean(clientId() && clientSecret()),
    connected: signedIn(token),
    channel: token?.channel || null,
    channel_id: token?.channel_id || null,
    can_schedule: canSchedule(token),
  });
}

// GET /api/youtube/connect?channel=<id>: signs in the named ForgeAi channel (the active one when none is named).
// Google asks which account every time, so a channel is never signed in with whatever account the browser was already in.
export function youtubeConnectHandler(req, res) {
  if (!clientId() || !clientSecret()) return res.status(400).send('Set YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET in .env, then restart the dashboard.');
  const picked = channelFromRequest(req);
  if (picked.error) return res.status(picked.code).send(picked.error);
  const state = crypto.randomBytes(16).toString('hex');
  const nowMs = Date.now();
  for (const [key, v] of pendingStates) if (nowMs - v.at > STATE_TTL_MS) pendingStates.delete(key); // expired links are dropped as new ones are made
  pendingStates.set(state, { channelId: picked.channel?.id || 'default', at: nowMs });
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: clientId(), redirect_uri: REDIRECT_URI, response_type: 'code', scope: FULL_SCOPE,
    access_type: 'offline', prompt: 'consent select_account', state,
  });
  res.redirect(url.toString());
}

function connectPage(res, status, title, lines) {
  res.status(status).type('html').send(`<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><body style="font:16px system-ui;max-width:40rem;margin:3rem auto;padding:0 1rem"><h1 style="font-size:1.3rem">${esc(title)}</h1>${lines.map((l) => `<p>${esc(l)}</p>`).join('')}<p><a href="/">Back to ForgeAi</a></p></body>`);
}

export async function youtubeCallbackHandler(req, res) {
  const { code, state, error } = req.query;
  if (error) return connectPage(res, 200, 'YouTube was not connected', [`Google answered: ${error}.`]);
  const pending = state ? pendingStates.get(state) : null;
  if (state) pendingStates.delete(state); // a state is used once, valid or not
  if (!pending || Date.now() - pending.at > STATE_TTL_MS) return res.status(400).send('This sign-in link expired. Click "Connect YouTube" again.');
  const targetChannelId = pending.channelId;
  try {
    const token = await googleToken({ code, grant_type: 'authorization_code', redirect_uri: REDIRECT_URI });
    if (!token.refresh_token) throw new Error('Google returned no refresh token. Remove ForgeAI at myaccount.google.com/permissions and connect again.');
    const channelRes = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
      headers: { Authorization: `Bearer ${token.access_token}` },
    });
    const channelItem = channelRes.ok ? (await channelRes.json()).items?.[0] : null;
    const channel = channelItem?.snippet?.title || null;
    const channel_id = channelItem?.id || null;
    // The sign-in must be the YouTube channel this ForgeAi channel is: otherwise nothing is saved.
    const forge = getChannelById(targetChannelId);
    const expected = String(forge?.youtube_channel_id || '').trim();
    if (!channel_id) {
      return connectPage(res, 200, 'YouTube was not connected', ['Google gave no YouTube channel for that account, so nothing was saved. Sign in with the account that owns the channel.']);
    }
    if (expected && expected !== channel_id) {
      return connectPage(res, 200, 'Wrong YouTube channel: nothing was saved', [
        `You signed in as the YouTube channel "${channel || '(no name)'}" (${channel_id}).`,
        `The ForgeAi channel "${forge?.name || targetChannelId}" expects the YouTube channel ${expected}.`,
        'Go back, press Connect YouTube again, and choose the account that owns the right channel.',
      ]);
    }
    // One YouTube channel is one ForgeAi channel: a sign-in whose YouTube channel another ForgeAi channel already has is never saved,
    // and never copied into this channel's empty YouTube Channel ID.
    const holder = (getAllChannels() || []).find((c) => c?.id && c.id !== targetChannelId && String(c.youtube_channel_id || '').trim() === channel_id);
    if (holder) {
      return connectPage(res, 200, 'This YouTube channel belongs to another ForgeAi channel: nothing was saved', [
        `You signed in as the YouTube channel "${channel || '(no name)'}" (${channel_id}).`,
        `The ForgeAi channel "${holder.name || holder.id}" already has that YouTube channel, so "${forge?.name || targetChannelId}" cannot use it too.`,
        'Go back, press Connect YouTube again, and choose the account that owns the right channel.',
      ]);
    }
    const tokenPayload = { refresh_token: token.refresh_token, scope: token.scope, channel, channel_id };
    // Only this ForgeAi channel's own sign-in is written (the legacy file follows the active channel inside saveChannelToken).
    saveChannelToken(targetChannelId, tokenPayload);
    if (!expected) setChannelYoutubeChannelId(targetChannelId, channel_id); // the sign-in tells us which channel this is
    connectPage(res, 200, 'YouTube connected', [`"${forge?.name || targetChannelId}" is now signed in as the YouTube channel "${channel || channel_id}" (${channel_id}).`]);
  } catch (err) {
    sendGeneric5xx(req, res, 502, err);
  }
}

export function youtubeDisconnectHandler(req, res) {
  const channel = getActiveChannel(req);
  if (channel?.id) {
    saveChannelToken(channel.id, null);
  }
  fs.rmSync(TOKEN_FILE, { force: true });
  res.json({ connected: false });
}

function readDraft(id) {
  const draftId = path.basename(id);
  const folder = safeChildDir(DRAFTS_DIR, draftId);
  if (!folder) return { draftId, meta: null }; // '..' and friends: path.basename() keeps them (KAN-427 F1)
  const metaPath = path.join(folder, 'metadata.json');
  try {
    return { draftId, folder, metaPath, meta: JSON.parse(fs.readFileSync(metaPath, 'utf8')) };
  } catch {
    return { draftId, meta: null };
  }
}

// Topic-specific tags from Gemini (the drafts' own hashtags are generic: #storytime, #fyp...).
export async function youtubeSuggestTagsHandler(req, res) {
  const { draftId, meta } = readDraft(req.params.draftId);
  if (!meta) return res.status(404).json({ error: `Draft "${draftId}" not found` });
  const title = meta.listing_copy?.title || meta.product?.title || '';
  const script = String(meta.script || meta.listing_copy?.description || '').slice(0, 1500);
  try {
    const channel = getActiveChannel(req);
    const growthEnabled = channel?.growth_profile_prompts === true;
    const growthGuidance = growthEnabled ? `\nSEO metadata guidance: write a searchable 20-40 character title with the primary keyword first; make the first 125 description characters carry the topic and value; suggest 3-5 relevant hashtags; return 10-12 relevant tags.` : '';
    const raw = await askGemini(`Suggest YouTube Shorts tags for this video.${growthGuidance}\nTitle: ${title}\nVoice-over: ${script}\n\nReturn ONLY JSON: {"tags": ["..."]} with 10-12 tags. No "#", no spaces inside a tag (join words: dyatlovpass).\nMix: 4-5 about the exact subject (names, places, events), 3-4 for the wider niche, 2-3 broad terms people search.\nNo "fyp", "viral" or "foryou" (they do nothing on YouTube). English, lowercase.`, { model: GEMINI_LITE_MODEL });
    if (!raw) return res.status(503).json({ error: 'GEMINI_API_KEY is not set.' });
    const tags = normalizeTags(Array.isArray(raw.tags) ? raw.tags : []);
    if (tags.length < 2) throw new Error('Gemini returned no usable tags');
    res.json({ tags });
  } catch (err) {
    sendGeneric5xx(req, res, 502, err);
  }
}

// publishAt: YouTube's own scheduling. Per the videos resource docs (status.publishAt), it can be set only while privacyStatus is
// 'private' and the video was never published, so a scheduled upload is sent as private + publishAt and YouTube makes it public itself.
// (Older records scheduled as unlisted and flipped locally by releaseDue(); that path stays for them.)
export function parsePublishAt(value, now = Date.now()) {
  if (value == null || value === '') return { at: null };
  const at = new Date(value);
  if (Number.isNaN(at.getTime()) || at.getTime() <= now || at.getTime() > now + MAX_SCHEDULE_DAYS * 86400000) {
    return { error: `Schedule time must be in the next ${MAX_SCHEDULE_DAYS} days.` };
  }
  return { at: at.toISOString() };
}

// YouTube's altered/synthetic content flag (videos.insert status.containsSyntheticMedia, Oct 2024) for AI-made drafts.
export const uploadStatus = (meta, privacy, madeForKids, publishAt = null) => ({
  privacyStatus: privacy,
  ...(publishAt && { publishAt }),
  selfDeclaredMadeForKids: madeForKids,
  ...(meta.ai_disclosure && { containsSyntheticMedia: true }),
});

// The local calendar day a draft goes (or went) public: its schedule time, or its upload time for a direct public upload.
// Local = the dashboard machine's wall clock, the same day function publishSlots.js uses, so "2 a day" means one thing everywhere.
// A removed video (gone from YouTube) never counts.
const releaseDay = (meta) => {
  if (meta.youtube?.removed_at) return '';
  const at = Date.parse(meta.youtube?.publish_at || (meta.youtube?.privacy === 'public' && meta.youtube?.published_at) || '');
  return Number.isFinite(at) ? localDay(at) : '';
};

// Growth cap (one niche, steady pace): at most `max` releases per channel per local day -> null, or that day and the next free day's time.
export function capCheck(drafts, channelId, at, max) {
  const used = (day) => drafts.filter(({ meta }) => (meta.channel_id || 'default') === channelId && releaseDay(meta) === day).length;
  const base = new Date(at);
  const day = localDay(base.getTime());
  if (used(day) < max) return null;
  for (let d = 1; d <= MAX_SCHEDULE_DAYS; d++) {
    // The same wall-clock time d days later (not +24 h each: a clock change would land the check on the wrong day).
    const next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + d, base.getHours(), base.getMinutes(), base.getSeconds(), base.getMilliseconds());
    if (used(localDay(next.getTime())) < max) return { day, next: next.toISOString() };
  }
  return { day, next: null };
}

// Asks YouTube which channel the sign-in really is, and refuses when it is not the one the ForgeAi channel expects.
// Run before every upload from the Publish box: a token saved under the wrong channel must never carry a video.
export async function verifySignInChannel(accessToken, expectedId, forgeName = '') {
  const r = await fetch('https://www.googleapis.com/youtube/v3/channels?part=id,snippet&mine=true', { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!r.ok) throw Object.assign(new Error(`Could not check which YouTube channel this sign-in belongs to, so nothing was uploaded. ${await googleError(r)}`), { code: 'verify_failed', status: 502 });
  const item = (await r.json().catch(() => ({})))?.items?.[0];
  if (!item?.id || item.id !== expectedId) {
    throw Object.assign(new Error(`This sign-in is the YouTube channel "${item?.snippet?.title || 'unknown'}" (${item?.id || 'no id'}), but ${forgeName ? `"${forgeName}"` : 'this channel'} is ${expectedId}. Nothing was uploaded. Press Connect YouTube for this channel and choose the right account.`), { code: 'wrong_account', status: 409 });
  }
  return { id: item.id, title: item.snippet?.title || null };
}

// The video resource YouTube answered with -> meta.youtube. `a` carries what was decided when the upload started (the draft's upload_attempt).
function recordYoutube(meta, uploaded, a) {
  meta.youtube = {
    video_id: uploaded.id,
    url: `https://www.youtube.com/shorts/${uploaded.id}`,
    privacy: uploaded.status?.privacyStatus || a.privacy,
    published_at: new Date().toISOString(),
    made_for_kids: a.made_for_kids,
    ...(a.publish_at && { publish_at: a.publish_at, publish_mode: 'youtube' }),
    ...(a.tracked && { channel_id: a.channel_id, youtube_channel_id: a.youtube_channel_id, channel_name: a.channel_name, sha256: a.sha256 }),
  };
  if (a.tracked) meta.channel_id = a.channel_id; // the library shows where the video went, and its schedule is cancelled with this channel's sign-in
  delete meta.future_upload_at;
  delete meta.upload_attempt;
}

const CUT_OFF_WORDS = 'The upload was cut off, so this video may or may not be on YouTube. Look in YouTube Studio, then choose "It is on YouTube" (paste its link) or "It is not there, upload again" in the Publish box.';
const saveMeta = (metaPath, meta) => fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));

// The upload itself (resumable insert), shared by the Publish button and auto release. Records meta.youtube and saves it.
// `target` (the Publish button only): { channelId, youtubeChannelId, name, sha256 }: the sign-in is checked against that YouTube channel
// first, and the draft then records where it went (meta.channel_id and meta.youtube).
// Before the video bytes go out the draft records meta.upload_attempt (time, channel, file hash, session address). If the bytes then fail to
// arrive, or the server stops, the mark stays: the draft is "upload cut off", keeps its slot and is never uploaded again until the owner decides.
async function uploadDraftVideo({ folder, metaPath, meta, token, tags, privacy, madeForKids, language, scheduledAt, target = null }) {
  const { access_token: accessToken } = await googleToken({ refresh_token: token.refresh_token, grant_type: 'refresh_token' });
  if (target) await verifySignInChannel(accessToken, target.youtubeChannelId, target.name);
  const video = fs.readFileSync(path.join(folder, path.basename(meta.video_file)));
  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': 'video/mp4',
      'X-Upload-Content-Length': String(video.length),
    },
    body: JSON.stringify({ snippet: buildSnippet(meta, tags, language), status: uploadStatus(meta, privacy, madeForKids, scheduledAt) }),
  });
  if (!init.ok) throw new Error(await googleError(init));
  const session = init.headers.get('location');
  const attempt = {
    state: 'started', started_at: new Date().toISOString(), tracked: Boolean(target),
    channel_id: target?.channelId || meta.channel_id || 'default', youtube_channel_id: target?.youtubeChannelId || token.channel_id || null, channel_name: target?.name || null,
    sha256: target?.sha256 || crypto.createHash('sha256').update(video).digest('hex'), bytes: video.length,
    privacy, made_for_kids: madeForKids, publish_at: scheduledAt || null, session_url: session,
  };
  meta.upload_attempt = attempt;
  saveMeta(metaPath, meta); // written BEFORE the bytes go out: whatever happens next, the draft knows an upload began
  const cutOff = (err) => { meta.upload_attempt = { ...attempt, state: 'cut_off', cut_off_at: new Date().toISOString(), reason: String(err?.message || err).slice(0, 300) }; saveMeta(metaPath, meta); return Object.assign(err instanceof Error ? err : new Error(String(err)), { code: 'cut_off' }); };
  let uploaded;
  try {
    const upload = await fetch(session, { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: video });
    if (!upload.ok) {
      const message = await googleError(upload);
      if (upload.status < 500 && upload.status !== 408) { delete meta.upload_attempt; saveMeta(metaPath, meta); throw new Error(message); } // YouTube plainly refused it: nothing is there
      throw cutOff(new Error(message));
    }
    uploaded = await upload.json();
    if (!uploaded?.id) throw new Error('YouTube answered without a video id');
  } catch (err) {
    if (err.code === 'cut_off' || !meta.upload_attempt) throw err; // refused outright (mark cleared) or already marked
    throw cutOff(err); // the connection dropped, or the answer was unreadable: the video may be there
  }
  recordYoutube(meta, uploaded, attempt);
  saveMeta(metaPath, meta);
  return meta.youtube;
}

// Asks YouTube's resumable session what it holds, when that settles a cut-off upload without asking the owner.
// 200/201 = the whole video arrived (record it). 308 = YouTube has only part of it, so no video exists (clear the mark). Anything else: unknown.
async function settleCutOff({ metaPath, meta }) {
  const a = meta.upload_attempt;
  if (!a?.session_url || !/^https:\/\//.test(a.session_url)) return 'unknown';
  try {
    const r = await fetch(a.session_url, { method: 'PUT', headers: { 'Content-Range': `bytes */${a.bytes}`, 'Content-Length': '0' } });
    if (r.status === 200 || r.status === 201) {
      const uploaded = await r.json().catch(() => null);
      if (!uploaded?.id) return 'unknown';
      recordYoutube(meta, uploaded, a);
      saveMeta(metaPath, meta);
      return 'recorded';
    }
    if (r.status === 308) { delete meta.upload_attempt; saveMeta(metaPath, meta); return 'cleared'; }
  } catch { /* the owner decides */ }
  return 'unknown';
}

const sha256File = (file) => new Promise((resolve, reject) => {
  const hash = crypto.createHash('sha256');
  fs.createReadStream(file).on('error', reject).on('data', (c) => hash.update(c)).on('end', () => resolve(hash.digest('hex')));
});
const hashCache = new Map(); // "path|size|mtime" -> sha256, so an old draft's file is read once per run
async function cachedHash(file) {
  const st = fs.statSync(file);
  const key = `${file}|${st.size}|${st.mtimeMs}`;
  if (!hashCache.has(key)) hashCache.set(key, await sha256File(file));
  return hashCache.get(key);
}

// The same video file already uploaded to (or waiting at the uploader for) this YouTube channel -> that draft's id, else null.
// Older records carry no hash: their file is hashed once.
export async function findDuplicateUpload({ drafts, sha256, youtubeChannelId, selfId }) {
  for (const { draftId, folder, meta } of drafts) {
    if (draftId === selfId) continue; // the draft itself: "already published" is guarded separately (and force replaces its own record)
    const forge = getChannelById(meta.channel_id || 'default');
    if (meta.youtube?.video_id && !meta.youtube.removed_at) {
      const there = meta.youtube.youtube_channel_id || forge?.youtube_channel_id;
      if (there !== youtubeChannelId) continue;
      let hash = meta.youtube.sha256;
      if (!hash && meta.video_file) { try { hash = await cachedHash(path.join(folder, path.basename(meta.video_file))); } catch { continue; } }
      if (hash === sha256) return draftId;
    }
    if (meta.upload_attempt?.sha256 === sha256 && meta.upload_attempt.youtube_channel_id === youtubeChannelId) return draftId; // cut off: it may be on YouTube
    if (meta.uploader?.sha256 === sha256 && meta.uploader.youtube_channel_id === youtubeChannelId && !['refused', 'removed', 'cancelled', 'gone'].includes(meta.uploader.state)) return draftId;
  }
  return null;
}

// Drafts mid-upload: their slot is held although their record is not written yet (draftId -> { channelId, at ms }).
const inFlight = new Map();
// What a channel's calendar holds: its drafts' records plus the uploads running right now (never the draft asking).
function takenFor(channelId, selfId = null, drafts = allDrafts(), now = Date.now()) {
  const running = [...inFlight].filter(([id, v]) => v.channelId === channelId && id !== selfId).map(([, v]) => v.at);
  const channel = getChannelById(channelId);
  const plan = { slots: channelSlots(channel), limit: dailyLimitOf(channel), now }; // places what waits at the old uploader
  return [...takenTimes(drafts.filter((d) => d.draftId !== selfId), channelId, plan), ...running];
}
function dailyLimitOf(channel) { return Number(channel?.max_daily_posts) || DEFAULT_MAX_DAILY_POSTS; }

// What the Publish box shows: every ForgeAi channel with its YouTube name, whether it is signed in, and its next free slot.
export function channelChoices(drafts, now = Date.now(), selfId = null) {
  return (getAllChannels() || []).filter((c) => c?.id).map((c) => {
    const token = getChannelToken(c.id);
    const connected = signedIn(token);
    const expected = String(c.youtube_channel_id || '').trim();
    const slots = channelSlots(c);
    const limit = dailyLimitOf(c);
    const next = connected ? nextFreeSlot({ slots, limit, taken: takenFor(c.id, selfId, drafts, now), now }) : null;
    return {
      id: c.id, name: c.name, youtube_channel_id: expected || null, youtube_name: token?.channel || null,
      connected, can_schedule: canSchedule(token),
      mismatch: Boolean(connected && expected && token?.channel_id && token.channel_id !== expected),
      slots, daily_limit: limit, next_slot: next ? new Date(next).toISOString() : null,
    };
  });
}

// GET /api/youtube/publish-info/:draftId -> { draft_channel, channels: [...] }
export function youtubePublishInfoHandler(req, res) {
  const { draftId, meta } = readDraft(req.params.draftId);
  if (!meta) return res.status(404).json({ error: `Draft "${draftId}" not found` });
  const channels = channelChoices(allDrafts(), Date.now(), draftId);
  const own = meta.channel_id || getActiveChannel(req)?.id || 'default';
  res.json({ draft_channel: channels.some((c) => c.id === own) ? own : (channels[0]?.id || null), channels, configured: Boolean(clientId() && clientSecret()), cut_off: cutOffOf(draftId, meta) });
}

// What the Publish box shows for an upload that began and never finished (no session address, no hash): null when there is none.
// A mark of state 'started' counts as cut off unless this server is uploading that draft right now.
function cutOffOf(draftId, meta, uploadingNow = publishing.has(draftId)) {
  const a = meta.upload_attempt;
  if (!a || meta.youtube?.video_id || (a.state === 'started' && uploadingNow)) return null;
  return { started_at: a.started_at, cut_off_at: a.cut_off_at || null, channel_id: a.channel_id, channel_name: a.channel_name || getChannelById(a.channel_id)?.name || null, publish_at: a.publish_at, privacy: a.privacy, reason: a.reason || null };
}

// Where a publish request goes: the channel named in the request, else the draft's own, else the active one.
function publishTarget(req, meta) {
  const named = req.body?.channelId;
  if (named !== undefined && named !== null && named !== '') {
    if (!isSafeId(named)) return { error: 'That is not a channel id.', code: 400 };
    const found = getChannelById(named);
    return found ? { channel: found } : { error: `There is no channel "${named}" in ForgeAi.`, code: 400 };
  }
  const id = meta.channel_id || getActiveChannel(req)?.id || 'default';
  const found = getChannelById(id);
  return found ? { channel: found } : { error: `There is no channel "${id}" in ForgeAi.`, code: 400 };
}

// POST /api/youtube/publish/:draftId. Only the owner's button calls this; nothing else sends a video.
// body: { channelId?, when: 'slot' | 'time' | 'now', publishAt?, privacy?, title?, tags?, madeForKids?, overLimit? }
//   slot: publishAt must be a free slot of the chosen channel (what the owner saw); time: any time in the next 60 days; now: public at once.
export async function youtubePublishHandler(req, res) {
  const when = ['slot', 'time', 'now'].includes(req.body?.when) ? req.body.when : (req.body?.publishAt ? 'time' : 'now');
  const scheduled = when === 'now' ? { at: null } : parsePublishAt(req.body?.publishAt);
  if (scheduled.error) return res.status(400).json({ error: scheduled.error });
  if (when !== 'now' && !scheduled.at) return res.status(400).json({ error: 'Choose a time to publish at.' });
  const privacy = scheduled.at ? 'private' : PRIVACY.includes(req.body?.privacy) ? req.body.privacy : 'public';
  const tags = Array.isArray(req.body?.tags) ? req.body.tags.slice(0, 50) : undefined;
  const { draftId, folder, metaPath, meta } = readDraft(req.params.draftId);
  if (!meta) return res.status(404).json({ error: `Draft "${draftId}" not found` });
  if (!meta.video_file) return res.status(400).json({ error: 'This draft has no video to publish.' });
  if (meta.youtube?.video_id && !meta.youtube.removed_at && req.body?.force !== true) return res.status(409).json({ error: 'Already published to YouTube. Set force to true to upload this draft again.', youtube: meta.youtube });
  // A draft handed to the separate uploader goes out there, not here too.
  if (meta.uploader && !['refused', 'removed'].includes(meta.uploader.state)) return res.status(409).json({ error: 'This video was sent to the uploader. Remove it on the uploader page before publishing it from here.' });
  // The same fallback chain buildSnippet uses; an empty typed title falls back to the draft's own.
  const requestedTitle = (typeof req.body?.title === 'string' && clean(req.body.title)) || meta.listing_copy?.title || meta.product?.title || meta.social?.caption;
  const titleError = uploadTitleError(requestedTitle, draftId);
  if (titleError) return res.status(400).json({ error: titleError });
  // Made for kids: the draft's made_for_kids flag is the default; an explicit body value still wins.
  const madeForKids = req.body?.madeForKids === undefined ? Boolean(meta.made_for_kids) : req.body.madeForKids === true;

  // The video goes to exactly one channel: the one chosen here, with that channel's own sign-in, YouTube id and limit.
  const picked = publishTarget(req, meta);
  if (picked.error) return res.status(picked.code).json({ error: picked.error });
  const channel = picked.channel;
  const youtubeChannelId = String(channel.youtube_channel_id || '').trim();
  if (!YT_CHANNEL_ID.test(youtubeChannelId)) return res.status(400).json({ error: `The channel "${channel.name}" has no YouTube Channel ID yet. Press Connect YouTube for it (the sign-in fills it in), or type it in the channel settings.` });
  const token = getChannelToken(channel.id);
  if (!token?.refresh_token) return res.status(401).json({ code: 'not_connected', error: `Connect YouTube for "${channel.name}" first.` });
  if (token.expired_at) return res.status(401).json({ code: 'not_connected', error: expiredWords(channel.name) });
  if (token.channel_id && token.channel_id !== youtubeChannelId) {
    return res.status(409).json({ code: 'wrong_account', error: `"${channel.name}" is signed in as the YouTube channel "${token.channel || token.channel_id}" (${token.channel_id}) but is ${youtubeChannelId}. Nothing was uploaded. Press Connect YouTube for this channel and choose the right account.` });
  }
  if (scheduled.at && !canSchedule(token)) {
    return res.status(401).json({ error: 'Scheduling needs more YouTube access. Disconnect and connect YouTube again.' });
  }
  if (publishing.has(draftId)) return res.status(409).json({ error: 'This video is already uploading.' });

  // From here to the end nothing else can start this draft; every exit goes through the finally.
  publishing.add(draftId);
  try {
    // An earlier upload of this draft began and never finished: nothing is sent again until the owner decides (or YouTube settles it).
    if (meta.upload_attempt) {
      const settled = await settleCutOff({ metaPath, meta });
      if (settled === 'recorded') return res.status(409).json({ code: 'already_on_youtube', error: 'YouTube already has this video: the earlier upload had finished. It is recorded now, nothing was uploaded again.', youtube: meta.youtube });
      if (settled !== 'cleared') return res.status(409).json({ code: 'upload_cut_off', error: CUT_OFF_WORDS, cut_off: cutOffOf(draftId, meta, false) });
    }
    const now = Date.now();
    const drafts = allDrafts();
    const at = scheduled.at ? Date.parse(scheduled.at) : now;
    if (when === 'slot') {
      const problem = slotProblem({ at, slots: channelSlots(channel), limit: dailyLimitOf(channel), taken: takenFor(channel.id, draftId, drafts), now });
      if (problem) {
        const next = nextFreeSlot({ slots: channelSlots(channel), limit: dailyLimitOf(channel), taken: takenFor(channel.id, draftId, drafts), now });
        return res.status(409).json({ code: 'slot_taken', error: `That slot is not free: ${problem}.${next ? ` The next free slot is ${new Date(next).toISOString()}.` : ''}`, next_free: next ? new Date(next).toISOString() : null });
      }
    } else if (scheduled.at || privacy === 'public') {
      // The daily limit is a warning for the owner's button: he may confirm and go over it (overLimit: true).
      const max = dailyLimitOf(channel);
      const full = req.body?.overLimit === true ? null : capCheck(drafts.filter((d) => d.draftId !== draftId), channel.id, new Date(at).toISOString(), max);
      if (full) {
        return res.status(409).json({ code: 'daily_limit', max, day: full.day, error: `This channel already has ${max} video(s) going public on ${full.day}.${full.next ? ` Next free slot: ${full.next}.` : ''}`, next_free: full.next });
      }
    }
    inFlight.set(draftId, { channelId: channel.id, at }); // from the check above until the record is written, this slot counts for any other publish
    // The same video file is never uploaded twice to one YouTube channel.
    const sha256 = await sha256File(path.join(folder, path.basename(meta.video_file)));
    const twin = await findDuplicateUpload({ drafts, sha256, youtubeChannelId, selfId: draftId });
    if (twin) return res.status(409).json({ code: 'duplicate', error: `This exact video file is already on "${channel.name}" (draft ${twin}). It is not uploaded twice.` });

    meta.listing_copy = { ...meta.listing_copy, title: clean(requestedTitle) };
    const language = channel.profile?.language || 'en';
    await uploadDraftVideo({ folder, metaPath, meta, token, tags, privacy, madeForKids, language, scheduledAt: scheduled.at, target: { channelId: channel.id, youtubeChannelId, name: channel.name, sha256 } });
    res.json(meta.youtube);
  } catch (err) {
    if (err.code === 'wrong_account' || err.code === 'verify_failed') return res.status(err.status || 409).json({ code: err.code, error: err.message });
    if (err.code === 'signin_expired') return answerSignInExpired(res, channel.id);
    if (err.code === 'cut_off') { console.error(`YouTube publish ${draftId} cut off:`, err.message); return res.status(502).json({ code: 'upload_cut_off', error: CUT_OFF_WORDS, cut_off: cutOffOf(draftId, meta) }); }
    console.error(`YouTube publish ${draftId} failed:`, err.message);
    // Daily upload cap hit: park it in the Drafts tab to publish once the limit resets.
    if (/uploadLimitExceeded/.test(err.message)) {
      meta.future_upload_at = new Date().toISOString();
      fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
      return res.status(429).json({ error: 'YouTube upload limit reached. Saved to Drafts; publish it from there once the limit resets (about 24h).', drafted: true });
    }
    sendGeneric5xx(req, res, 502, err);
  } finally {
    inFlight.delete(draftId);
    publishing.delete(draftId);
  }
}

// "It is on YouTube" takes a video id or any YouTube link to it.
export function videoIdFrom(text) {
  const t = String(text || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(t)) return t;
  try {
    const u = new URL(t);
    if (!/^(www\.|m\.)?(youtube\.com|youtu\.be)$/.test(u.hostname)) return null;
    const id = u.hostname.endsWith('youtu.be') ? u.pathname.split('/')[1] : (u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|live|embed|v)\/([^/?]+)/)?.[1]);
    return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : null;
  } catch { return null; }
}

// POST /api/youtube/cutoff/:draftId  body { action: 'found', video: '<id or link>' } | { action: 'retry' }
// Settles an upload that was cut off, only on the owner's word. 'found' asks YouTube that this video exists on that channel and records it;
// 'retry' clears the mark so the video can be uploaded again. YouTube's own answer about the upload session is tried first.
export async function youtubeCutOffHandler(req, res) {
  const { draftId, metaPath, meta } = readDraft(req.params.draftId);
  if (!meta) return res.status(404).json({ error: `Draft "${draftId}" not found` });
  const a = meta.upload_attempt;
  if (!a) return res.status(409).json({ error: 'No upload of this video was cut off.' });
  if (publishing.has(draftId)) return res.status(409).json({ error: 'This video is uploading right now.' });
  const action = req.body?.action;
  if (!['found', 'retry'].includes(action)) return res.status(400).json({ error: 'Choose "It is on YouTube" or "It is not there, upload again".' });
  publishing.add(draftId);
  try {
    const settled = await settleCutOff({ metaPath, meta });
    if (settled === 'recorded') return res.json({ youtube: meta.youtube, note: 'YouTube had the whole video; it is recorded.' });
    if (settled === 'cleared') return res.json({ youtube: null, cleared: true, note: 'YouTube holds only part of the upload, so the video is not there. You can upload it again.' });
    if (action === 'retry') {
      delete meta.upload_attempt;
      saveMeta(metaPath, meta);
      return res.json({ youtube: null, cleared: true });
    }
    const videoId = videoIdFrom(req.body?.video);
    if (!videoId) return res.status(400).json({ error: 'Paste the video link or its 11-character ID from YouTube Studio.' });
    if (allDrafts().some((d) => d.draftId !== draftId && d.meta.youtube?.video_id === videoId && !d.meta.youtube.removed_at)) return res.status(409).json({ error: 'Another draft already has that video recorded.' });
    const channel = getChannelById(a.channel_id);
    const token = channel ? getChannelToken(channel.id) : null;
    if (!token?.refresh_token) return res.status(401).json({ code: 'not_connected', error: `Connect YouTube for "${channel?.name || a.channel_id}" first, so the video can be checked on that channel.` });
    if (a.youtube_channel_id && token.channel_id && token.channel_id !== a.youtube_channel_id) return res.status(409).json({ code: 'wrong_account', error: `The sign-in saved for "${channel.name}" is not the YouTube channel the upload went to (${a.youtube_channel_id}). Connect it again with the right account.` });
    const { access_token: accessToken } = await googleToken({ refresh_token: token.refresh_token, grant_type: 'refresh_token' });
    const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,status&id=${encodeURIComponent(videoId)}`, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!r.ok) throw new Error(await googleError(r));
    const item = (await r.json().catch(() => ({})))?.items?.[0];
    if (!item) return res.status(409).json({ code: 'not_found', error: 'YouTube has no video with that ID that this sign-in can see. Check the link, or choose "It is not there, upload again".' });
    if (a.youtube_channel_id && item.snippet?.channelId !== a.youtube_channel_id) return res.status(409).json({ code: 'other_channel', error: `That video is on another YouTube channel (${item.snippet?.channelId || 'unknown'}), not on ${a.youtube_channel_id}. Nothing was recorded.` });
    const publishAt = item.status?.publishAt && item.status?.privacyStatus === 'private' ? item.status.publishAt : null;
    recordYoutube(meta, { id: videoId, status: { privacyStatus: item.status?.privacyStatus } }, { ...a, publish_at: publishAt, made_for_kids: item.status?.selfDeclaredMadeForKids ?? a.made_for_kids });
    meta.youtube.recovered_after_cut_off = true;
    saveMeta(metaPath, meta);
    res.json({ youtube: meta.youtube });
  } catch (err) {
    if (err.code === 'signin_expired') return answerSignInExpired(res, a.channel_id);
    sendGeneric5xx(req, res, 502, err);
  } finally {
    publishing.delete(draftId);
  }
}

function allDrafts() {
  if (!fs.existsSync(DRAFTS_DIR)) return [];
  return fs.readdirSync(DRAFTS_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => readDraft(e.name))
    .filter((d) => d.meta);
}

// Scheduled uploads whose time has come and are still unlisted.
export const dueReleases = (drafts, now = Date.now()) =>
  drafts.filter(({ meta }) => meta.youtube?.publish_at && !meta.youtube.removed_at && meta.youtube.privacy === 'unlisted' && new Date(meta.youtube.publish_at).getTime() <= now);

// Runs every minute from index.js. A failure is recorded on the draft and retried next minute.
// Native schedules (publish_mode 'youtube'): YouTube publishes by itself; once the time has passed, record what YouTube says.
export const dueNative = (drafts, now = Date.now()) =>
  drafts.filter(({ meta }) => meta.youtube?.publish_mode === 'youtube' && !meta.youtube.removed_at && meta.youtube.privacy === 'private' && meta.youtube.video_id && new Date(meta.youtube.publish_at).getTime() + 120000 <= now);

// A video that YouTube no longer has: its schedule is dropped, it is marked removed, and its slot is free again.
function markRemoved(meta) {
  const { publish_at, publish_mode: _m, release_error: _e, ...rest } = meta.youtube;
  meta.youtube = { ...rest, privacy: 'removed', removed_at: new Date().toISOString(), ...(publish_at && { was_scheduled_for: publish_at }) };
}
const isVideoGone = (res, message) => res.status === 404 || /videoNotFound/.test(message);

async function reconcileNative(drafts, accessTokenFor) {
  for (const { metaPath, meta } of drafts) {
    // This video's own channel sign-in, never another channel's (see tokenForVideo).
    const { token } = tokenForVideo(meta);
    const accessToken = token?.refresh_token ? await accessTokenFor(token) : null;
    if (!accessToken) continue;
    const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=status&id=${encodeURIComponent(meta.youtube.video_id)}`, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!r.ok) continue;
    const items = (await r.json())?.items;
    if (Array.isArray(items) && items.length === 0) {
      // YouTube answers an owner's list of a deleted video with no items: it is gone, so it no longer holds its slot.
      markRemoved(meta);
      fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
      continue;
    }
    const status = items?.[0]?.status;
    if (status?.privacyStatus === 'public') {
      meta.youtube = { ...meta.youtube, privacy: 'public', released_at: meta.youtube.publish_at };
      fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
    }
  }
}

export async function releaseDue(now = Date.now()) {
  // The separate uploader's answers (uploader/): read from its results folder, nothing is uploaded here.
  try { syncUploaderResults(); } catch (err) { console.error('uploader results:', err.message); }
  const natives = dueNative(allDrafts(), now);
  if (natives.length) {
    const cache = new Map();
    await reconcileNative(natives, async (t) => {
      if (!cache.has(t.refresh_token)) cache.set(t.refresh_token, await googleToken({ refresh_token: t.refresh_token, grant_type: 'refresh_token' }).then((x) => x.access_token, () => null));
      return cache.get(t.refresh_token);
    });
  }
  const due = dueReleases(allDrafts(), now);
  if (!due.length) return;
  const accessTokens = new Map(); // refresh_token -> access token (or null after a failed sign-in)
  for (const { draftId, metaPath, meta } of due) {
    // A draft with a recorded channel only ever uses that channel's token; it never falls back to another one (channel-less old drafts: see tokenForVideo).
    const { token } = tokenForVideo(meta);
    if (!token?.refresh_token) {
      if (!channelOfVideo(meta)) continue; // not signed in: nothing to do, and no metadata churn each minute
      const error = `No YouTube connection for channel "${channelOfVideo(meta)}"; reconnect it to release this video.`;
      if (meta.youtube.release_error !== error) {
        meta.youtube = { ...meta.youtube, release_error: error };
        fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
      }
      continue;
    }
    if (!accessTokens.has(token.refresh_token)) {
      try {
        const { access_token } = await googleToken({ refresh_token: token.refresh_token, grant_type: 'refresh_token' });
        accessTokens.set(token.refresh_token, access_token);
      } catch (err) {
        console.error('YouTube release: sign-in failed:', err.message);
        accessTokens.set(token.refresh_token, null);
      }
    }
    const accessToken = accessTokens.get(token.refresh_token);
    if (!accessToken) continue;
    const r = await fetch('https://www.googleapis.com/youtube/v3/videos?part=status', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: meta.youtube.video_id, status: uploadStatus(meta, 'public', Boolean(meta.youtube.made_for_kids)) }),
    });
    if (r.ok) {
      meta.youtube = { ...meta.youtube, privacy: 'public', released_at: new Date().toISOString(), release_error: undefined };
    } else {
      meta.youtube = { ...meta.youtube, release_error: await googleError(r) };
      console.error(`YouTube release ${draftId} failed: ${meta.youtube.release_error}`);
    }
    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
  }
}

// ---- auto release (backlog P2): per-channel, off by default; rules and the quality bar live in autoRelease.js ----
const RELEASE_LOG = process.env.FORGEAI_RELEASE_LOG || path.join(REPO_ROOT, 'data/release_log.jsonl');

// Called every minute from the server start-up (index.js), next to releaseDue. Does nothing unless a channel has it switched on AND a cap set.
export async function autoReleaseRun(now = Date.now()) {
  const channels = (getAllChannels() || []).filter((c) => c?.id);
  if (!channels.some((c) => c.auto_release?.enabled === true)) return [];
  return autoReleaseTick({
    channels, drafts: allDrafts(), now, capCheck, logFile: RELEASE_LOG,
    writeMeta: ({ metaPath, meta }) => fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2)),
    upload: async (listed, publishAt) => {
      // Same lock as the Publish button, and a fresh read from disk: a manual upload made since the snapshot wins.
      if (publishing.has(listed.draftId)) throw Object.assign(new Error('This video is already uploading.'), { code: 'SKIP' });
      publishing.add(listed.draftId);
      try {
      const draft = readDraft(listed.draftId);
      if (!draft.meta || draft.meta.youtube?.video_id) throw Object.assign(new Error('Already uploaded; nothing to release.'), { code: 'SKIP' });
      const token = readToken(null, draft.meta.channel_id || null);
      if (!token?.refresh_token) throw new Error('No YouTube connection for this channel.');
      if (!canSchedule(token)) throw new Error('Scheduling needs more YouTube access; reconnect YouTube.');
      const language = getChannelById(draft.meta.channel_id)?.profile?.language || 'en';
      return uploadDraftVideo({ ...draft, token, tags: undefined, privacy: 'private', madeForKids: Boolean(draft.meta.made_for_kids), language, scheduledAt: publishAt });
      } finally { publishing.delete(listed.draftId); }
    },
  });
}

// GET: the release log, newest first.
export const releaseLogHandler = (req, res) => res.json(readReleaseLog(RELEASE_LOG));

// Cancel a scheduled release: the video stays private (native schedule) or unlisted (older local schedule) on YouTube.
// If YouTube says the video no longer exists, the local schedule is cleared and the draft is marked removed; any other error stops the cancel.
export async function youtubeCancelScheduleHandler(req, res) {
  const { draftId, metaPath, meta } = readDraft(req.params.draftId);
  if (!meta) return res.status(404).json({ error: `Draft "${draftId}" not found` });
  const native = meta.youtube?.publish_mode === 'youtube' && meta.youtube.privacy === 'private';
  if (!meta.youtube?.publish_at || meta.youtube.removed_at || (meta.youtube.privacy !== 'unlisted' && !native)) return res.status(409).json({ error: 'This video is not waiting to go public.' });
  if (native) {
    // Re-sending the status without publishAt clears the schedule on YouTube. Only the channel the video was uploaded to can do that.
    const found = tokenForVideo(meta);
    if (!found.token) return res.status(found.status).json({ code: found.code, error: found.error });
    try {
      const { access_token: accessToken } = await googleToken({ refresh_token: found.token.refresh_token, grant_type: 'refresh_token' });
      const r = await fetch('https://www.googleapis.com/youtube/v3/videos?part=status', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: meta.youtube.video_id, status: uploadStatus(meta, 'private', Boolean(meta.youtube.made_for_kids)) }),
      });
      if (!r.ok) {
        const message = await googleError(r);
        if (!isVideoGone(r, message)) throw new Error(message);
        markRemoved(meta);
        fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
        return res.json({ ...meta.youtube, removed: true, message: 'This video no longer exists on YouTube (it was deleted there). Its schedule is cleared and its slot is free.' });
      }
    } catch (err) {
      if (err.code === 'signin_expired') return answerSignInExpired(res, channelOfVideo(meta) || 'default');
      return sendGeneric5xx(req, res, 502, err);
    }
  }
  const { publish_at: _, publish_mode: ___, release_error: __, ...rest } = meta.youtube;
  meta.youtube = rest;
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
  res.json(meta.youtube);
}

// The "Scheduled" list: per ForgeAi channel, what waits to go public (soonest first) and what went public lately (newest first).
export function scheduleBoard(drafts, now = Date.now(), recentDays = 14) {
  const channels = (getAllChannels() || []).filter((c) => c?.id);
  const known = new Set(channels.map((c) => c.id));
  const rows = new Map(channels.map((c) => [c.id, { id: c.id, name: c.name, youtube_name: getChannelToken(c.id)?.channel || null, scheduled: [], recent: [], removed: [] }]));
  for (const { draftId, meta } of drafts) {
    const y = meta.youtube;
    if (!y?.video_id) continue;
    const id = known.has(meta.channel_id || 'default') ? (meta.channel_id || 'default') : null;
    const row = id && rows.get(id);
    if (!row) continue;
    const item = { draft_id: draftId, title: meta.listing_copy?.title || meta.product?.title || draftId, url: y.url || null, video_id: y.video_id, privacy: y.privacy, mode: y.publish_mode || 'direct' };
    const waiting = Boolean(y.publish_at) && y.privacy !== 'public';
    if (y.removed_at) {
      // Deleted on YouTube: shown as removed, holds no slot.
      if (Date.parse(y.removed_at) >= now - recentDays * 86400000) row.removed.push({ ...item, at: y.removed_at, was_scheduled_for: y.was_scheduled_for || null });
    } else if (waiting) {
      row.scheduled.push({ ...item, at: y.publish_at, can_cancel: item.mode === 'youtube' || y.privacy === 'unlisted' });
    } else if (y.privacy === 'public') {
      const at = y.released_at || y.publish_at || y.published_at;
      if (Number.isFinite(Date.parse(at || '')) && Date.parse(at) >= now - recentDays * 86400000) row.recent.push({ ...item, at });
    }
  }
  for (const row of rows.values()) {
    row.scheduled.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    row.recent.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    row.recent = row.recent.slice(0, 10);
    row.removed.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }
  return { channels: [...rows.values()] };
}

// GET /api/youtube/schedule
// `ready`: the newest finished videos nobody has published (or handed to the uploader) yet, so a week can be filled from one page.
export function youtubeScheduleHandler(req, res) {
  const drafts = allDrafts();
  const ready = drafts
    .filter(({ meta }) => meta.video_file && (!meta.youtube?.video_id || meta.youtube.removed_at) && !(meta.uploader && !['refused', 'removed'].includes(meta.uploader.state)))
    .sort((a, b) => String(b.meta.created_at).localeCompare(String(a.meta.created_at)))
    .slice(0, 20)
    .map((d) => ({ ...queueItem(d), channel_id: d.meta.channel_id || 'default' }));
  res.json({ ...scheduleBoard(drafts), ready });
}

const queueItem = ({ draftId, meta }) => ({
  id: draftId,
  cost: readCostSummary(path.join(DRAFTS_DIR, draftId)),
  title: meta.listing_copy?.title || meta.product?.title || draftId,
  tags: meta.listing_copy?.tags || [],
  created_at: meta.created_at,
  duration: meta.social?.duration_seconds || meta.duration,
  video_url: `/api/drafts/media/${draftId}/${meta.video_file}`,
  audio_url: meta.audio_file ? `/api/drafts/media/${draftId}/${meta.audio_file}` : `/api/drafts/media/${draftId}/voiceover.wav`,
  voice: meta.voice || '',
  instruct: meta.instruct || '',
  dynamic_tone: meta.dynamic_tone !== false,
  script: meta.script || (Array.isArray(meta.sentences) ? meta.sentences.map((s) => s.text).join(' ') : (meta.listing_copy?.description || '')),
  youtube: meta.youtube || null,
  ai_disclosure: Boolean(meta.ai_disclosure),
  engine: meta.engine || undefined,
  style: meta.style || undefined,
  provenance: meta.provenance || undefined,
});

// Shorts tab: auto videos waiting for review, and the ones scheduled or released (newest first).
export function shortsQueueHandler(req, res) {
  const autos = allDrafts().filter(({ meta }) => meta.auto && meta.video_file).sort((a, b) => String(b.meta.created_at).localeCompare(String(a.meta.created_at)));
  return res.json({
    review: autos.filter(({ meta }) => !meta.youtube && !meta.future_upload_at).map(queueItem),
    scheduled: autos.filter(({ meta }) => meta.youtube).slice(0, 30).map(queueItem),
  });
}

// Drafts tab: future uploads (marked by hand or parked by the upload limit), not published yet, oldest first.
export function youtubeDraftsHandler(req, res) {
  const queued = allDrafts()
    .filter(({ meta }) => meta.future_upload_at && meta.video_file && !meta.youtube)
    .sort((a, b) => a.meta.future_upload_at.localeCompare(b.meta.future_upload_at));
  return res.json(queued.map(queueItem));
}
