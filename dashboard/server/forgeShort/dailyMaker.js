// The daily maker: once per local day, for each channel that has switched it on (channel field forge_short.daily.enabled), queue `count` Auto jobs
// in the "Make a short" queue. claude-pro · claude-sonnet-5-5 · 2026-11-26.
// It is OFF unless a channel says enabled: true. It only ever calls `create` (a job ends at a draft in the library): it imports nothing that
// publishes, schedules or uploads (project rule 6), and it never queues between 21:00 and 07:00 local, nor while Pause or the kill switch is on.
// The day it last queued for a channel is kept in a small JSON file next to the job records, so a dashboard restart never queues the day twice.
import fs from 'node:fs';
import path from 'node:path';
import { readForgeShort, minutesOf, insideDailyHours } from './channelDefaults.js';

const pad = (n) => String(n).padStart(2, '0');
export const localDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const readJson = (file) => { try { const v = JSON.parse(fs.readFileSync(file, 'utf8')); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };

/**
 * create(body)  queues one job (the forge-short queue's own create); the only thing this module ever calls on it.
 * channels()    -> the channel list; haltFn() -> a reason string while Pause or the kill switch is on, else null.
 * stateFile     where the last run day per channel is kept. now/setT/clearT are injectable for tests.
 */
export function createDailyMaker({ create, channels, haltFn = () => null, stateFile, now = () => Date.now(), setT = setTimeout, clearT = clearTimeout, tickMs = 60 * 1000, firstTickMs = 10 * 1000, log = () => {} } = {}) {
  let timer = null;
  let running = false;

  const read = () => readJson(stateFile);
  const write = (state) => {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    const tmp = `${stateFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 1));
    fs.renameSync(tmp, stateFile);
  };

  /** One look at the clock. Returns the list of { channel, queued } it queued (empty when nothing was due). */
  function tick() {
    const out = [];
    try {
      if (haltFn()) return out;
      const t = new Date(now());
      const minute = t.getHours() * 60 + t.getMinutes();
      if (!insideDailyHours(minute)) return out;
      const today = localDay(t);
      for (const channel of channels() ?? []) {
        const daily = readForgeShort(channel).daily;
        if (!channel?.id || daily?.enabled !== true) continue;
        const at = minutesOf(daily.time ?? '09:00');
        if (at === null || !insideDailyHours(at) || minute < at) continue;
        const state = read();
        if (state[channel.id] === today) continue;
        write({ ...state, [channel.id]: today }); // marked first: a crash half way never queues the day twice
        const count = daily.count ?? 1;
        let queued = 0;
        for (let n = 0; n < count; n += 1) {
          try { create({ sentence: '', route: 'auto', voice: 'auto', model: 'sonnet', channel: channel.id }); queued += 1; } catch (error) {
            log(`daily maker: ${channel.id}: ${error?.message ?? error}`);
            if (error?.status === 429 && queued === 0) { const s = read(); delete s[channel.id]; write(s); } // the line was full: try again on the next look
            break;
          }
        }
        out.push({ channel: channel.id, queued });
      }
    } catch (error) { log(`daily maker: ${error?.message ?? error}`); }
    return out;
  }

  function start() {
    if (running) return;
    running = true;
    const arm = (ms) => { timer = setT(() => { tick(); if (running) arm(tickMs); }, ms); timer?.unref?.(); };
    arm(firstTickMs); // a dashboard that starts late in the day catches up once, shortly after it is up
  }
  function stop() { running = false; if (timer) clearT(timer); timer = null; }

  /** For the page: one entry per channel that has a daily setting. */
  function status() {
    const state = read();
    const list = [];
    for (const channel of channels() ?? []) {
      const daily = readForgeShort(channel).daily;
      if (channel?.id && daily) list.push({ channel: channel.id, name: String(channel.name || channel.id), enabled: daily.enabled === true, count: daily.count ?? 1, time: daily.time ?? '09:00', lastRun: state[channel.id] ?? null });
    }
    return list;
  }

  return { tick, start, stop, status };
}
