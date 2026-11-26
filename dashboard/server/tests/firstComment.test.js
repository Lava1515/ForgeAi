import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { postFirstComments, COMMENT_SCOPE } from '../routes/firstComment.js';

// Real damage guarded: a second comment on the same video, a comment on a video that is not public, a comment without the permission.
test('first comment: once per public video, nothing on private ones, nothing without the permission', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-'));
  const draft = (id, video, extra = {}) => {
    fs.mkdirSync(path.join(dir, id));
    fs.writeFileSync(path.join(dir, id, 'metadata.json'), JSON.stringify({ channel_id: 'ch1', listing_copy: { first_comment: 'Which one first?' }, youtube: { video_id: video, channel_id: 'ch1', youtube_channel_id: 'UCx', ...extra } }));
  };
  draft('a', 'PUBLIC00001'); draft('b', 'PRIVATE0001'); draft('c', 'OTHERCHAN01', { youtube_channel_id: 'UCother' });
  const posts = [];
  const fetchFn = async (url, opts = {}) => {
    const json = (data, ok = true) => ({ ok, status: ok ? 200 : 403, json: async () => data });
    if (String(url).includes('oauth2')) return json({ access_token: 'at' });
    if (String(url).includes('/videos?')) return json({ items: [{ id: 'PUBLIC00001', status: { privacyStatus: 'public' } }, { id: 'PRIVATE0001', status: { privacyStatus: 'private' } }] });
    posts.push(JSON.parse(opts.body).snippet.videoId);
    return json({ id: 'comment1' });
  };
  const channel = (scope) => ({ id: 'ch1', token: { refresh_token: 'r', channel_id: 'UCx', scope } });
  assert.equal((await postFirstComments(channel('https://www.googleapis.com/auth/youtube'), { fetchFn, draftsDir: dir })).skipped, 'no_comment_permission');
  const ok = channel(`https://www.googleapis.com/auth/youtube ${COMMENT_SCOPE}`);
  const first = await postFirstComments(ok, { fetchFn, draftsDir: dir });
  assert.deepEqual(first.posted.map((p) => p.video_id), ['PUBLIC00001']);
  assert.deepEqual(first.waiting, ['PRIVATE0001']);
  await postFirstComments(ok, { fetchFn, draftsDir: dir });
  assert.deepEqual(posts, ['PUBLIC00001']); // the second pass posts nothing more
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'a', 'metadata.json'), 'utf8')).youtube.first_comment.id, 'comment1');
  fs.rmSync(dir, { recursive: true, force: true });
});
