// Private watch numbers per video (owner, 2026-12-01): how many viewers stayed past the start and how much of the video
// they watched. Read-only YouTube Analytics, through the channel's own sign-in. Never writes to YouTube.
// YouTube Analytics runs about 3 days behind, so a new video has no numbers yet (its fields stay null).

export const ANALYTICS_SCOPE = 'https://www.googleapis.com/auth/yt-analytics.readonly';
const REPORTS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const MIN_VIEWS = 50;   // under this the percentages are noise and are left null
const FIELDS = ['analytics_views', 'engaged_views', 'stayed_percent', 'retention_percent', 'avg_view_duration_s', 'subscribers_gained', 'shares'];
// The drop-off curve (owner, 2026-12-12). On ForgeIf the videos watched under 76% lose their extra viewers between
// 3.5 s and 12.5 s, so each video also gets the share of its 3.5 s viewers who are still there at 9.5 s.
const CURVE_FIELDS = ['watch_curve', 'kept_mid_percent', 'watch_curve_day'];   // read together, kept together
const CURVE_REFRESH_DAYS = 7;    // a curve read when the video was this old is final and is not asked for again
const CURVE_TIMEOUT_MS = 5000;   // a slow curve request must not hold up the scan's plain numbers (median 0.7 s, a few take over 6 s)
export const WATCH_LINES = { stayed: 50, watched: 76, kept: 75 };   // the three numbers a video is judged on at 72 hours

export const hasAnalyticsScope = (channel) => String(channel?.token?.scope || '').split(' ').includes(ANALYTICS_SCOPE);

const round1 = (n) => Math.round(n * 10) / 10;

/** Lifetime numbers for the channel's videos. Returns { video_id: {...} }; throws on a refused or failed request. */
export async function fetchVideoAnalytics(bearer, { fetchFn = fetch, now = Date.now() } = {}) {
  const params = new URLSearchParams({
    ids: 'channel==MINE',
    startDate: '2020-01-01',
    endDate: new Date(now).toISOString().slice(0, 10),
    metrics: 'views,engagedViews,averageViewDuration,averageViewPercentage,shares,subscribersGained',
    dimensions: 'video',
    sort: '-views',
    maxResults: '200',
  });
  const res = await fetchFn(`${REPORTS}?${params}`, { headers: { Authorization: `Bearer ${bearer}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(`YouTube Analytics (${res.status}): ${String(data.error?.message || 'request failed').slice(0, 200)}`);
  const cols = (data.columnHeaders || []).map((c) => c.name);
  const out = {};
  for (const row of data.rows || []) {
    const r = Object.fromEntries(cols.map((c, i) => [c, row[i]]));
    const views = Number(r.views) || 0;
    const enough = views >= MIN_VIEWS;
    out[r.video] = {
      analytics_views: views,
      engaged_views: Number(r.engagedViews) || 0,
      // Engaged views over all views: our stand-in for Studio's "viewed vs swiped away", which the API does not give.
      stayed_percent: enough ? round1((100 * (Number(r.engagedViews) || 0)) / views) : null,
      retention_percent: enough ? round1(Number(r.averageViewPercentage) || 0) : null,
      avg_view_duration_s: enough ? Number(r.averageViewDuration) || 0 : null,
      subscribers_gained: Number(r.subscribersGained) || 0,
      shares: Number(r.shares) || 0,
    };
  }
  return out;
}

/**
 * Pure: the two curve numbers from YouTube's 100 points (share still watching at 1%, 2%, ... 100% of the video; replays
 * push the start above 1). watch_curve is every tenth point; kept_mid_percent compares 9.5 s with 3.5 s.
 */
export function curveNumbers(points, durationS) {
  // A partial or broken curve, or a video whose length is not known, gives no numbers (and is asked for again).
  if (!(durationS > 0) || !Array.isArray(points) || points.length !== 100 || !points.every(Number.isFinite)) return {};
  const at = (sec) => points[Math.min(99, Math.max(0, Math.round((sec / durationS) * 100) - 1))];
  const from = durationS >= 12 ? at(3.5) : 0;
  return {
    watch_curve: points.filter((_, i) => i % 10 === 0).map((p) => Math.round(p * 100) / 100),
    kept_mid_percent: from > 0 ? round1((100 * at(9.5)) / from) : null,
  };
}

/** Pure: the 72-hour verdict (with the date it was given), or null while the video is younger or a number is missing. */
export function watchCheck(video, now = Date.now()) {
  const age = now - Date.parse(video?.published_at);
  const n = [video?.stayed_percent, video?.retention_percent, video?.kept_mid_percent];
  // A zero stay or watch share on a video with views is a number YouTube did not send, not a real zero.
  if (!(age >= 72 * 3600 * 1000) || !n.every(Number.isFinite) || n[0] <= 0 || n[1] <= 0) return null;
  // Judged on the saved numbers (one decimal), so the verdict always agrees with what the file shows: 74.96 is
  // saved as 75.0 and counts as 75. Rounding down instead would turn a true 50.0 into 49.9 on a float error.
  const check = { stayed: n[0] >= WATCH_LINES.stayed, watched: n[1] >= WATCH_LINES.watched, kept: n[2] >= WATCH_LINES.kept };
  return { ...check, clears: check.stayed && check.watched && check.kept, at: new Date(now).toISOString().slice(0, 10) };
}

/**
 * Adds the curve numbers to byId (the result of fetchVideoAnalytics), one request per video: only for videos with
 * enough views whose saved curve was read before the video was 7 days old (or that have none), or that still wait
 * for their verdict. Never throws; a video whose request fails keeps the curve of the previous scan and is asked
 * again on the next one.
 */
export async function addWatchCurves(bearer, byId, videos, previousVideos = [], { fetchFn = fetch, now = Date.now() } = {}) {
  const before = new Map((Array.isArray(previousVideos) ? previousVideos : []).map((v) => [v?.video_id, v]));
  // Done: a final curve, and the verdict given (a video under 12 s has no midpoint and never gets one).
  const done = (o, v) => o?.watch_curve_day >= CURVE_REFRESH_DAYS && (o.watch_check != null || !(Number(v.duration_s) >= 12));
  const need = (Array.isArray(videos) ? videos : []).filter((v) => byId?.[v.video_id]?.retention_percent != null && !done(before.get(v.video_id), v));
  const one = async (v) => {
    try {
      const params = new URLSearchParams({
        ids: 'channel==MINE', startDate: '2020-01-01', endDate: new Date(now).toISOString().slice(0, 10),
        metrics: 'audienceWatchRatio', dimensions: 'elapsedVideoTimeRatio', filters: `video==${v.video_id}`, sort: 'elapsedVideoTimeRatio',
      });
      const res = await fetchFn(`${REPORTS}?${params}`, { headers: { Authorization: `Bearer ${bearer}` }, signal: AbortSignal.timeout(CURVE_TIMEOUT_MS) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) return;
      const nums = curveNumbers((data.rows || []).map((r) => r?.[1]), Number(v.duration_s));   // no Number(): a null sample must not become 0
      if (nums.watch_curve) Object.assign(byId[v.video_id], nums, { watch_curve_day: Math.floor((now - Date.parse(v.published_at)) / (24 * 3600 * 1000)) || 0 });
    } catch { /* keep the previous scan's curve */ }
  };
  for (let i = 0; i < need.length; i += 10) await Promise.all(need.slice(i, i + 10).map(one));
  return byId;
}

/** Pure: attach the numbers to the scanned videos. A video with no fresh row keeps what the previous scan saved for it. */
export function attachAnalytics(videos, byId, previousVideos = [], now = Date.now()) {
  const before = new Map((Array.isArray(previousVideos) ? previousVideos : []).map((v) => [v?.video_id, v]));
  return (Array.isArray(videos) ? videos : []).map((v) => {
    const fresh = byId?.[v.video_id];
    const old = before.get(v.video_id);
    const src = fresh && fresh.analytics_views > 0 ? fresh : old;
    if (!src) return v;
    const add = {};
    for (const f of FIELDS) if (src[f] !== undefined) add[f] = src[f];
    const curveSrc = src.watch_curve !== undefined ? src : old;   // the curve and its midpoint come from one scan, never mixed
    if (curveSrc?.watch_curve !== undefined) for (const f of CURVE_FIELDS) add[f] = curveSrc[f] ?? null;
    const out = { ...v, ...add };
    // The verdict is given once and then kept: the numbers keep moving, and a video must not become or stop being a
    // hit in the middle of its follow-ups. It is given only by a scan that read both the plain numbers and the curve
    // itself, at 72 hours or later, so it never rests on numbers saved by an earlier scan.
    const check = old?.watch_check ?? (src === fresh && fresh.watch_curve !== undefined ? watchCheck(out, now) : null);
    return check ? { ...out, watch_check: check } : out;
  });
}
