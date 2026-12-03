export const formatNumber = (num) => {
  if (num == null || Number.isNaN(Number(num))) return '-';
  const n = Number(num);
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return n.toLocaleString();
};

export const scoreTone = (scoreStr) => {
  if (!scoreStr) return 'neutral';
  const s = String(scoreStr).toUpperCase();
  if (s.startsWith('A')) return 'success';
  if (s.startsWith('B')) return 'accent';
  if (s.startsWith('C')) return 'warn';
  return 'error';
};

export const impactTone = (impact) => {
  const i = String(impact || '').toLowerCase();
  if (i === 'high') return 'accent';
  if (i === 'medium') return 'warn';
  return 'neutral';
};

export const ageViews = (video, days) => {
  const snapshot = video.analytics_history?.find((item) => item.age_days === days);
  return Number.isFinite(snapshot?.views) && snapshot.views >= 0 ? snapshot.views : null;
};

export const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

export const stopRuleFor = (videos, format) => {
  if (format !== 'short') return { state: 'Not defined for long videos' };
  if (!videos) return { state: 'Unavailable' };
  const uploads = videos.filter((video) => video.format === format);
  const judged = uploads.map((video) => ageViews(video, 7)).filter((views) => views != null);
  if (judged.length < 20) return { state: 'Collecting data', judged: judged.length, uploads: uploads.length };
  const typical = median(judged);
  const best = Math.max(...judged);
  const triggered = typical < 300 && best <= 10000;
  return { state: triggered ? 'Stop rule reached' : 'Stop rule not reached', judged: judged.length, uploads: uploads.length, typical, best };
};
