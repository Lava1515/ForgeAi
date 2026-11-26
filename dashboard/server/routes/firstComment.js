import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// First comment (owner, 2026-11-26): after a video is public, post the draft's prepared question as one comment from the channel
// itself. One comment per video, never twice: the comment id is saved in the draft before anything else happens. Pinning is not
// offered by the YouTube API, so the owner pins by hand. A draft without listing_copy.first_comment gets no comment.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = process.env.FORGEAI_ROOT || path.resolve(__dirname, '../../../');
const DRAFTS_DIR = () => process.env.FORGEAI_DRAFTS_DIR || path.join(REPO_ROOT, 'output/drafts');
export const COMMENT_SCOPE = 'https://www.googleapis.com/auth/youtube.force-ssl';
const YT_API = 'https://www.googleapis.com/youtube/v3';
const MAX_TRIES = 3;

export const cleanFirstComment = (v) => (typeof v === 'string' ? v.replace(/[\x00-\x1f\x7f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200) : '');

// Drafts of this channel that are on YouTube, have a prepared comment and no posted one yet.
function pending(channel, draftsDir) {
  if (!fs.existsSync(draftsDir)) return [];
  const out = [];
  for (const name of fs.readdirSync(draftsDir)) {
    const file = path.join(draftsDir, name, 'metadata.json');
    let meta;
    try { meta = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { continue; }
    const y = meta?.youtube;
    const text = cleanFirstComment(meta?.listing_copy?.first_comment);
    if (!y?.video_id || y.removed_at || !text || y.first_comment?.id || (y.first_comment?.tries || 0) >= MAX_TRIES) continue;
    if ((y.channel_id || meta.channel_id) !== channel.id) continue;
    // The comment is written as the signed-in channel: never comment on a video that sits on another YouTube channel.
    if (y.youtube_channel_id && channel.token?.channel_id && y.youtube_channel_id !== channel.token.channel_id) continue;
    out.push({ file, meta, text, videoId: y.video_id });
  }
  return out;
}

export async function postFirstComments(channel, { dryRun = false, fetchFn = fetch, draftsDir = DRAFTS_DIR(), now = () => new Date() } = {}) {
  const token = channel?.token;
  if (!token?.refresh_token || token.expired_at) return { skipped: 'not_signed_in', posted: [] };
  if (!String(token.scope || '').split(' ').includes(COMMENT_SCOPE)) return { skipped: 'no_comment_permission', posted: [] };
  const todo = pending(channel, draftsDir);
  if (!todo.length) return { posted: [], waiting: [] };
  const tr = await fetchFn('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.YOUTUBE_CLIENT_ID, client_secret: process.env.YOUTUBE_CLIENT_SECRET, refresh_token: token.refresh_token, grant_type: 'refresh_token' }),
  });
  const access = (await tr.json().catch(() => ({}))).access_token;
  if (!tr.ok || !access) return { skipped: 'sign_in_refused', posted: [] };
  const auth = { Authorization: `Bearer ${access}` };
  const sr = await fetchFn(`${YT_API}/videos?part=status&id=${todo.slice(0, 50).map((t) => t.videoId).join(',')}`, { headers: auth });
  const isPublic = new Set(((await sr.json().catch(() => ({}))).items || []).filter((i) => i.status?.privacyStatus === 'public').map((i) => i.id));
  const posted = [];
  const waiting = [];
  for (const item of todo.slice(0, 50)) {
    if (!isPublic.has(item.videoId)) { waiting.push(item.videoId); continue; }
    if (dryRun) { posted.push({ video_id: item.videoId, text: item.text, dry_run: true }); continue; }
    const r = await fetchFn(`${YT_API}/commentThreads?part=snippet`, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ snippet: { videoId: item.videoId, topLevelComment: { snippet: { textOriginal: item.text } } } }),
    });
    const data = await r.json().catch(() => ({}));
    const prev = item.meta.youtube.first_comment || {};
    item.meta.youtube.first_comment = r.ok && data.id
      ? { id: data.id, text: item.text, posted_at: now().toISOString() }
      : { tries: (prev.tries || 0) + 1, error: `HTTP ${r.status}: ${String(data.error?.message || '').slice(0, 200)}`, failed_at: now().toISOString() };
    fs.writeFileSync(item.file, `${JSON.stringify(item.meta, null, 2)}\n`);
    if (r.ok && data.id) posted.push({ video_id: item.videoId, text: item.text, id: data.id });
  }
  return { posted, waiting };
}

// Called from the one existing loop (through channelWatchRun): at most one pass per channel every 10 minutes.
const lastRun = new Map();
export async function firstCommentsRun(channels, nowMs = Date.now(), { post = postFirstComments, log = console.warn } = {}) {
  for (const channel of channels || []) {
    if (!channel?.id || nowMs - (lastRun.get(channel.id) || 0) < 10 * 60 * 1000) continue;
    lastRun.set(channel.id, nowMs);
    try {
      const res = await post(channel);
      for (const p of res.posted || []) log(`first comment posted on ${p.video_id} (${channel.name || channel.id})`);
    } catch (err) { log(`first comment for ${channel.id} failed: ${err?.message || err}`); }
  }
}
