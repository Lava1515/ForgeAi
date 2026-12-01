// Private watch numbers per video (owner, 2026-12-01): how many viewers stayed past the start and how much of the video
// they watched. Read-only YouTube Analytics, through the channel's own sign-in. Never writes to YouTube.
// YouTube Analytics runs about 3 days behind, so a new video has no numbers yet (its fields stay null).

export const ANALYTICS_SCOPE = 'https://www.googleapis.com/auth/yt-analytics.readonly';
const REPORTS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const MIN_VIEWS = 50;   // under this the percentages are noise and are left null
const FIELDS = ['analytics_views', 'engaged_views', 'stayed_percent', 'retention_percent', 'avg_view_duration_s', 'subscribers_gained', 'shares'];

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

/** Pure: attach the numbers to the scanned videos. A video with no fresh row keeps what the previous scan saved for it. */
export function attachAnalytics(videos, byId, previousVideos = []) {
  const before = new Map((Array.isArray(previousVideos) ? previousVideos : []).map((v) => [v?.video_id, v]));
  return (Array.isArray(videos) ? videos : []).map((v) => {
    const fresh = byId?.[v.video_id];
    const old = before.get(v.video_id);
    const src = fresh && fresh.analytics_views > 0 ? fresh : old;
    if (!src) return v;
    const add = {};
    for (const f of FIELDS) if (src[f] !== undefined) add[f] = src[f];
    return { ...v, ...add };
  });
}
