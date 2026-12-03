// Pure helpers of the Voices page: the time text, and which voices the search, category and sort choose.
export function formatDuration(sec) {
  if (typeof sec !== 'number' || Number.isNaN(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'native', label: 'Native' },
  { id: 'accents', label: 'Accents' },
  { id: 'male', label: 'Male' },
  { id: 'female', label: 'Female' },
];

export function chooseVoices(voices, { search, category, sortBy }) {
  if (!voices) return [];
  let list = [...voices];

  if (search.trim()) {
    const q = search.trim().toLowerCase();
    list = list.filter((v) => (
      v.name.toLowerCase().includes(q) ||
      v.id.toLowerCase().includes(q) ||
      v.accent.toLowerCase().includes(q) ||
      v.description.toLowerCase().includes(q) ||
      v.traits?.some((t) => t.toLowerCase().includes(q)) ||
      v.bestFor?.some((b) => b.toLowerCase().includes(q))
    ));
  }

  if (category === 'native') list = list.filter((v) => v.accent.toLowerCase().includes('native'));
  else if (category === 'accents') list = list.filter((v) => !v.accent.toLowerCase().includes('native'));
  else if (category === 'male') list = list.filter((v) => v.gender === 'male');
  else if (category === 'female') list = list.filter((v) => v.gender === 'female');

  if (sortBy === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
  else if (sortBy === 'duration') list.sort((a, b) => (b.seconds || 0) - (a.seconds || 0));
  else list.sort((a, b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0)); // default: ryan first, then others
  return list;
}
