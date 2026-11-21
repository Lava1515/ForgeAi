// Next free slot rules for publishing from the dashboard. Tests for real damage only: over the daily limit,
// two videos in one slot, closer than 4 hours, and a slot the owner never saw.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSlots, channelSlots, nextFreeSlot, slotProblem, takenTimes, localDay } from '../routes/publishSlots.js';

const at = (h, m = 0, day = 21) => new Date(2026, 10, day, h, m).getTime(); // local time, like the slots
const SLOTS = ['15:00', '21:00'];
const free = (taken, over = {}) => nextFreeSlot({ slots: SLOTS, limit: 2, taken, now: at(10), ...over });

test('the next free slot is the next slot time at least 20 minutes away', () => {
  assert.equal(free([]), at(15));
  assert.equal(free([], { now: at(14, 39) }), at(15)); // 21 minutes away is fine
  assert.equal(free([], { now: at(14, 41) }), at(21)); // 19 minutes away is too close
  assert.equal(free([], { now: at(22) }), at(15, 0, 22));
});

test('a taken slot is skipped, and nothing is ever closer than 4 hours to another video', () => {
  assert.equal(free([at(15)]), at(21));
  assert.equal(free([at(12)]), at(21)); // 15:00 is 3 h after a 12:00 video
  assert.equal(free([at(11)]), at(15)); // exactly 4 h is allowed
  assert.equal(free([at(15), at(21)]), at(15, 0, 22));
  assert.equal(free([at(18)]), at(15, 0, 22)); // 15:00 and 21:00 are both 3 h from an 18:00 video
});

test('never more than the daily limit on a local day', () => {
  assert.equal(free([at(15)], { limit: 1 }), at(15, 0, 22));
  assert.equal(free([at(15), at(21)], { limit: 2 }), at(15, 0, 22));
  // Direct "Now" uploads count too: two videos went up this morning, limit 2, so today is full.
  assert.equal(free([at(1), at(5)], { limit: 2 }), at(15, 0, 22));
});

test('a slot the owner saw is checked again at the moment he presses: wrong time, taken, too close, full day', () => {
  const ok = { slots: SLOTS, limit: 2, taken: [], now: at(10) };
  assert.equal(slotProblem({ ...ok, at: at(15) }), null);
  assert.match(slotProblem({ ...ok, at: at(16) }), /not one of this channel's slots/);
  assert.match(slotProblem({ ...ok, at: at(15), now: at(14, 50) }), /less than 20 minutes/);
  assert.match(slotProblem({ ...ok, at: at(15), taken: [at(15)] }), /within 4 hours/);
  assert.match(slotProblem({ ...ok, at: at(21), taken: [at(18)] }), /within 4 hours/);
  assert.match(slotProblem({ ...ok, at: at(21), limit: 1, taken: [at(1)] }), /already has 1 video/);
  assert.match(slotProblem({ ...ok, at: at(15, 0, 21) + 90 * 86400000 }), /too far ahead/);
});

test('only scheduled or public videos of that channel hold a slot; a cancelled schedule frees it', () => {
  const draft = (channel, y) => ({ draftId: 'x', meta: { channel_id: channel, youtube: y } });
  const iso = (ms) => new Date(ms).toISOString();
  const drafts = [
    draft('a', { video_id: 'v1', privacy: 'private', publish_at: iso(at(15)) }),
    draft('a', { video_id: 'v2', privacy: 'public', published_at: iso(at(9)) }), // direct public upload
    draft('a', { video_id: 'v3', privacy: 'private' }), // schedule cancelled: holds nothing
    draft('b', { video_id: 'v4', privacy: 'private', publish_at: iso(at(21)) }), // another channel
    { draftId: 'y', meta: { video_file: 'v.mp4' } }, // never published
    { draftId: 'z', meta: { youtube: { video_id: 'v5', privacy: 'public', published_at: iso(at(8)) } } }, // no channel recorded: the default one
  ];
  assert.deepEqual(takenTimes(drafts, 'a').sort(), [at(9), at(15)]);
  assert.deepEqual(takenTimes(drafts, 'b'), [at(21)]);
  assert.deepEqual(takenTimes(drafts, 'default'), [at(8)]);
});

test('slot settings: cleaned, default when missing or broken, and at least 4 hours apart', () => {
  assert.deepEqual(channelSlots({}), ['15:00', '21:00']);
  assert.deepEqual(channelSlots({ slots: ['9:30', '21:00', '09:30'] }), ['09:30', '21:00']);
  assert.deepEqual(channelSlots({ slots: ['nope'] }), ['15:00', '21:00']);
  assert.throws(() => cleanSlots(['15:00', '17:00']), /4 hours/);
  assert.throws(() => cleanSlots(['02:00', '23:00']), /4 hours/); // across midnight
  assert.throws(() => cleanSlots([]), /1 to 6/);
  assert.equal(localDay(at(23, 59)), '2026-11-21');
});

test('videos waiting at the old uploader hold slots: with their time, or one next free slot each in send order', () => {
  const iso = (ms) => new Date(ms).toISOString();
  const plan = { slots: SLOTS, limit: 2, now: at(10) };
  const up = (state, sent, extra = {}) => ({ draftId: `u${sent}`, meta: { channel_id: 'a', uploader: { state, sent_at: iso(at(9, sent)), ...extra } } });
  const dashboard = { draftId: 'dash', meta: { channel_id: 'a', youtube: { video_id: 'v1', privacy: 'private', publish_at: iso(at(15)), publish_mode: 'youtube' } } };
  // One dashboard schedule (15:00) and two videos waiting at the uploader with no time yet: the uploader will give them 21:00, then 15:00 tomorrow.
  const drafts = [dashboard, up('queued', 2), up('sent', 1)];
  assert.deepEqual(takenTimes(drafts, 'a', plan).sort(), [at(15), at(21), at(15, 0, 22)]);
  assert.equal(nextFreeSlot({ slots: SLOTS, limit: 2, now: at(10), taken: takenTimes(drafts, 'a', plan) }), at(21, 0, 22)); // never a slot the uploader will take
  assert.match(slotProblem({ ...plan, at: at(21), taken: takenTimes(drafts, 'a', plan) }), /already has 2 video|within 4 hours/);
  assert.deepEqual(takenTimes([dashboard], 'a', plan), [at(15)]); // no uploader video: nothing else is held
  // With a time known, that time is held (an upload in progress, or a cut-off one), and the video waiting without one goes after it.
  const timed = [up('uploading', 1, { publish_at: iso(at(21)) }), up('queued', 2)];
  assert.deepEqual(takenTimes(timed, 'a', plan).sort(), [at(15), at(21)]);
  // Finished or dead states hold nothing; a scheduled one is counted once, through its own YouTube record.
  const dead = ['refused', 'removed', 'cancelled', 'gone', 'failed'].map((s, i) => up(s, i));
  const scheduled = { draftId: 's', meta: { channel_id: 'a', uploader: { state: 'scheduled', publish_at: iso(at(21)) }, youtube: { video_id: 'v2', privacy: 'private', publish_at: iso(at(21)) } } };
  assert.deepEqual(takenTimes([...dead, scheduled], 'a', plan), [at(21)]);
  assert.deepEqual(takenTimes([up('queued', 1)], 'b', plan), []); // another channel's calendar
});

test('a cut-off upload keeps its slot; a video removed on YouTube frees it', () => {
  const iso = (ms) => new Date(ms).toISOString();
  const cut = { draftId: 'c', meta: { channel_id: 'a', upload_attempt: { state: 'cut_off', started_at: iso(at(9)), publish_at: iso(at(15)), privacy: 'private' } } };
  const started = { draftId: 'st', meta: { channel_id: 'a', upload_attempt: { state: 'started', started_at: iso(at(8)), privacy: 'public' } } };
  const gone = { draftId: 'g', meta: { channel_id: 'a', youtube: { video_id: 'v9', privacy: 'removed', removed_at: iso(at(9)), publish_at: iso(at(21)) } } };
  assert.deepEqual(takenTimes([cut, started, gone], 'a').sort(), [at(8), at(15)]);
});
