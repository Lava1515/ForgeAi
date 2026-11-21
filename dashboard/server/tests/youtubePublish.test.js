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
let signedInAs = (refresh) => ({ 'refresh-a': YT_A, 'refresh-b': YT_B }[refresh] || YT_C);
let nextVideo = 0;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  calls.push({ url: u, method: opts.method || 'GET', body: opts.body });
  const json = (data, status = 200, headers = {}) => ({ ok: status < 300, status, statusText: 'x', headers: { get: (k) => headers[k.toLowerCase()] }, json: async () => data });
  if (u.startsWith('https://oauth2.googleapis.com/token')) {
    const p = new URLSearchParams(String(opts.body));
    return json({ access_token: `access|${p.get('refresh_token') || p.get('code')}`, refresh_token: p.get('code') ? `refresh-from-${p.get('code')}` : undefined, scope: SCOPE });
  }
  if (u.includes('/youtube/v3/channels')) {
    const who = String(opts.headers?.Authorization).split('|')[1];
    const id = who.startsWith('code-') ? who.replace('code-', '').toUpperCase() : signedInAs(who);
    const real = who.startsWith('code-') ? ({ 'code-a': YT_A, 'code-b': YT_B, 'code-c': YT_C }[who] || YT_C) : id;
    return json({ items: [{ id: real, snippet: { title: `Real name ${real.slice(2, 4)}` } }] });
  }
  if (u.includes('uploadType=resumable')) return json({}, 200, { location: 'https://upload.example/session' });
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
