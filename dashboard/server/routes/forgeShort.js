// "Make a short" routes (claude-pro · claude-sonnet-5-5 · 2026-11-21). The box in the dashboard starts a headless Claude session that makes one short with the
// skill forge-short. Nothing here, and nothing in forgeShort/, publishes or talks to the uploader: a job ends at a draft in the library.
//   GET  /api/forge-short/options           routes, lengths, voices (from the skill's voices folder), models, channels
//   GET  /api/forge-short/jobs              all jobs: running first, then stopped, queued (in order), then finished
//   POST /api/forge-short/jobs              { sentence?, route?, length?, voice?, model?, channel? }
//   GET  /api/forge-short/jobs/:id          one job with the log tail, publish.json, the author's last message
//   POST /api/forge-short/jobs/:id/cancel   stops this job's own process (and its children); a queued job just leaves the queue
//   POST /api/forge-short/jobs/:id/resume   continues a job that stopped on the Claude limit (or failed) in the same session
//   GET  /api/forge-short/jobs/:id/video    final.mp4 of the job folder (ranges work)
//   GET  /api/forge-short/jobs/:id/sheet    final_sheet.jpg
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createForgeShort, ForgeShortError, ID_RE } from '../forgeShort/jobs.js';
import { getAllChannels } from './channelsManager.js';
import { onKillSwitch } from './control.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let shared = null;

/** The one queue of this dashboard process, built from the same environment the other routes read (FORGEAI_ROOT, FORGEAI_AGENT_JOBS_DIR, FORGEAI_DRAFTS_DIR). */
export function defaultForgeShort() {
  if (shared) return shared;
  const root = process.env.FORGEAI_ROOT || path.resolve(HERE, '../../..');
  shared = createForgeShort({
    root,
    jobsDir: process.env.FORGEAI_AGENT_JOBS_DIR || path.join(root, 'output', 'agent-jobs'),
    draftsDir: process.env.FORGEAI_DRAFTS_DIR || path.join(root, 'output', 'drafts'),
    channelIds: () => { try { return [...new Set(['default', ...getAllChannels().map((c) => c.id).filter(Boolean)])]; } catch { return ['default']; } },
    // id -> the channel's name, so the page never has to show an id
    channelNames: () => { try { return Object.fromEntries(getAllChannels().filter((c) => c?.id).map((c) => [c.id, String(c.name || c.id)])); } catch { return {}; } },
  });
  return shared;
}

const wrap = (fn) => (req, res, next) => {
  try { fn(req, res); } catch (error) {
    if (error instanceof ForgeShortError) return res.status(error.status).json({ error: error.message });
    next(error);
  }
};
const idOf = (req) => { const id = String(req.params.id ?? ''); if (!ID_RE.test(id)) throw new ForgeShortError(404, 'No such job'); return id; };

const hooked = new WeakSet();

export function mountForgeShort(app, forgeShort = defaultForgeShort()) {
  if (!hooked.has(forgeShort)) { hooked.add(forgeShort); onKillSwitch(() => forgeShort.stopAll('Stopped by the kill switch')); }
  forgeShort.recover(); // a job left "running" by a dashboard restart becomes failed
  forgeShort.pump(); // jobs that were still waiting go on in their order
  app.get('/api/forge-short/options', wrap((req, res) => res.json(forgeShort.options())));
  app.get('/api/forge-short/jobs', wrap((req, res) => res.json({ jobs: forgeShort.list() })));
  app.post('/api/forge-short/jobs', wrap((req, res) => res.status(201).json({ job: forgeShort.create(req.body ?? {}) })));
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
