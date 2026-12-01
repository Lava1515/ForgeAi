// "Make a short" defaults of one channel (the channel field `forge_short`) and what the prompt may say about a channel.
// claude-pro · claude-sonnet-5-5 · 2026-11-26. No niche is written here: the words come from the channel (name, description, profile).
// The shape: { route?: one of ROUTES, length?: 30|60, voice?: 'auto' | voice id, daily?: { enabled?: boolean, count?: 1..4, time?: 'HH:MM' },
//   trending?: { channels?: ['@handle' | 'UC...'], queries?: ['search words'] } }  (trending: what the planner's scan follows, see trending.js).
import { ROUTES, LENGTHS } from './cli.js';
import { validateTrending } from './trending.js';

export const DAILY_FIRST_HOUR = 7;  // nothing runs overnight (owner, 2026-11-19): no daily time before 07:00 ...
export const DAILY_LAST_HOUR = 20;  // ... or from 21:00 on: a job takes up to an hour, and a late catch-up must not run into the night
export const DAILY_MAX_COUNT = 4;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const VOICE_RE = /^[a-z0-9-]{1,40}$/;

export const minutesOf = (time) => { const m = TIME_RE.exec(String(time ?? '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
/** True when a clock minute (0..1439) is inside the hours in which the daily maker may queue something. */
export const insideDailyHours = (minute) => minute >= DAILY_FIRST_HOUR * 60 && minute < (DAILY_LAST_HOUR + 1) * 60;

const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const only = (obj, keys, what) => { for (const k of Object.keys(obj)) if (!keys.includes(k)) throw new TypeError(`Invalid ${what}: unknown field "${k}"`); };

/** Strict check for the channel API. null clears the field. Returns the cleaned object, or throws TypeError like the neighbouring fields. */
export function validateForgeShort(value) {
  if (value === null) return null;
  if (!plain(value)) throw new TypeError('Invalid forge_short');
  only(value, ['route', 'length', 'voice', 'daily', 'trending'], 'forge_short');
  const out = {};
  if (value.route !== undefined) {
    if (typeof value.route !== 'string' || !ROUTES.includes(value.route)) throw new TypeError(`Invalid forge_short route (one of ${ROUTES.join(', ')})`);
    out.route = value.route;
  }
  if (value.length !== undefined) {
    if (!LENGTHS.includes(value.length)) throw new TypeError('Invalid forge_short length (30 or 60)');
    out.length = value.length;
  }
  if (value.voice !== undefined) {
    if (typeof value.voice !== 'string' || (value.voice !== 'auto' && !VOICE_RE.test(value.voice))) throw new TypeError('Invalid forge_short voice (auto or a voice id)');
    out.voice = value.voice;
  }
  if (value.daily !== undefined) {
    if (!plain(value.daily)) throw new TypeError('Invalid forge_short daily');
    only(value.daily, ['enabled', 'count', 'time'], 'forge_short daily');
    const d = {};
    if (value.daily.enabled !== undefined) { if (typeof value.daily.enabled !== 'boolean') throw new TypeError('Invalid forge_short daily enabled (true or false)'); d.enabled = value.daily.enabled; }
    if (value.daily.count !== undefined) {
      if (!Number.isInteger(value.daily.count) || value.daily.count < 1 || value.daily.count > DAILY_MAX_COUNT) throw new TypeError(`Invalid forge_short daily count (1 to ${DAILY_MAX_COUNT})`);
      d.count = value.daily.count;
    }
    if (value.daily.time !== undefined) {
      const minute = minutesOf(value.daily.time);
      if (minute === null) throw new TypeError('Invalid forge_short daily time (HH:MM, 24 hours, local time)');
      if (!insideDailyHours(minute)) throw new TypeError('Invalid forge_short daily time: nothing starts between 21:00 and 07:00');
      d.time = value.daily.time;
    }
    out.daily = d;
  }
  if (value.trending !== undefined && value.trending !== null) {
    const t = validateTrending(value.trending);
    if ((t.channels ?? []).length || (t.queries ?? []).length) out.trending = t;
  }
  return out;
}

/** Lenient read of a stored channel: a value that no longer passes (a hand-edited file) counts as "not set". */
export function readForgeShort(channel) {
  if (!channel || channel.forge_short === undefined || channel.forge_short === null) return {};
  try { return validateForgeShort(channel.forge_short) ?? {}; } catch { return {}; }
}

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

/** What the author may be told about a channel: public text fields only (never a key, secret or token). */
export function channelBrief(channel) {
  if (!channel || typeof channel !== 'object') return null;
  const profile = channel.profile && typeof channel.profile === 'object' ? channel.profile : {};
  const brief = {
    name: clean(channel.name, 100), description: clean(channel.description, 400), niche: clean(profile.niche, 200),
    avoid: Array.isArray(profile.avoid) ? profile.avoid.slice(0, 10).map((a) => clean(a, 80)).filter(Boolean) : [],
  };
  return brief.name || brief.description || brief.niche ? brief : null;
}
