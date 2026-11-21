// Slot rules for publishing from the dashboard: which time is the next free slot of a channel. Pure functions, no I/O.
// Copied from uploader/server/rules.js (cleanSlots, localDay, upcomingSlots) on purpose: the dashboard never imports from uploader/.
// claude-pro · claude-sonnet-5-5 · 2026-11-21. Owner decision 2026-11-21: publish from the dashboard, YouTube schedules the video.

export const MIN_GAP_MS = 4 * 60 * 60 * 1000; // two videos of one channel are never closer than this
export const LEAD_MS = 20 * 60 * 1000; // a slot must be at least this far away
export const MAX_SLOTS = 6;
export const DEFAULT_SLOTS = Object.freeze(['15:00', '21:00']);
export const DAY_MS = 24 * 60 * 60 * 1000;
export const HORIZON_MS = 58 * DAY_MS; // inside the 60 days YouTube scheduling is allowed here

const minutesOf = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

/** ["15:00","21:00"] cleaned, sorted and unique; throws on a bad value. */
export function cleanSlots(slots) {
  if (!Array.isArray(slots) || !slots.length || slots.length > MAX_SLOTS) throw new TypeError(`Give 1 to ${MAX_SLOTS} slot times`);
  const out = new Set();
  for (const s of slots) {
    const hit = typeof s === 'string' && s.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
    if (!hit) throw new TypeError('A slot time looks like 15:00');
    out.add(`${hit[1].padStart(2, '0')}:${hit[2]}`);
  }
  const sorted = [...out].sort();
  for (let i = 1; i < sorted.length; i += 1) {
    if (minutesOf(sorted[i]) - minutesOf(sorted[i - 1]) < MIN_GAP_MS / 60000) throw new TypeError('Slots of one channel must be at least 4 hours apart');
  }
  // The last slot of a day and the first of the next day must keep the gap too.
  if (sorted.length > 1 && 1440 - minutesOf(sorted.at(-1)) + minutesOf(sorted[0]) < MIN_GAP_MS / 60000) throw new TypeError('Slots of one channel must be at least 4 hours apart');
  return sorted;
}

/** A channel's slot times: its own `slots` setting, or the default when it has none or a broken one. */
export function channelSlots(channel) {
  try { return cleanSlots(channel?.slots ?? [...DEFAULT_SLOTS]); } catch { return [...DEFAULT_SLOTS]; }
}

/** The local calendar day of a time, as YYYY-MM-DD (the dashboard machine's time zone: the owner's wall clock). */
export function localDay(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Slot times (ms) after `from` and up to `until`, in local time, oldest first. */
export function upcomingSlots(slots, from, until) {
  const out = [];
  const start = new Date(from);
  for (let day = 0; day <= Math.ceil((until - from) / DAY_MS) + 1; day += 1) {
    for (const slot of slots) {
      const [h, m] = [Number(slot.slice(0, 2)), Number(slot.slice(3))];
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + day, h, m, 0, 0);
      if (date.getHours() !== h || date.getMinutes() !== m) continue; // a wall-clock time that does not exist that day (clocks go forward): skipped
      const at = date.getTime();
      if (at > from && at <= until) out.push(at);
    }
  }
  return out.sort((a, b) => a - b);
}

/**
 * Why `at` (ms) is not a free slot, as words the owner can read, or null when it is free.
 * taken: times (ms) of this channel's videos that are scheduled or already public. limit: videos per local day.
 */
export function slotProblem({ at, slots, limit, taken, now, leadMs = LEAD_MS }) {
  if (!Number.isFinite(at)) return 'that is not a time';
  if (at < now + leadMs) return 'that slot is less than 20 minutes away';
  if (at > now + HORIZON_MS) return 'that slot is too far ahead';
  if (!upcomingSlots(slots, at - 1, at).includes(at)) return `that time is not one of this channel's slots (${slots.join(', ')})`;
  if (taken.some((t) => Math.abs(t - at) < MIN_GAP_MS)) return 'another video of this channel is already within 4 hours of that slot';
  if (taken.filter((t) => localDay(t) === localDay(at)).length >= limit) return `this channel already has ${limit} video(s) on ${localDay(at)}`;
  return null;
}

/** The next free slot (ms) of a channel, or null when none is free inside the horizon. */
export function nextFreeSlot({ slots, limit, taken, now, leadMs = LEAD_MS }) {
  for (const at of upcomingSlots(slots, now + leadMs - 1, now + HORIZON_MS)) {
    if (!slotProblem({ at, slots, limit, taken, now, leadMs })) return at;
  }
  return null;
}

// States of a draft handed to the old uploader that are not finished: it still holds (or will take) a place on the channel's calendar.
// refused, removed, cancelled, gone and failed hold none; scheduled and public are counted through the draft's own meta.youtube record.
const UPLOADER_OPEN = new Set(['sent', 'queued', 'uploading', 'unclear', 'kept']);

/**
 * The times (ms) of a channel's videos that hold a place on its calendar: scheduled on YouTube or already public.
 * A video whose schedule was cancelled holds none, and neither does one that was removed on YouTube. A direct public upload counts at the
 * time it went up. An upload that was cut off keeps its slot until the owner decides (meta.upload_attempt).
 *
 * Videos waiting at the old uploader count too, so this dashboard never offers a slot the uploader will take: with the publish time the
 * uploader reported when it has one; a video that is only queued (no time yet) takes the channel's next free slot, one per waiting video in
 * the order they were sent. plan = { slots, limit, now } is needed to place those; without it they are not counted.
 */
export function takenTimes(drafts, channelId, plan = null) {
  const out = [];
  const unplaced = [];
  for (const { meta } of drafts) {
    if ((meta.channel_id || 'default') !== channelId) continue;
    const y = meta.youtube;
    if (y?.video_id) {
      if (y.removed_at) continue;
      const at = Date.parse(y.publish_at || '') || (y.privacy === 'public' ? Date.parse(y.published_at || '') : NaN);
      if (Number.isFinite(at)) out.push(at);
      continue;
    }
    const attempt = meta.upload_attempt;
    if (attempt && ['started', 'cut_off'].includes(attempt.state)) {
      const at = Date.parse(attempt.publish_at || '') || (attempt.privacy === 'public' ? Date.parse(attempt.started_at || '') : NaN);
      if (Number.isFinite(at)) out.push(at);
      continue;
    }
    const sent = meta.uploader;
    if (sent && UPLOADER_OPEN.has(sent.state)) {
      const at = Date.parse(sent.publish_at || '');
      if (Number.isFinite(at)) out.push(at);
      else unplaced.push(Date.parse(sent.sent_at || '') || 0);
    }
  }
  if (plan && unplaced.length) {
    for (const _ of unplaced.sort((a, b) => a - b)) {
      const at = nextFreeSlot({ slots: plan.slots, limit: plan.limit, taken: out, now: plan.now });
      if (at !== null) out.push(at);
    }
  }
  return out;
}
