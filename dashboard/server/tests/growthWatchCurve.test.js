// The 12-video test of 2026-12-12 is judged on these numbers: a wrong "kept" or a verdict given too early would
// send the channel to a new idea family for nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addWatchCurves, attachAnalytics, curveNumbers, watchCheck } from '../growth/videoAnalytics.js';

const H = 3600 * 1000;
const now = Date.parse('2026-12-20T00:00:00Z');
// 100 points: 1.5 at the start, falling by 0.01 a point.
const points = Array.from({ length: 100 }, (_, i) => 1.5 - i * 0.01);

test('kept_mid_percent compares 9.5 s with 3.5 s by the video length', () => {
  const n = curveNumbers(points, 30);   // 3.5 s is point 12 (1.39), 9.5 s is point 32 (1.19)
  assert.equal(n.kept_mid_percent, 85.6);
  assert.deepEqual(n.watch_curve.slice(0, 3), [1.5, 1.4, 1.3]);
  assert.equal(n.watch_curve.length, 10);
  assert.equal(curveNumbers(points, 10).kept_mid_percent, null);   // too short to have a 9.5 s point that means anything
  assert.deepEqual(curveNumbers(points, 0), {});                   // length not known: nothing is saved, so it is asked for again
  assert.deepEqual(curveNumbers(points.slice(0, 50), 30), {});     // YouTube gave a partial curve: no numbers
  assert.deepEqual(curveNumbers(points.map((p, i) => (i === 40 ? NaN : p)), 30), {});   // a broken sample: no numbers, so no verdict
  assert.deepEqual(curveNumbers(points.map((p, i) => (i === 40 ? null : p)), 30), {});  // null is how YouTube sends a missing sample
});

test('the verdict waits for 72 hours and for all three numbers', () => {
  const v = { published_at: new Date(now - 80 * H).toISOString(), stayed_percent: 52, retention_percent: 80, kept_mid_percent: 78 };
  assert.deepEqual(watchCheck(v, now), { stayed: true, watched: true, kept: true, clears: true, at: '2026-12-20' });
  assert.equal(watchCheck({ ...v, kept_mid_percent: 60 }, now).clears, false);
  assert.equal(watchCheck({ ...v, published_at: new Date(now - 70 * H).toISOString() }, now), null);
  assert.equal(watchCheck({ ...v, kept_mid_percent: null }, now), null);
  assert.equal(watchCheck({ ...v, kept_mid_percent: NaN }, now), null);
  assert.equal(watchCheck({ ...v, stayed_percent: 0 }, now), null);   // YouTube sent no engaged views: not a failed video
});

test('an old video keeps its saved curve and is not asked for again; a failed request loses nothing', async () => {
  const old = { video_id: 'old', published_at: new Date(now - 30 * 24 * H).toISOString(), duration_s: 30 };
  const young = { video_id: 'young', published_at: new Date(now - 4 * 24 * H).toISOString(), duration_s: 30 };
  const row = { analytics_views: 900, stayed_percent: 52, retention_percent: 80 };
  const byId = { old: { ...row }, young: { ...row } };
  const previous = [{ ...old, watch_curve: [1.2], kept_mid_percent: 70, watch_curve_day: 9, watch_check: { clears: false } }, { ...young, watch_curve: [1.1], kept_mid_percent: 66, watch_curve_day: 3 }];
  const asked = [];
  const fetchFn = async (url) => { asked.push(new URL(url).searchParams.get('filters')); throw new Error('network'); };
  await addWatchCurves('token', byId, [old, young], previous, { fetchFn, now });
  assert.deepEqual(asked, ['video==young']);
  // A final curve whose verdict could not be given yet (a number was missing that day) is asked for again; with the verdict it is not.
  const waiting = [{ ...old, watch_curve: [1.2], kept_mid_percent: 70, watch_curve_day: 9 }];
  asked.length = 0;
  await addWatchCurves('token', { old: { ...row } }, [old], waiting, { fetchFn, now });
  await addWatchCurves('token', { old: { ...row } }, [old], [{ ...waiting[0], watch_check: { clears: false } }], { fetchFn, now });
  assert.deepEqual(asked, ['video==old']);
  // The same for a 30 s video whose final curve had no midpoint; a video under 12 s is left alone.
  asked.length = 0;
  await addWatchCurves('token', { old: { ...row } }, [old], [{ ...waiting[0], kept_mid_percent: null }], { fetchFn, now });
  await addWatchCurves('token', { old: { ...row } }, [{ ...old, duration_s: 9 }], [{ ...waiting[0], kept_mid_percent: null }], { fetchFn, now });
  assert.deepEqual(asked, ['video==old']);
  const out = attachAnalytics([old, young], byId, previous, now);
  assert.equal(out[0].kept_mid_percent, 70);
  assert.equal(out[1].kept_mid_percent, 66);
  assert.equal(out[1].watch_check, undefined);   // the curve is from an earlier scan: no first verdict on it
  // A fresh curve with nobody left at 3.5 s has no midpoint: the old midpoint must not ride along with the new curve.
  const mixed = attachAnalytics([young], { young: { ...row, watch_curve: [0.9], kept_mid_percent: null } }, [{ ...young, watch_curve: [1.1], kept_mid_percent: 90 }], now);
  assert.deepEqual(mixed[0].watch_curve, [0.9]);
  assert.equal(mixed[0].kept_mid_percent, null);
  assert.equal(mixed[0].watch_check, undefined);
  // The same when the scanned video already carries a midpoint and the fresh row leaves it out.
  const carried = attachAnalytics([{ ...young, kept_mid_percent: 90 }], { young: { ...row, watch_curve: [0.9] } }, [], now);
  assert.equal(carried[0].kept_mid_percent, null);
  // A null sample in YouTube's rows saves no curve.
  const rows = points.map((p, i) => [(i + 1) / 100, i === 40 ? null : p]);
  const got = await addWatchCurves('token', { young: { ...row } }, [young], [], { fetchFn: async () => ({ ok: true, json: async () => ({ rows }) }), now });
  assert.equal(got.young.watch_curve, undefined);
});

test('the verdict is given once and kept, whatever the numbers do later', () => {
  const v = { video_id: 'v', published_at: new Date(now - 80 * H).toISOString() };
  const good = { analytics_views: 900, stayed_percent: 52, retention_percent: 80, watch_curve: [1], kept_mid_percent: 78, watch_curve_day: 3 };
  const first = attachAnalytics([v], { v: good }, [], now);
  assert.equal(first[0].watch_check.clears, true);
  const later = attachAnalytics([v], { v: { ...good, retention_percent: 60 } }, first, now + 5 * 24 * H);
  assert.equal(later[0].retention_percent, 60);
  assert.deepEqual(later[0].watch_check, first[0].watch_check);
  assert.deepEqual(attachAnalytics([v], {}, first, now + 6 * 24 * H)[0].watch_check, first[0].watch_check);   // no Analytics row this time
  // A video never judged gets no first verdict from saved numbers alone.
  assert.equal(attachAnalytics([v], {}, [{ ...v, ...good }], now)[0].watch_check, undefined);
});
