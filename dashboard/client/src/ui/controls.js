// Class strings shared by Input, Select and Textarea, so the three look alike.
// "md" is the look of the dialog forms (ChannelModal, Growth): the most common hand-written one.
// "sm" is the compact look (log drawer, Publish box). "lg" is the existing `.input` class (h-11), used by the sign-in boxes.
const BASE = 'w-full text-ink-100 placeholder:text-ink-400 transition focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed '
  + 'aria-[invalid=true]:border-rose-500/60 aria-[invalid=true]:focus:border-rose-500';

export const CONTROL_SIZES = {
  md: `${BASE} px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm shadow-inner focus:border-ember-500/70 focus:ring-2 focus:ring-ember-500/25`,
  sm: `${BASE} px-3 py-2 bg-ink-950 border border-ink-800 rounded-lg text-xs focus:border-ember-500/60 focus:ring-2 focus:ring-ember-500/25`,
  lg: `input ${BASE}`,
};

export const controlClass = (size = 'md', extra = '') => `${CONTROL_SIZES[size] || CONTROL_SIZES.md} ${extra}`.trim();
