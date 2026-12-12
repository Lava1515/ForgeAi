// "Make a short" routes (claude-pro · claude-sonnet-5-5 · 2026-11-21). The box in the dashboard starts a headless Claude session that makes one short with the
// skill forge-short. Nothing here, and nothing in forgeShort/, publishes or talks to the uploader: a job ends at a draft in the library.
//   GET  /api/forge-short/options           routes, lengths, voices (from the skill's voices folder), models, channels
//   GET  /api/forge-short/jobs              all jobs: running first, then stopped, queued (in order), then finished
//   POST /api/forge-short/jobs              { sentence?, route?, length?, voice?, model?, channel?, count?, thinker?, reviewer? } -> { job (the first), jobs }; count 1 to 5, only with an empty sentence
//   POST /api/forge-short/revoice           { draft: "cb-hm-...", voice } -> { job }: the same video with another narrator; the picture is not built again
//   GET  /api/forge-short/jobs/:id          one job with the log tail, publish.json, the author's last message
//   POST /api/forge-short/jobs/:id/cancel   stops this job's own process (and its children); a queued job just leaves the queue
//   POST /api/forge-short/jobs/:id/resume   continues a job that stopped on the Claude limit (or failed) in the same session
//   GET  /api/forge-short/jobs/:id/video    final.mp4 of the job folder (ranges work)
//   GET  /api/forge-short/jobs/:id/sheet    final_sheet.jpg
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createForgeShort, ForgeShortError, ID_RE, QUEUE_DIRNAME, runGates } from '../forgeShort/jobs.js';
import { createDailyMaker } from '../forgeShort/dailyMaker.js';
import { getAllChannels } from './channelsManager.js';
import { scanAuth } from './channel.js';
import { trendingFor } from '../forgeShort/trending.js';
import { applyRevoiceToDraft } from '../forgeShort/revoice.js';
import { onKillSwitch, pipelineHalt } from './control.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let shared = null;
let sharedDaily = null;

/** The one queue of this dashboard process, built from the same environment the other routes read (FORGEAI_ROOT, FORGEAI_AGENT_JOBS_DIR, FORGEAI_DRAFTS_DIR). */
export function defaultForgeShort() {
  if (shared) return shared;
  const root = process.env.FORGEAI_ROOT || path.resolve(HERE, '../../..');
  const jobsDir = process.env.FORGEAI_AGENT_JOBS_DIR || path.join(root, 'output', 'agent-jobs');
  shared = createForgeShort({
    root,
    jobsDir,
    // before each review round: measured checks of the scene and the reviewer's strips (blender_worker/codebuilt/gates.py, Phase 1 gates)
    gateFn: runGates({ root, queueDir: path.join(jobsDir, QUEUE_DIRNAME) }),
    draftsDir: process.env.FORGEAI_DRAFTS_DIR || path.join(root, 'output', 'drafts'),
    channelIds: () => { try { return [...new Set(['default', ...getAllChannels().map((c) => c.id).filter(Boolean)])]; } catch { return ['default']; } },
    // id -> the channel's name, so the page never has to show an id
    channelNames: () => { try { return Object.fromEntries(getAllChannels().filter((c) => c?.id).map((c) => [c.id, String(c.name || c.id)])); } catch { return {}; } },
    // the channel itself (its forge_short defaults and its public text), read fresh for every job
    channelOf: (id) => getAllChannels().find((c) => c?.id === id) ?? null,
    // what is being watched right now, for the planner: only for a channel whose forge_short.trending names channels or search words
    applyRevoice: applyRevoiceToDraft,
    trendingFn: (id, { signal } = {}) => trendingFor(getAllChannels().find((c) => c?.id === id) ?? null, { cacheDir: path.join(root, 'data', 'trends'), authFor: (channel) => scanAuth(channel), signal }),
  });
  return shared;
}

/** What the Make a short button sends when nothing is chosen (owner, 2026-12-01): a request that does not name a planner gets the default one
 * (Opus), and with a planner a request that names no length leaves the length to the planner. `thinker: 'none'` still switches the planner off. */
export function withButtonDefaults(body = {}, defaultThinker = 'opus', defaultReviewer = 'auto') {
  if (!body || typeof body !== 'object') return body;
  // A request that does not name a reviewer gets one (owner, 2026-12-01): a model that is not the builder. `reviewer: 'none'` switches it off.
  const out = body.reviewer === undefined ? { ...body, reviewer: defaultReviewer } : body;
  if (out.thinker !== undefined) return out;
  return { ...out, thinker: defaultThinker, ...(out.length === undefined || out.length === null ? { length: 'auto' } : {}) };
}

/** The daily maker of this dashboard process. OFF for every channel until the channel's own setting says enabled; Pause and the kill switch hold it. */
export function defaultDailyMaker(forgeShort = defaultForgeShort()) {
  if (sharedDaily) return sharedDaily;
  sharedDaily = createDailyMaker({
    create: (body) => forgeShort.create(withButtonDefaults(body)),
    channels: () => { try { return getAllChannels(); } catch { return []; } },
    haltFn: () => pipelineHalt(),
    stateFile: path.join(forgeShort.queueDir, 'daily-state.json'),
    log: (m) => console.warn(m),
  });
  return sharedDaily;
}

const wrap = (fn) => (req, res, next) => {
  try { fn(req, res); } catch (error) {
    if (error instanceof ForgeShortError) return res.status(error.status).json({ error: error.message });
    next(error);
  }
};
const idOf = (req) => { const id = String(req.params.id ?? ''); if (!ID_RE.test(id)) throw new ForgeShortError(404, 'No such job'); return id; };

const hooked = new WeakSet();

export function mountForgeShort(app, forgeShort = defaultForgeShort(), { daily = forgeShort === shared ? defaultDailyMaker(forgeShort) : null } = {}) {
  if (!hooked.has(forgeShort)) { hooked.add(forgeShort); onKillSwitch(() => forgeShort.stopAll('Stopped by the kill switch')); }
  forgeShort.recover(); // a job left "running" by a dashboard restart becomes failed
  forgeShort.pump(); // jobs that were still waiting go on in their order
  daily?.start();
  app.get('/api/forge-short/options', wrap((req, res) => res.json({ ...forgeShort.options(), daily: daily ? daily.status() : [] })));
  app.get('/api/forge-short/jobs', wrap((req, res) => res.json({ jobs: forgeShort.list() })));
  app.post('/api/forge-short/jobs', wrap((req, res) => { const jobs = forgeShort.createMany(withButtonDefaults(req.body ?? {})); res.status(201).json({ job: jobs[0], jobs }); }));
  app.post('/api/forge-short/revoice', wrap((req, res) => res.status(201).json({ job: forgeShort.revoice(req.body ?? {}) })));
  app.get('/api/forge-short/jobs/:id', wrap((req, res) => res.json({ job: forgeShort.get(idOf(req)) })));
  app.post('/api/forge-short/jobs/:id/cancel', wrap((req, res) => res.json({ job: forgeShort.cancel(idOf(req)) })));
  app.post('/api/forge-short/jobs/:id/resume', wrap((req, res) => res.json({ job: forgeShort.resume(idOf(req)) })));
  for (const [kind, type] of [['video', 'video/mp4'], ['sheet', 'image/jpeg']]) {
    app.get(`/api/forge-short/jobs/:id/${kind}`, wrap((req, res) => {
      const file = forgeShort.fileOf(idOf(req), kind);
      if (!file) throw new ForgeShortError(404, 'Not there yet');
      res.sendFile(file, { headers: { 'Content-Type': type, 'Cache-Control': 'no-store' } });
    }));
  }
  return forgeShort;
}
