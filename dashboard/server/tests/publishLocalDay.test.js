// "2 a day" is the owner's local day everywhere. In a zone east of UTC the first hours of a local day are still yesterday in UTC:
// a daily-limit check by UTC day let a third video through between midnight and 02:00 local. The zone is fixed here so the test means the same anywhere.
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.TZ = 'Asia/Jerusalem'; // UTC+2 in November
const { capCheck } = await import('../routes/youtube.js');

const draft = (at) => ({ draftId: `d${at}`, meta: { channel_id: 'a', youtube: { video_id: 'v', privacy: 'private', publish_at: new Date(at).toISOString(), publish_mode: 'youtube' } } });

test('the daily limit counts the local day, also between midnight and 02:00', () => {
  // Two videos on local Sunday 22 Nov: 00:30 (still 21 Nov in UTC) and 03:00 (22 Nov in UTC).
  const drafts = [draft(new Date(2026, 10, 22, 0, 30).getTime()), draft(new Date(2026, 10, 22, 3, 0).getTime())];
  const third = new Date(2026, 10, 22, 4, 0).toISOString();
  const full = capCheck(drafts, 'a', third, 2);
  assert.ok(full, 'two videos already sit on that local day');
  assert.equal(full.day, '2026-11-22');
  assert.equal(full.next, new Date(2026, 10, 23, 4, 0).toISOString()); // the same wall-clock time on the next free local day
  // A time between 00:00 and 02:00 local is checked against its own local day, not the UTC day before it.
  assert.ok(capCheck(drafts, 'a', new Date(2026, 10, 22, 1, 0).toISOString(), 2));
  assert.equal(capCheck(drafts, 'a', new Date(2026, 10, 21, 23, 0).toISOString(), 2), null); // 23:00 on the 21st is another local day
  assert.equal(capCheck(drafts, 'a', third, 3), null);
  assert.equal(capCheck(drafts, 'other', third, 2), null); // another channel is not counted
});

test('a video removed from YouTube no longer counts toward the day', () => {
  const gone = draft(new Date(2026, 10, 22, 3, 0).getTime());
  gone.meta.youtube = { ...gone.meta.youtube, removed_at: '2026-11-21T10:00:00.000Z', privacy: 'removed' };
  const drafts = [draft(new Date(2026, 10, 22, 0, 30).getTime()), gone];
  assert.equal(capCheck(drafts, 'a', new Date(2026, 10, 22, 4, 0).toISOString(), 2), null);
});
