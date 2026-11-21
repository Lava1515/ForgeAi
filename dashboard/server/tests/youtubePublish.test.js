// Publishing from the dashboard with a stand-in for YouTube (no real call is ever made). Tests for real damage only:
// a video goes only to the chosen channel; a wrong-account sign-in is refused; never over the daily limit, never two in a slot,
// never closer than 4 hours; the same file is not uploaded twice to a channel; nothing sends a video except the publish route.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRATCH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../output/temp/youtube-publish-tests');
fs.mkdirSync(SCRATCH, { recursive: true });
const root = fs.mkdtempSync(path.join(SCRATCH, 'p-'));
const YT_A = 'UC' + 'a'.repeat(22);
const YT_B = 'UC' + 'b'.repeat(22);
const YT_C = 'UC' + 'c'.repeat(22);
process.env.FORGEAI_ROOT = root;
process.env.FORGEAI_DRAFTS_DIR = path.join(root, 'drafts');
process.env.CHANNELS_FILE = path.join(root, 'channels.json');
process.env.ACTIVE_CHANNEL_FILE = path.join(root, 'active.json');
process.env.YOUTUBE_TOKEN_FILE = path.join(root, 'legacy_token.json');
process.env.UPLOADER_SHARE = path.join(root, 'share');
process.env.YOUTUBE_CLIENT_ID = 'test-client';
process.env.YOUTUBE_CLIENT_SECRET = 'test-secret';
const SCOPE = 'https://www.googleapis.com/auth/youtube';
const writeChannels = (list) => fs.writeFileSync(process.env.CHANNELS_FILE, JSON.stringify(list));
const channel = (id, yt, extra = {}) => ({ id, name: `Channel ${id}`, genre: 'general', youtube_channel_id: yt, token: yt ? { refresh_token: `refresh-${id}`, scope: SCOPE, channel: `Name ${id}`, channel_id: yt } : null, ...extra });
const resetChannels = (extra = {}) => writeChannels([channel('a', YT_A, extra.a), channel('b', YT_B, extra.b)]);
resetChannels();

const makeDraft = (id, { bytes = id, meta = {} } = {}) => {
  const dir = path.join(process.env.FORGEAI_DRAFTS_DIR, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'video.mp4'), bytes);
  fs.writeFileSync(path.join(dir, 'metadata.json'), JSON.stringify({ channel_id: 'a', video_file: 'video.mp4', script: 'A town has twenty borders.', made_for_kids: false, listing_copy: { title: `Why ${id} Has Twenty Borders`, tags: ['borders'] }, ...meta }));
  return dir;
};
const metaOf = (id) => JSON.parse(fs.readFileSync(path.join(process.env.FORGEAI_DRAFTS_DIR, id, 'metadata.json'), 'utf8'));

// ---- the stand-in for Google and YouTube ----
const calls = [];
// Switches for the cases below; every test puts them back.
let uploadFault = null; // 'drop': the connection dies while the bytes go; or an HTTP status number the bytes are answered with
let sessionAnswer = () => 404; // what YouTube says when asked how much of a cut-off upload it holds (200 = all of it, 308 = part)
let videoLookup = () => ({ items: [] }); // videos.list
let videoPut = () => ({ status: 200, data: {} }); // videos.update (cancel)
let signedInAs = (refresh) => ({ 'refresh-a': YT_A, 'refresh-b': YT_B }[refresh] || YT_C);
let nextVideo = 0;
let deadSignIns = new Set(); // refresh tokens Google no longer accepts
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  calls.push({ url: u, method: opts.method || 'GET', body: opts.body, auth: opts.headers?.Authorization });
  const json = (data, status = 200, headers = {}) => ({ ok: status < 300, status, statusText: 'x', headers: { get: (k) => headers[k.toLowerCase()] }, json: async () => data });
  if (u.startsWith('https://oauth2.googleapis.com/token')) {
    const p = new URLSearchParams(String(opts.body));
    if (deadSignIns.has(p.get('refresh_token'))) return json({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }, 400);
    return json({ access_token: `access|${p.get('refresh_token') || p.get('code')}`, refresh_token: p.get('code') ? `refresh-from-${p.get('code')}` : undefined, scope: SCOPE });
  }
  if (u.includes('/youtube/v3/channels')) {
    const who = String(opts.headers?.Authorization).split('|')[1];
    const id = who.startsWith('code-') ? who.replace('code-', '').toUpperCase() : signedInAs(who);
    const real = who.startsWith('code-') ? ({ 'code-a': YT_A, 'code-b': YT_B, 'code-c': YT_C }[who] || YT_C) : id;
    return json({ items: [{ id: real, snippet: { title: `Real name ${real.slice(2, 4)}` } }] });
  }
  if (u.includes('uploadType=resumable')) return json({}, 200, { location: 'https://upload.example/session' });
  if (u.startsWith('https://upload.example/') && String(opts.headers?.['Content-Range'] || '').startsWith('bytes */')) {
    const answer = sessionAnswer();
    return json(answer === 200 ? { id: 'sessionvid01', status: { privacyStatus: 'private' } } : {}, answer);
  }
  if (u.startsWith('https://upload.example/') && uploadFault === 'drop') throw new TypeError('socket hang up');
  if (u.startsWith('https://upload.example/') && uploadFault) return json({ error: { message: 'refused', errors: [{ reason: 'badRequest' }] } }, uploadFault);
  if (u.includes('/youtube/v3/videos?part=') && (opts.method || 'GET') === 'GET') return json(videoLookup(new URL(u).searchParams.get('id')));
  if (u.includes('/youtube/v3/videos?part=status') && opts.method === 'PUT') { const r = videoPut(opts); return json(r.data, r.status); }
  if (u.startsWith('https://upload.example/')) { nextVideo += 1; return json({ id: `video${String(nextVideo).padStart(6, '0')}`, status: { privacyStatus: JSON.parse(calls.findLast((c) => c.url.includes('uploadType=resumable')).body).status.privacyStatus } }); }
  throw new Error(`unexpected call ${u}`);
};
const uploads = () => calls.filter((c) => c.url.startsWith('https://upload.example/'));

const yt = await import('../routes/youtube.js');
const { upcomingSlots } = await import('../routes/publishSlots.js');
const call = (handler, { params = {}, body = {}, query = {}, headers = {} } = {}) => new Promise((resolve) => {
  const res = { code: 200, status(c) { this.code = c; return this; }, json(data) { resolve({ code: this.code, data }); }, send(data) { resolve({ code: this.code, data }); }, type() { return this; }, redirect(to) { resolve({ code: 302, data: to }); } };
  handler({ params, body, query, headers }, res);
});
const publish = (draftId, body) => call(yt.youtubePublishHandler, { params: { draftId }, body: { title: `Why ${draftId} Has Twenty Borders`, ...body } });
const slots = () => upcomingSlots(['15:00', '21:00'], Date.now() + 25 * 60000, Date.now() + 20 * 86400000).map((ms) => new Date(ms).toISOString());

test('a video goes only to the chosen channel, with that channel\'s own sign-in, and the draft records where it went', async () => {
  makeDraft('d1'); // the draft's own channel is a
  calls.length = 0;
  const r = await publish('d1', { channelId: 'b', when: 'slot', publishAt: slots()[0] });
  assert.equal(r.code, 200, JSON.stringify(r.data));
  const tokenCalls = calls.filter((c) => c.url.startsWith('https://oauth2.googleapis.com/token'));
  assert.equal(tokenCalls.length, 1);
  assert.match(String(tokenCalls[0].body), /refresh_token=refresh-b/);
  assert.equal(uploads().length, 1); // exactly one video went out
  const m = metaOf('d1');
  assert.equal(m.channel_id, 'b');
  assert.equal(m.youtube.youtube_channel_id, YT_B);
  assert.equal(m.youtube.publish_at, slots()[0]);
  assert.equal(m.youtube.privacy, 'private'); // private + publishAt: YouTube makes it public itself
  assert.match(calls.find((c) => c.url.includes('uploadType=resumable')).body, /"publishAt"/);
});

test('a sign-in of another YouTube channel uploads nothing and changes nothing', async () => {
  makeDraft('d2');
  // Channel b holds a token that YouTube says belongs to channel a's account.
  signedInAs = (refresh) => (refresh === 'refresh-b' ? YT_A : YT_A);
  calls.length = 0;
  const r = await publish('d2', { channelId: 'b', when: 'now' });
  signedInAs = (refresh) => ({ 'refresh-a': YT_A, 'refresh-b': YT_B }[refresh] || YT_C);
  assert.equal(r.code, 409);
  assert.equal(r.data.code, 'wrong_account');
  assert.match(r.data.error, /Nothing was uploaded/);
  assert.equal(uploads().length, 0);
  assert.equal(calls.some((c) => c.url.includes('uploadType=resumable')), false);
  assert.equal(metaOf('d2').youtube, undefined);
  assert.equal(metaOf('d2').channel_id, 'a');
  // A token already saved under the wrong channel is refused without asking Google at all.
  writeChannels([channel('a', YT_A), { ...channel('b', YT_B), token: { refresh_token: 'refresh-b', scope: SCOPE, channel: 'Other', channel_id: YT_C } }]);
  calls.length = 0;
  assert.equal((await publish('d2', { channelId: 'b', when: 'now' })).data.code, 'wrong_account');
  assert.equal(calls.length, 0);
  resetChannels();
});

test('a channel that is not signed in, or has no YouTube channel id, is refused', async () => {
  makeDraft('d3');
  writeChannels([channel('a', YT_A), channel('b', YT_B, { token: null }), channel('c', '', {})]);
  assert.equal((await publish('d3', { channelId: 'b', when: 'now' })).code, 401);
  assert.equal((await publish('d3', { channelId: 'c', when: 'now' })).code, 400);
  assert.equal((await publish('d3', { channelId: '../x', when: 'now' })).code, 400);
  assert.equal((await publish('d3', { channelId: 'nope', when: 'now' })).code, 400);
  assert.equal(uploads().length, 0);
  resetChannels();
});

// Happened 2026-11-21: the saved sign-in of a channel had expired at Google and Schedule answered only "Internal server error".
test('a sign-in Google no longer accepts is said in plain words, uploads nothing, and the channel then shows as not signed in', async () => {
  makeDraft('dead1');
  deadSignIns = new Set(['refresh-a']);
  const first = await publish('dead1', { channelId: 'a', when: 'now' });
  assert.equal(first.code, 401);
  assert.equal(first.data.code, 'not_connected');
  assert.match(first.data.error, /expired or was withdrawn.*Connect YouTube/);
  assert.equal(uploads().length, 0);
  assert.equal(metaOf('dead1').upload_attempt, undefined);
  assert.equal(yt.channelChoices([]).find((c) => c.id === 'a').connected, false);
  assert.equal(yt.channelChoices([]).find((c) => c.id === 'b').connected, true);
  // Asked again, Google is not even called: the mark answers.
  const before = calls.length;
  assert.equal((await publish('dead1', { channelId: 'a', when: 'now' })).code, 401);
  assert.equal(calls.length, before);
  deadSignIns = new Set();
  fs.rmSync(path.join(root, 'data/tokens/a.json'), { force: true }); // the mark also went to the channel's own token file
  resetChannels();
});

test('a slot that is taken, too close or already full is refused; the next free one is offered', async () => {
  resetChannels({ a: { max_daily_posts: 1 } });
  const [first, second] = slots();
  makeDraft('s1');
  assert.equal((await publish('s1', { when: 'slot', publishAt: first })).code, 200);
  makeDraft('s2');
  calls.length = 0;
  const taken = await publish('s2', { when: 'slot', publishAt: first });
  assert.equal(taken.code, 409);
  assert.equal(taken.data.code, 'slot_taken');
  // Limit 1 a day: the other slot of the same local day is full too.
  const sameDay = slots().find((t) => t !== first && new Date(t).toDateString() === new Date(first).toDateString());
  if (sameDay) assert.equal((await publish('s2', { when: 'slot', publishAt: sameDay })).data.code, 'slot_taken');
  // A time that is not a slot is not accepted as one.
  const odd = new Date(Date.parse(first) + 3600000).toISOString();
  assert.equal((await publish('s2', { when: 'slot', publishAt: odd })).data.code, 'slot_taken');
  assert.equal(uploads().length, 0);
  assert.ok(taken.data.next_free && taken.data.next_free !== first);
  // The offered slot works.
  assert.equal((await publish('s2', { when: 'slot', publishAt: taken.data.next_free })).code, 200);
  resetChannels();
});

test('"Pick a time" and "Now" stop at the daily limit until the owner confirms; two uploads at the same moment never share a slot', async () => {
  resetChannels({ a: { max_daily_posts: 1 } });
  const first = slots()[16]; // a day no other test has used
  makeDraft('t1');
  assert.equal((await publish('t1', { when: 'time', publishAt: first })).code, 200);
  makeDraft('t2');
  const full = await publish('t2', { when: 'time', publishAt: first });
  assert.equal(full.code, 409);
  assert.equal(full.data.code, 'daily_limit');
  assert.equal(metaOf('t2').youtube, undefined);
  assert.equal((await publish('t2', { when: 'time', publishAt: first, overLimit: true })).code, 200); // the owner confirmed
  // Two different drafts press for the same slot at once: one wins, the other is told it is taken.
  resetChannels();
  const x = slots()[24];
  makeDraft('r1'); makeDraft('r2');
  const [one, two] = await Promise.all([publish('r1', { when: 'slot', publishAt: x }), publish('r2', { when: 'slot', publishAt: x })]);
  assert.deepEqual([one.code, two.code].sort(), [200, 409]);
});

test('the same video file is not uploaded twice to one YouTube channel (another channel is fine)', async () => {
  resetChannels();
  makeDraft('f1', { bytes: 'the very same video' });
  makeDraft('f2', { bytes: 'the very same video' });
  const [x, y, z] = slots().slice(6);
  assert.equal((await publish('f1', { channelId: 'a', when: 'slot', publishAt: x })).code, 200);
  const before = uploads().length;
  const twin = await publish('f2', { channelId: 'a', when: 'slot', publishAt: y });
  assert.equal(twin.code, 409);
  assert.equal(twin.data.code, 'duplicate');
  assert.equal(uploads().length, before);
  assert.equal((await publish('f2', { channelId: 'b', when: 'slot', publishAt: z })).code, 200);
  // An old record with no hash is found by hashing its file; a copy waiting at the uploader counts as well.
  makeDraft('old', { bytes: 'an older video', meta: { youtube: { video_id: 'oldvideo001', privacy: 'public', published_at: '2026-01-01T00:00:00.000Z' } } });
  makeDraft('old2', { bytes: 'an older video' });
  assert.equal((await publish('old2', { channelId: 'a', when: 'now' })).data.code, 'duplicate');
  makeDraft('queued', { bytes: 'queued at the uploader', meta: { uploader: { state: 'queued', sha256: 'x', youtube_channel_id: YT_A } } });
  const sha = (await import('node:crypto')).createHash('sha256').update('queued at the uploader').digest('hex');
  const m = metaOf('queued'); m.uploader.sha256 = sha; fs.writeFileSync(path.join(process.env.FORGEAI_DRAFTS_DIR, 'queued', 'metadata.json'), JSON.stringify(m));
  makeDraft('q2', { bytes: 'queued at the uploader' });
  assert.equal((await publish('q2', { channelId: 'a', when: 'now' })).data.code, 'duplicate');
});

test('nothing but the publish route sends a video: the lists, the status and the sign-in page only read', async () => {
  resetChannels();
  makeDraft('n1');
  calls.length = 0;
  const info = await call(yt.youtubePublishInfoHandler, { params: { draftId: 'n1' } });
  assert.equal(info.code, 200);
  assert.deepEqual(info.data.channels.map((c) => c.id), ['a', 'b']);
  assert.ok(info.data.channels.every((c) => c.connected && c.next_slot && !c.mismatch));
  assert.equal(info.data.draft_channel, 'a');
  assert.equal(info.data.channels[0].youtube_name, 'Name a'); // the YouTube name is shown; no token is
  assert.equal(JSON.stringify(info.data).includes('refresh'), false);
  await call(yt.youtubeScheduleHandler);
  await call(yt.youtubeStatusHandler, { query: { channel: 'b' } });
  await call(yt.youtubeDraftsHandler);
  assert.equal(calls.length, 0); // not one call to Google
  assert.equal(metaOf('n1').youtube, undefined);
});

test('the Scheduled list shows, per channel, what waits and what went public, each waiting one with its cancel', () => {
  resetChannels();
  const now = Date.parse('2026-11-21T12:00:00Z');
  const d = (id, channel_id, youtube) => ({ draftId: id, meta: { channel_id, listing_copy: { title: id }, youtube: { video_id: id, url: `u/${id}`, ...youtube } } });
  const board = yt.scheduleBoard([
    d('s2', 'a', { privacy: 'private', publish_at: '2026-11-22T21:00:00Z', publish_mode: 'youtube' }),
    d('s1', 'a', { privacy: 'private', publish_at: '2026-11-21T15:00:00Z', publish_mode: 'youtube' }),
    d('up', 'b', { privacy: 'private', publish_at: '2026-11-21T19:00:00Z', publish_mode: 'uploader' }),
    d('pub', 'a', { privacy: 'public', publish_at: '2026-11-20T15:00:00Z', released_at: '2026-11-20T15:00:00Z', publish_mode: 'youtube' }),
    d('old', 'a', { privacy: 'public', published_at: '2026-10-01T00:00:00Z' }),
    d('cancelled', 'a', { privacy: 'private' }),
  ], now);
  const a = board.channels.find((c) => c.id === 'a');
  assert.deepEqual(a.scheduled.map((x) => [x.draft_id, x.can_cancel]), [['s1', true], ['s2', true]]);
  assert.deepEqual(a.recent.map((x) => x.draft_id), ['pub']);
  assert.deepEqual(board.channels.find((c) => c.id === 'b').scheduled.map((x) => [x.draft_id, x.can_cancel]), [['up', false]]);
});

test('connecting: Google asks which account; a sign-in of the wrong YouTube channel is not saved; an empty id is filled from the sign-in', async () => {
  writeChannels([channel('a', YT_A), channel('b', YT_B, { token: null }), channel('c', '', { token: null })]);
  const start = await call(yt.youtubeConnectHandler, { query: { channel: 'b' } });
  assert.equal(start.code, 302);
  const url = new URL(start.data);
  assert.equal(url.searchParams.get('prompt'), 'consent select_account');
  const state = url.searchParams.get('state');
  assert.equal((await call(yt.youtubeConnectHandler, { query: { channel: 'nope' } })).code, 404);
  assert.equal((await call(yt.youtubeConnectHandler, { query: { channel: '../x' } })).code, 400);

  // The owner signs in with channel a's account while connecting b: nothing is saved.
  const wrong = await call(yt.youtubeCallbackHandler, { query: { code: 'code-a', state } });
  assert.match(wrong.data, /Wrong YouTube channel: nothing was saved/);
  assert.match(wrong.data, new RegExp(YT_A));
  assert.match(wrong.data, new RegExp(YT_B));
  assert.equal(JSON.parse(fs.readFileSync(process.env.CHANNELS_FILE, 'utf8')).find((c) => c.id === 'b').token, null);
  assert.equal(fs.existsSync(path.join(root, 'data', 'tokens', 'b.json')), false);
  assert.equal((await call(yt.youtubeStatusHandler, { query: { channel: 'b' } })).data.connected, false);

  // The right account is saved for b only.
  const state2 = new URL((await call(yt.youtubeConnectHandler, { query: { channel: 'b' } })).data).searchParams.get('state');
  assert.match((await call(yt.youtubeCallbackHandler, { query: { code: 'code-b', state: state2 } })).data, /YouTube connected/);
  const saved = JSON.parse(fs.readFileSync(process.env.CHANNELS_FILE, 'utf8'));
  assert.equal(saved.find((c) => c.id === 'b').token.channel_id, YT_B);
  assert.equal(saved.find((c) => c.id === 'a').token.refresh_token, 'refresh-a'); // channel a's sign-in is untouched

  // A channel with no YouTube id yet learns it from the sign-in.
  const state3 = new URL((await call(yt.youtubeConnectHandler, { query: { channel: 'c' } })).data).searchParams.get('state');
  await call(yt.youtubeCallbackHandler, { query: { code: 'code-c', state: state3 } });
  assert.equal(JSON.parse(fs.readFileSync(process.env.CHANNELS_FILE, 'utf8')).find((c) => c.id === 'c').youtube_channel_id, YT_C);
});

// ---- review fixes: the recorded channel's own sign-in, sign-in links that expire, one YouTube channel per ForgeAi channel ----
const draftsDir = () => process.env.FORGEAI_DRAFTS_DIR;
const writeMeta = (id, meta) => fs.writeFileSync(path.join(draftsDir(), id, 'metadata.json'), JSON.stringify(meta));
const scheduledRecord = (extra = {}) => ({ video_id: 'abcdefghijk', url: 'u', privacy: 'private', publish_at: new Date(Date.now() + 5 * 86400000).toISOString(), publish_mode: 'youtube', made_for_kids: false, ...extra });
const farSlots = () => upcomingSlots(['15:00', '21:00'], Date.now() + 25 * 60000, Date.now() + 50 * 86400000).map((ms) => new Date(ms).toISOString());
const cancel = (draftId) => call(yt.youtubeCancelScheduleHandler, { params: { draftId } });
const byteUploads = () => calls.filter((c) => c.url.startsWith('https://upload.example/') && c.body !== undefined); // the video bytes themselves, not a status question

test('cancel and the status check use only the channel the video was uploaded to: never the active channel, never the old single token file', async () => {
  // Channel b is the one open in the dashboard and an old single token file exists; the video is on channel a, which is NOT signed in.
  writeChannels([channel('a', YT_A, { token: null }), channel('b', YT_B)]);
  fs.writeFileSync(process.env.ACTIVE_CHANNEL_FILE, JSON.stringify({ active_channel_id: 'b' }));
  fs.writeFileSync(process.env.YOUTUBE_TOKEN_FILE, JSON.stringify({ refresh_token: 'legacy-refresh', scope: SCOPE }));
  makeDraft('k1', { meta: { youtube: scheduledRecord({ channel_id: 'a', youtube_channel_id: YT_A }) } });
  calls.length = 0;
  const refused = await cancel('k1');
  assert.equal(refused.code, 401);
  assert.equal(refused.data.code, 'not_connected');
  assert.match(refused.data.error, /Channel a/); // says which channel must be connected
  assert.equal(calls.length, 0); // not one call to Google with another account's sign-in
  assert.ok(metaOf('k1').youtube.publish_at); // untouched
  // The status check (the minute loop) does the same: it asks nothing with the wrong token.
  makeDraft('k2', { meta: { youtube: scheduledRecord({ channel_id: 'a', publish_at: new Date(Date.now() - 3600000).toISOString() }) } });
  await yt.releaseDue();
  assert.equal(calls.filter((c) => c.url.includes('/youtube/v3/videos')).length, 0);

  // Signed in again: the cancel runs with a's own token, though b is the open channel. youtube.channel_id wins over meta.channel_id.
  resetChannels();
  makeDraft('k3', { meta: { channel_id: 'b', youtube: scheduledRecord({ channel_id: 'a', youtube_channel_id: YT_A }) } });
  calls.length = 0;
  assert.equal((await cancel('k3')).code, 200);
  assert.match(String(calls.find((c) => c.url.includes('oauth2')).body), /refresh_token=refresh-a/);
  assert.equal(calls.find((c) => c.method === 'PUT').auth, 'Bearer access|refresh-a');

  // A token that is another YouTube channel than the one the video is on is refused too.
  writeChannels([channel('a', YT_A, { token: { refresh_token: 'refresh-a', scope: SCOPE, channel: 'X', channel_id: YT_C } }), channel('b', YT_B)]);
  makeDraft('k4', { meta: { youtube: scheduledRecord({ channel_id: 'a', youtube_channel_id: YT_A }) } });
  calls.length = 0;
  assert.equal((await cancel('k4')).data.code, 'wrong_account');
  assert.equal(calls.length, 0);

  // Only an old draft that carries no channel at all still uses the old single token file.
  resetChannels();
  makeDraft('k5', { meta: { channel_id: undefined, youtube: scheduledRecord() } });
  calls.length = 0;
  assert.equal((await cancel('k5')).code, 200);
  assert.match(String(calls.find((c) => c.url.includes('oauth2')).body), /refresh_token=legacy-refresh/);
  fs.rmSync(process.env.YOUTUBE_TOKEN_FILE, { force: true });
  fs.rmSync(process.env.ACTIVE_CHANNEL_FILE, { force: true });
});

test('a sign-in link is good for 15 minutes, once; expired links are dropped as new ones are made', async () => {
  writeChannels([channel('a', YT_A, { token: null }), channel('b', YT_B)]);
  const stateOf = async () => new URL((await call(yt.youtubeConnectHandler, { query: { channel: 'a' } })).data).searchParams.get('state');
  const realNow = Date.now;
  try {
    const old = await stateOf();
    const before = yt.signInStatesWaiting();
    Date.now = () => realNow() + 16 * 60000;
    const late = await call(yt.youtubeCallbackHandler, { query: { code: 'code-a', state: old } });
    assert.equal(late.code, 400);
    assert.match(late.data, /expired/);
    assert.equal(JSON.parse(fs.readFileSync(process.env.CHANNELS_FILE, 'utf8')).find((c) => c.id === 'a').token, null); // nothing saved
    // Dropped when new ones are made (the used one is gone already; make two stale ones, then one fresh link sweeps them).
    Date.now = realNow;
    await stateOf(); await stateOf();
    Date.now = () => realNow() + 16 * 60000;
    const fresh = await stateOf();
    assert.equal(yt.signInStatesWaiting(), 1);
    Date.now = realNow;
    assert.ok(before >= 1);
    // Inside the 15 minutes it works, and the same link works once only.
    Date.now = () => realNow() + 14 * 60000;
    assert.match((await call(yt.youtubeCallbackHandler, { query: { code: 'code-a', state: fresh } })).data, /YouTube connected/);
    assert.equal((await call(yt.youtubeCallbackHandler, { query: { code: 'code-a', state: fresh } })).code, 400);
  } finally { Date.now = realNow; }
  resetChannels();
});

test('one YouTube channel is one ForgeAi channel: a sign-in whose YouTube channel another ForgeAi channel has is not saved', async () => {
  // c has no id yet and would learn it from the sign-in: but a already has that YouTube channel.
  fs.rmSync(path.join(root, 'data', 'tokens', 'c.json'), { force: true }); // an earlier test signed c in
  writeChannels([channel('a', YT_A), channel('c', '', { token: null })]);
  const state = new URL((await call(yt.youtubeConnectHandler, { query: { channel: 'c' } })).data).searchParams.get('state');
  const r = await call(yt.youtubeCallbackHandler, { query: { code: 'code-a', state } });
  assert.match(r.data, /belongs to another ForgeAi channel/);
  assert.match(r.data, /Channel a/); // names the channel that has it
  const after = JSON.parse(fs.readFileSync(process.env.CHANNELS_FILE, 'utf8')).find((c) => c.id === 'c');
  assert.equal(after.youtube_channel_id, '');
  assert.equal(after.token, null);
  assert.equal(fs.existsSync(path.join(root, 'data', 'tokens', 'c.json')), false);
  // The same when c was typed with that id by mistake: a sign-in that matches it is still refused while a holds it.
  writeChannels([channel('a', YT_A), channel('x', YT_A, { token: null })]);
  const state2 = new URL((await call(yt.youtubeConnectHandler, { query: { channel: 'x' } })).data).searchParams.get('state');
  assert.match((await call(yt.youtubeCallbackHandler, { query: { code: 'code-a', state: state2 } })).data, /belongs to another ForgeAi channel/);
  assert.equal(JSON.parse(fs.readFileSync(process.env.CHANNELS_FILE, 'utf8')).find((c) => c.id === 'x').token, null);
  resetChannels();
});

test('two videos waiting at the old uploader and one dashboard schedule: the slots they will take are never offered', async () => {
  // A channel of its own, so the calendar holds only what this test puts on it.
  writeChannels([channel('a', YT_A), channel('b', YT_B), channel('q', YT_C, { token: { refresh_token: 'refresh-q', scope: SCOPE, channel: 'Name q', channel_id: YT_C } })]);
  const [l0, l1, l2, l3] = slots();
  makeDraft('w0', { meta: { channel_id: 'q', youtube: scheduledRecord({ publish_at: l0, channel_id: 'q', youtube_channel_id: YT_C }) } });
  makeDraft('w1', { meta: { channel_id: 'q', uploader: { state: 'queued', sent_at: '2026-11-21T10:00:00.000Z', youtube_channel_id: YT_C } } });
  makeDraft('w2', { meta: { channel_id: 'q', uploader: { state: 'sent', sent_at: '2026-11-21T10:05:00.000Z', youtube_channel_id: YT_C } } });
  makeDraft('w3', { meta: { channel_id: 'q' } });
  // The uploader will give its two waiting videos the next two free slots, so those are not free here.
  const before = byteUploads().length;
  assert.equal((await publish('w3', { channelId: 'q', when: 'slot', publishAt: l1 })).data.code, 'slot_taken');
  assert.equal((await publish('w3', { channelId: 'q', when: 'slot', publishAt: l2 })).data.code, 'slot_taken');
  assert.equal(byteUploads().length, before); // nothing went out for those two tries
  const info = (await call(yt.youtubePublishInfoHandler, { params: { draftId: 'w3' } })).data;
  assert.equal(info.channels.find((c) => c.id === 'q').next_slot, l3); // what the Publish box offers
  assert.equal((await publish('w3', { channelId: 'q', when: 'slot', publishAt: l3 })).code, 200);
  resetChannels();
});

test('an upload cut off mid-way is never sent twice: the draft keeps its slot until the owner says it is on YouTube or not there', async () => {
  resetChannels();
  const [x, y] = farSlots().slice(40);
  makeDraft('x1');
  uploadFault = 'drop';
  const dropped = await publish('x1', { when: 'slot', publishAt: x });
  uploadFault = null;
  assert.equal(dropped.code, 502);
  assert.equal(dropped.data.code, 'upload_cut_off');
  assert.match(dropped.data.error, /YouTube Studio/);
  const mark = metaOf('x1').upload_attempt;
  assert.equal(mark.state, 'cut_off');
  assert.equal(mark.channel_id, 'a');
  assert.equal(mark.publish_at, x);
  assert.match(mark.sha256, /^[0-9a-f]{64}$/);
  assert.equal(metaOf('x1').youtube, undefined);
  assert.equal(JSON.stringify((await call(yt.youtubePublishInfoHandler, { params: { draftId: 'x1' } })).data).includes('upload.example'), false); // the session address stays on the draft
  // A new Publish is refused and sends nothing (it only asks YouTube about the session, which does not know it).
  const sentBefore = byteUploads().length;
  const again = await publish('x1', { when: 'slot', publishAt: y });
  assert.equal(again.code, 409);
  assert.equal(again.data.code, 'upload_cut_off');
  assert.equal(byteUploads().length, sentBefore); // not one more byte went out
  // Its slot stays taken for everyone else, and the Publish box shows the mark.
  makeDraft('x2');
  assert.equal((await publish('x2', { when: 'slot', publishAt: x })).data.code, 'slot_taken');
  const info = (await call(yt.youtubePublishInfoHandler, { params: { draftId: 'x1' } })).data;
  assert.equal(info.cut_off.channel_id, 'a');
  assert.equal(info.cut_off.publish_at, x);
  // The same video file in another draft is not uploaded either: it may be on the channel.
  makeDraft('x3', { bytes: 'x1' });
  assert.equal((await publish('x3', { when: 'slot', publishAt: y })).data.code, 'duplicate');

  // "It is on YouTube": the video must exist on THAT channel.
  const bad = await call(yt.youtubeCutOffHandler, { params: { draftId: 'x1' }, body: { action: 'found', video: 'not a link' } });
  assert.equal(bad.code, 400);
  videoLookup = () => ({ items: [] });
  assert.equal((await call(yt.youtubeCutOffHandler, { params: { draftId: 'x1' }, body: { action: 'found', video: 'https://www.youtube.com/shorts/vidNotThere' } })).data.code, 'not_found');
  videoLookup = (id) => ({ items: [{ id, snippet: { channelId: YT_B }, status: { privacyStatus: 'private' } }] });
  assert.equal((await call(yt.youtubeCutOffHandler, { params: { draftId: 'x1' }, body: { action: 'found', video: 'vidOnOther1' } })).data.code, 'other_channel');
  assert.equal(metaOf('x1').youtube, undefined);
  assert.equal(metaOf('x1').upload_attempt.state, 'cut_off');
  videoLookup = (id) => ({ items: [{ id, snippet: { channelId: YT_A }, status: { privacyStatus: 'private', publishAt: x } }] });
  const found = await call(yt.youtubeCutOffHandler, { params: { draftId: 'x1' }, body: { action: 'found', video: 'https://youtu.be/vidOnChanA1?si=abc' } });
  videoLookup = () => ({ items: [] });
  assert.equal(found.code, 200, JSON.stringify(found.data));
  const m = metaOf('x1');
  assert.equal(m.youtube.video_id, 'vidOnChanA1');
  assert.equal(m.youtube.publish_at, x);
  assert.equal(m.youtube.channel_id, 'a');
  assert.equal(m.upload_attempt, undefined);
  assert.equal((await publish('x2', { when: 'slot', publishAt: x })).data.code, 'slot_taken'); // now held by the recorded schedule
});

test('a cut-off mark is cleared by "It is not there", by YouTube saying only part arrived, and is recorded when YouTube has all of it; a plain refusal leaves no mark', async () => {
  resetChannels();
  const [x] = farSlots().slice(44);
  // The server stopped mid-upload: the mark says "started" and nothing is running.
  makeDraft('y1', { meta: { upload_attempt: { state: 'started', started_at: new Date().toISOString(), channel_id: 'a', youtube_channel_id: YT_A, sha256: 'f'.repeat(64), bytes: 2, privacy: 'private', publish_at: x, session_url: 'https://upload.example/session' } } });
  assert.equal((await publish('y1', { when: 'slot', publishAt: farSlots()[45] })).data.code, 'upload_cut_off');
  assert.equal((await call(yt.youtubePublishInfoHandler, { params: { draftId: 'y1' } })).data.cut_off.started_at.length > 0, true);
  // The owner: it is not there.
  assert.equal((await call(yt.youtubeCutOffHandler, { params: { draftId: 'y1' }, body: { action: 'retry' } })).code, 200);
  assert.equal(metaOf('y1').upload_attempt, undefined);
  assert.equal((await publish('y1', { when: 'slot', publishAt: x })).code, 200);
  assert.equal(metaOf('y1').upload_attempt, undefined);
  // YouTube's session says only part of the video arrived: no video exists, so the mark is cleared without asking.
  makeDraft('y2', { meta: { upload_attempt: { state: 'cut_off', started_at: new Date().toISOString(), channel_id: 'a', youtube_channel_id: YT_A, sha256: 'e'.repeat(64), bytes: 2, privacy: 'private', publish_at: farSlots()[46], session_url: 'https://upload.example/session' } } });
  sessionAnswer = () => 308;
  const [z] = farSlots().slice(47);
  assert.equal((await publish('y2', { when: 'slot', publishAt: z })).code, 200);
  // ...and when YouTube holds the whole video, it is recorded and nothing is uploaded again.
  makeDraft('y3', { meta: { upload_attempt: { state: 'cut_off', started_at: new Date().toISOString(), channel_id: 'a', youtube_channel_id: YT_A, sha256: 'd'.repeat(64), bytes: 2, privacy: 'private', publish_at: farSlots()[48], session_url: 'https://upload.example/session' } } });
  sessionAnswer = () => 200;
  const before = byteUploads().length;
  const done = await publish('y3', { when: 'slot', publishAt: farSlots()[49] });
  sessionAnswer = () => 404;
  assert.equal(done.data.code, 'already_on_youtube');
  assert.equal(metaOf('y3').youtube.video_id, 'sessionvid01');
  assert.equal(metaOf('y3').upload_attempt, undefined);
  assert.equal(byteUploads().length, before); // nothing was uploaded again
  // YouTube plainly refusing the bytes (a 400) is not a cut-off: nothing is there, and no mark stays.
  makeDraft('y4');
  uploadFault = 400;
  const refused = await publish('y4', { when: 'slot', publishAt: farSlots()[51] });
  uploadFault = null;
  assert.equal(refused.code, 502);
  assert.equal(metaOf('y4').upload_attempt, undefined);
  assert.equal((await publish('y4', { when: 'slot', publishAt: farSlots()[51] })).code, 200); // free to try again
});

test('a video deleted on YouTube: cancel clears the local schedule and says so; other errors still stop the cancel; the status check marks it removed and frees its slot', async () => {
  resetChannels();
  const at = farSlots()[52];
  makeDraft('g1', { meta: { youtube: scheduledRecord({ publish_at: at, channel_id: 'a', youtube_channel_id: YT_A }) } });
  makeDraft('g2');
  assert.equal((await publish('g2', { when: 'slot', publishAt: at })).data.code, 'slot_taken'); // g1 holds it
  // A real error stops the cancel and changes nothing.
  videoPut = () => ({ status: 403, data: { error: { message: 'forbidden', errors: [{ reason: 'forbidden' }] } } });
  assert.equal((await cancel('g1')).code, 502);
  assert.equal(metaOf('g1').youtube.publish_at, at);
  // YouTube: no such video.
  videoPut = () => ({ status: 404, data: { error: { message: 'not found', errors: [{ reason: 'videoNotFound' }] } } });
  const r = await cancel('g1');
  videoPut = () => ({ status: 200, data: {} });
  assert.equal(r.code, 200);
  assert.equal(r.data.removed, true);
  assert.match(r.data.message, /no longer exists on YouTube/);
  const m = metaOf('g1').youtube;
  assert.equal(m.publish_at, undefined);
  assert.ok(m.removed_at);
  assert.equal((await publish('g2', { when: 'slot', publishAt: at })).code, 200); // its slot is free
  // The status check: scheduled, due, and YouTube lists nothing for that id.
  makeDraft('g3', { meta: { youtube: scheduledRecord({ video_id: 'gonegonegon', publish_at: new Date(Date.now() - 3600000).toISOString(), channel_id: 'a' }) } });
  videoLookup = () => ({ items: [] });
  await yt.releaseDue();
  const g3 = metaOf('g3').youtube;
  assert.equal(g3.privacy, 'removed');
  assert.ok(g3.removed_at);
  assert.equal(g3.publish_at, undefined);
  const board = yt.scheduleBoard(await Promise.resolve([{ draftId: 'g3', meta: metaOf('g3') }]));
  assert.deepEqual(board.channels.find((c) => c.id === 'a').removed.map((x) => x.draft_id), ['g3']);
  assert.equal(board.channels.find((c) => c.id === 'a').scheduled.length, 0);
});
