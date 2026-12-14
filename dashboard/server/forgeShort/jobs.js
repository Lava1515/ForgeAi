// "Make a short": the queue and the runner. One headless Claude CLI session at a time makes one short with the skill forge-short.
// claude-pro · claude-sonnet-5-5 · 2026-11-21. This file never imports the YouTube routes and never publishes: a job ends at a draft in
// the library; Publish and Schedule stay the owner's buttons on the draft.
//
// Records are small JSON files in <agent-jobs>/_forge-short-queue/ so that they survive a dashboard restart:
//   <id>.json (the record)  <id>.log (the CLI's raw stream-json, kept)  <id>.policy.json + <id>.settings.json (the fence of that session)
// Only the process id this module started is ever stopped (killTree: that pid and its children, never by program name).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { killTree } from './lookCall.js';
import { MODELS, ROUTES, TEST_ROUTES, NAMED_ROUTES, LENGTHS, THINKERS, PLAN_TOOLS, PLAN_FILE, TRENDING_FILE, REVIEW_TOOLS, REVIEWERS, reviewFileFor, gatesDirFor, reviewInputDir, reviewReadable, MAX_FIXES, REVIEW_ROUNDS, reviewerFor, buildPrompt, buildPlanPrompt, buildReviewPrompt, buildSettings, cliCommand, cliEnv, forgeShortArgv, limitFrom, lineOf } from './cli.js';
import { buildPolicy, listProcesses, descendantsOf } from './guard.js';
import { join as joinCard, leaveAll as leaveCard, encodeCommand } from './card.js';
import { craftSkillFiles, skillZonesOf } from './craftSkills.js';
import { deriveStage, readPublish, servedFile } from './stage.js';
import { readForgeShort, channelBrief } from './channelDefaults.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const GUARD_FILE = path.join(HERE, 'guard.js');
export const QUEUE_DIRNAME = '_forge-short-queue';
export const MAX_QUEUED = 20;
export const MAX_COUNT = 5;
export const MAX_RUN_MS = 4 * 60 * 60 * 1000;
// Plan ahead (owner, 2026-12-10: "when a video is rendering the next one is being thought"): while the current job is past its plan phase, the
// planner (and its trending scan) of the next queued job runs in a second slot. Only a planner ever runs there: it uses no Blender, voice or card.
// Set to false to go back to strictly one session at a time.
export const PLAN_AHEAD = true;
// Two at once (owner, 2026-12-10): the second slot runs a whole video job (plan, build, review, finish) beside the current one, not only its
// planner. Two sessions at most. What keeps two videos off the graphics card at the same time is no longer "one builder session" but the card
// gate in guard.js, which every Blender command and every voice take of a session passes. Set to false for plan-ahead alone (needs PLAN_AHEAD).
export const TWO_AT_ONCE = true;
export const ID_RE = /^fs-\d{4}-[a-z0-9-]{1,36}$/;
const SENTENCE_MAX = 300;
const TAIL_BYTES = 256 * 1024;
const TAIL_LINES = 40;
const ACTIVE = new Set(['queued', 'running']);
// "Redo the voice" (owner, 2026-12-02): a finished short gets another narrator, the picture stays. What the job folder must still hold for that.
export const REVOICE_DRAFT_RE = /^cb-(hm-[a-z0-9-]{3,48})$/;
export const REVOICE_NEEDS = ['final.mp4', 'voice/voiceover.wav', 'voice/timing.json', 'voice/request.json', 'audio/mix.wav', 'src/audio.py'];
export const REVOICE_MAX_MS = 30 * 60 * 1000;
// Stopping the tool (or a video's session) on the host does not stop the voice take it started inside the container, which would keep the card
// while the next job starts. This ends every voice take of that one job folder (matched by its path in the command line: the revoice folder of a
// voice job, the whole job folder of a video job) and answers when it is gone or after 20 s.
const STOP_TAKE = "import os,signal,sys\nm=sys.argv[1]\nfor p in os.listdir('/proc'):\n    if p.isdigit() and int(p)!=os.getpid():\n        try:\n            c=open('/proc/'+p+'/cmdline','rb').read().decode('utf-8','replace')\n            if 'voice.py' in c and m in c: os.kill(int(p),signal.SIGKILL)\n        except Exception: pass\n";
export function defaultStopRevoiceTake(source, { whole = false, container = 'forgeai-narrative' } = {}) {
  return new Promise((resolve) => {
    execFile('docker', ['exec', container, 'python3', '-c', STOP_TAKE, `/agent-jobs/${path.basename(source)}/${whole ? '' : 'revoice/'}`], { windowsHide: true, timeout: 20000 }, () => resolve());
  });
}

const pad = (n) => String(n).padStart(2, '0');
const stamp = (d) => `${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
export const slugOf = (sentence) => {
  const words = String(sentence ?? '').normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
    .filter((w) => !['a', 'an', 'the', 'of', 'to', 'if', 'what', 'make', 'short', 'about', 'video'].includes(w));
  let slug = '';
  for (const w of words) { if ((slug ? slug.length + 1 : 0) + w.length > 26) break; slug = slug ? `${slug}-${w}` : w; }
  return slug || 'auto';
};
const cleanSentence = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
const BOOTED_AT = Date.now() - os.uptime() * 1000; // a process id written down before the PC started belongs to some other program by now
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; } };
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

export class ForgeShortError extends Error { constructor(status, message) { super(message); this.status = status; } }

export function createForgeShort({
  root, jobsDir, draftsDir, now = () => Date.now(), spawnImpl = spawn, commandFor = cliCommand, envFor = cliEnv, killTreeFn = killTree,
  channelIds = () => ['default'], channelNames = () => ({}), channelOf = () => null, trendingFn = null, gateFn = null, gateMs = 3 * 60 * 60 * 1000, revoiceCommand = null, applyRevoice = null, revoiceMaxMs = REVOICE_MAX_MS, stopRevoiceTake = defaultStopRevoiceTake, craftSkillsFn = craftSkillFiles, guardFile = GUARD_FILE, planAhead = PLAN_AHEAD, twoAtOnce = TWO_AT_ONCE, pollMs = 2000, maxRunMs = MAX_RUN_MS, scanMs = 90 * 1000, setT = setTimeout, clearT = clearTimeout, onChange = () => {},
} = {}) {
  const repo = path.resolve(root).replace(/\\/g, '/');
  const queueDir = path.join(jobsDir, QUEUE_DIRNAME);
  const voicesDir = path.join(repo, '.claude', 'skills', 'forge-short', 'voices');
  const jobs = new Map();
  let loaded = false;
  let current = null; // { job, child, timer }
  let aheadSlot = null; // the second slot: the next job in line, as a whole (TWO_AT_ONCE) or only its planner (PLAN_AHEAD alone)
  const slotOf = (job) => [current, aheadSlot].find((s) => s?.job === job) ?? null;
  let aheadHold = false; // plan-ahead alone: a planner that ran ahead did not end well (the usage limit, an error): no other is started ahead until a job starts in the main slot
  // Sessions the dashboard before this one left running (found by load): no job starts beside them, so a restart never puts two builders on the card.
  // ponytail: "still running" is the process id alone (on Windows the cmd shim, which lives as long as its session). A number that Windows gave to
  // another program after the session ended would hold the queue, so the hold ends at that session's own time limit at the latest, and a
  // dashboard restart clears it. If that ever bites, match the session id in the process's command line instead.
  let strays = []; let strayTimer = null;
  // A review gate that could not be stopped (gateFirst) leaves a stray with every process that outlived the stop, each with its start time:
  // it holds while any of them still runs as that same process (a number Windows gave again to another program does not count), with no
  // time limit, and it holds the card's own line too (a front entry, refreshed), so a running video's next Blender command waits as well.
  let snap = null;
  const startTimes = () => {
    if (!snap || now() - snap.at > 5000) { let m = null; try { m = new Map(listProcesses().map((r) => [r[0], r[3] ?? null])); } catch { /* unknown */ } snap = { at: now(), m }; }
    return snap.m;
  };
  const stillRuns = (s) => { const m = startTimes(); return s.pids.some((p) => (m ? m.has(p.pid) && (p.started == null || m.get(p.pid) === p.started) : pidAlive(p.pid))); };
  const held = () => {
    strays = strays.filter((s) => {
      if (!s.pids) return now() < s.until && pidAlive(s.pid);
      const on = stillRuns(s);
      try { if (on) joinCard(queueDir, s.hold, { pid: process.pid, front: true }); else leaveCard(queueDir, s.hold); } catch { /* the queue still holds */ }
      if (!on) { const j = jobs.get(s.job); if (j?.stray === s) { j.stray = undefined; save(j); } }
      return on;
    });
    return strays.length > 0;
  };
  // A job stopped on the Claude usage limit holds the line (owner, 2026-12-10): the limit is one for the whole account, so the next video would
  // only start and stop on it too. Resume or Cancel on that job lets the line go on. A voice job at the head of the line needs no Claude and runs.
  // A job that is already being made goes on; when it meets the limit too it goes back into the line (see finish), so there is one stopped card.
  const limitStop = () => [...jobs.values()].find((j) => j.state === 'stopped') ?? null;
  const waitingCount = () => [...jobs.values()].filter((j) => j.state === 'queued').length + (aheadSlot && !twoAtOnce ? 1 : 0); // a job only planned ahead keeps its place in the line
  let settling = 0; // voice takes of stopped jobs still being ended inside the container: no job starts until this is 0
  // Meanwhile the dashboard holds the card at the front of its line (card.js), so the other video's next Blender or voice command waits too.
  // Before a video's session is stopped from outside, the dashboard takes the front of the card line for it, so no other video's command
  // starts in the moment between the kill and the end of its voice take (settle lets go).
  const holdCard = (job) => { try { joinCard(queueDir, job.id, { pid: process.pid, front: true }); } catch { /* the take is still stopped */ } };
  const settle = (job) => {
    settling += 1;
    holdCard(job);
    Promise.resolve().then(() => stopRevoiceTake(job.kind === 'revoice' ? job.source : dirOf(job), { whole: job.kind !== 'revoice' })).catch(() => {})
      .then(() => { leaveCard(queueDir, job.id); settling -= 1; pump(); });
  };

  const file = (id, ext) => path.join(queueDir, `${id}${ext}`);
  const save = (job) => {
    fs.mkdirSync(queueDir, { recursive: true });
    const tmp = `${file(job.id, '.json')}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(job, null, 1));
    fs.renameSync(tmp, file(job.id, '.json'));
    onChange(job);
  };

  // ---- startup: records on disk. A job that says "running" has no live process of ours: it failed with the dashboard. ----------------
  function load() {
    if (loaded) return;
    loaded = true;
    let names = [];
    try { names = fs.readdirSync(queueDir); } catch { return; }
    for (const name of names) {
      if (!/^fs-.*\.json$/.test(name) || /\.(?:policy|settings)\.json$/.test(name)) continue;
      const job = readJson(path.join(queueDir, name));
      if (!job || !ID_RE.test(job.id ?? '')) continue;
      jobs.set(job.id, job);
      if (job.state === 'running') {
        const stray = Number.isInteger(job.pid) && (job.runStartedAt ?? 0) > BOOTED_AT && pidAlive(job.pid);
        // Written into the record, so a second restart while that session still lives holds the queue too.
        if (stray) job.stray = { pid: job.pid, from: job.runStartedAt, until: job.runStartedAt + (job.kind === 'revoice' ? revoiceMaxMs : maxRunMs) };
        if (job.kind === 'revoice' ? typeof job.source === 'string' && !job.applying : !stray) settle(job); // a voice take it started may still hold the card
        job.applying = undefined;
        Object.assign(job, { state: 'failed', endedAt: now(), runStartedAt: undefined, error: `Dashboard restarted while this job was running.${stray ? ` Its old session (process ${job.pid}) is still running: no job starts until it has ended.` : ''}`, elapsedMs: (job.elapsedMs ?? 0) + (job.runStartedAt ? now() - job.runStartedAt : 0) });
        save(job);
      }
      const s = job.stray;
      if (s && Number.isInteger(s.pid) && s.from > BOOTED_AT && now() < s.until && pidAlive(s.pid)) strays.push(s);
      else if (Array.isArray(s?.pids)) strays.push(s); // a stuck review gate: held() checks its processes
    }
  }

  function voices() {
    const out = [];
    try {
      for (const e of fs.readdirSync(voicesDir, { withFileTypes: true })) {
        if (!e.isDirectory() || !/^[a-z0-9-]{1,40}$/.test(e.name)) continue;
        const v = readJson(path.join(voicesDir, e.name, 'voice.json'));
        // A voice with a person's name (Voices page, Rename) is listed as "Name (who it is)": the page shows the part before the bracket as the short name.
        if (v) out.push({ id: e.name, who: `${typeof v.name === 'string' && v.name.trim() ? `${v.name.trim().slice(0, 40)} (` : ''}${String(v.who ?? e.name).slice(0, 200)}${typeof v.name === 'string' && v.name.trim() ? ')' : ''}` });
      }
    } catch { /* no voices folder */ }
    return out;
  }

  function options() {
    return {
      routes: ROUTES, lengths: LENGTHS, models: Object.keys(MODELS), defaultModel: 'sonnet', defaultLength: 30, maxSentence: SENTENCE_MAX,
      voices: [{ id: 'auto', who: 'Auto (the skill chooses)' }, ...voices()], channels: channelIds(), channelNames: channelNames(), maxCount: MAX_COUNT,
      channelDefaults: channelDefaults(), thinkers: THINKERS, defaultThinker: 'opus', reviewers: REVIEWERS, defaultReviewer: 'auto',
    };
  }

  // The channel field forge_short (see channelDefaults.js), for every channel that has one. A bad stored value counts as not set.
  function channelDefaults() {
    const out = {};
    for (const id of channelIds()) {
      let ch = null; try { ch = channelOf(id); } catch { /* channel list unreadable */ }
      const d = readForgeShort(ch);
      if (Object.keys(d).length) out[id] = d;
    }
    return out;
  }
  function briefOf(id) { try { return channelBrief(channelOf(id)); } catch { return null; } }

  function uniqueId(sentence) {
    const base = `${stamp(new Date(now()))}-${slugOf(sentence)}`;
    for (let n = 1; n < 100; n += 1) {
      const tail = n === 1 ? '' : `-${n}`;
      const slug = `${base}${tail}`;
      const id = `fs-${slug}`; const draft = `hm-${slug}`;
      if (!jobs.has(id) && !isDir(path.join(jobsDir, id)) && !isDir(path.join(jobsDir, draft)) && !isDir(path.join(draftsDir, `cb-${draft}`))) return { id, draftId: draft };
    }
    throw new ForgeShortError(409, 'Could not find a free job name; try a different sentence');
  }

  // One request makes `count` jobs (count 1 to 5, only with an empty sentence). Everything is checked once, before the first job is made.
  function createMany(body = {}) {
    load();
    const sentence = cleanSentence(body.sentence);
    if (sentence.length > SENTENCE_MAX) throw new ForgeShortError(400, `The sentence is longer than ${SENTENCE_MAX} characters`);
    const rawCount = body.count ?? 1;
    if (!Number.isInteger(rawCount) || rawCount < 1 || rawCount > MAX_COUNT) throw new ForgeShortError(400, `How many must be a whole number from 1 to ${MAX_COUNT}`);
    if (rawCount > 1 && sentence) throw new ForgeShortError(400, 'How many can be more than 1 only when the sentence is empty');
    if (waitingCount() + rawCount > MAX_QUEUED) throw new ForgeShortError(429, `${MAX_QUEUED} jobs are already waiting`);
    const model = String(body.model ?? 'sonnet').toLowerCase(); const channel = String(body.channel ?? 'default');
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(channel) || !channelIds().includes(channel)) throw new ForgeShortError(400, 'Unknown channel');
    // The channel's own defaults fill what the request leaves on Auto (route, voice) or leaves out (length). A voice folder deleted later counts as Auto.
    let defaults = {}; try { defaults = readForgeShort(channelOf(channel)); } catch { /* none */ }
    let route = String(body.route ?? 'auto').toLowerCase();
    let voice = String(body.voice ?? 'auto');
    // Length "auto" and a thinker go together: only a planner can choose the length (owner, 2026-11-26: one button, Opus does the thinking).
    const thinker = String(body.thinker ?? 'none').toLowerCase();
    if (!THINKERS.includes(thinker)) throw new ForgeShortError(400, 'Unknown thinker');
    const lengthAuto = body.length === 'auto';
    if (lengthAuto && thinker === 'none') throw new ForgeShortError(400, 'Length Auto needs a thinker');
    // The reviewer (owner, 2026-12-01): 'auto' picks a model that is not the builder; a named one must not be the builder (nobody reviews their own work).
    const reviewerAsked = String(body.reviewer ?? 'none').toLowerCase();
    if (!REVIEWERS.includes(reviewerAsked)) throw new ForgeShortError(400, 'Unknown reviewer');
    let length = lengthAuto || body.length === undefined || body.length === null ? (defaults.length ?? 30) : Number(body.length);
    if (!ROUTES.includes(route)) throw new ForgeShortError(400, 'Unknown route');
    if (!Object.hasOwn(MODELS, model)) throw new ForgeShortError(400, 'Unknown model');
    if (reviewerAsked === model) throw new ForgeShortError(400, 'The reviewer must be a different model than the builder');
    const reviewer = reviewerAsked === 'none' ? null : reviewerAsked === 'auto' ? reviewerFor(model) : reviewerAsked;
    if (!LENGTHS.includes(length)) throw new ForgeShortError(400, 'Length must be 30 or 60 seconds');
    if (voice !== 'auto' && !voices().some((v) => v.id === voice)) throw new ForgeShortError(400, 'Unknown voice');
    if (route === 'auto' && defaults.route) route = defaults.route;
    if (TEST_ROUTES.includes(route)) { // the test routes make 30 s videos only (chain.md, kids.md)
      if (!lengthAuto && body.length !== undefined && body.length !== null && length !== 30) throw new ForgeShortError(400, `The ${route} route makes 30 second videos`); // a channel default of 60 is not an error: it becomes 30
      length = 30;
    }
    if (voice === 'auto' && defaults.voice && voices().some((v) => v.id === defaults.voice)) voice = defaults.voice;
    const made = [];
    for (let n = 0; n < rawCount; n += 1) {
      const { id, draftId } = uniqueId(sentence);
      const job = { version: 1, id, draftId, sentence, options: { route, length, voice, model, channel, ...(thinker !== 'none' ? { thinker, ...(lengthAuto ? { lengthAuto: true } : {}) } : {}), ...(reviewer ? { reviewer } : {}) }, ...(thinker !== 'none' ? { phase: 'plan' } : {}), state: 'queued', createdAt: now(), elapsedMs: 0, attempts: 0 };
      jobs.set(id, job);
      save(job);
      made.push(job);
    }
    pump();
    return made.map((j) => view(j));
  }
  const create = (body = {}) => createMany(body)[0];

  // ---- "Redo the voice": one finished draft, another voice, the same picture ----------------------------------------------------------
  // The job folder a draft was made from: the staging folder's import.json names it. Only a folder directly under the jobs folder counts.
  function revoiceSource(draftId) {
    const spec = readJson(path.join(jobsDir, draftId, 'import.json'));
    if (!spec || typeof spec.source !== 'string') return null;
    const source = path.resolve(spec.source);
    if (path.dirname(source).toLowerCase() !== path.resolve(jobsDir).toLowerCase() || !isDir(source)) return null;
    return REVOICE_NEEDS.every((n) => { try { return fs.statSync(path.join(source, n)).isFile(); } catch { return false; } }) ? source : null;
  }

  // Why a draft may not get a new voice right now, or null. Asked when the button is pressed, again when the job starts, and again before the draft is
  // changed: the owner may have published it while the job waited. An upload that was cut off counts too (the video may already be on YouTube).
  function revoiceBlock(draftId) {
    const meta = readJson(path.join(draftsDir, `cb-${draftId}`, 'metadata.json'));
    if (!meta) return { status: 404, message: 'This draft is not in the library' };
    if (meta.youtube || meta.upload_attempt) return { status: 409, message: 'This video is already on YouTube (uploaded, scheduled or being uploaded). Its sound cannot be changed there.' };
    return null;
  }

  function revoice(body = {}) {
    load();
    const m = REVOICE_DRAFT_RE.exec(String(body.draft ?? ''));
    if (!m) throw new ForgeShortError(400, 'Unknown draft');
    const draftId = m[1];
    const block = revoiceBlock(draftId);
    if (block) throw new ForgeShortError(block.status, block.message);
    const meta = readJson(path.join(draftsDir, `cb-${draftId}`, 'metadata.json'));
    const voice = String(body.voice ?? '');
    if (!voices().some((v) => v.id === voice)) throw new ForgeShortError(400, 'Unknown voice');
    const source = revoiceSource(draftId);
    if (!source) throw new ForgeShortError(409, 'The voice of this video cannot be redone alone: it was not made with Make a short, or its job folder no longer has the sound script.');
    if ([...jobs.values()].some((j) => ACTIVE.has(j.state) && j.draftId === draftId)) throw new ForgeShortError(409, 'A job for this video is already waiting or running');
    if (waitingCount() + 1 > MAX_QUEUED) throw new ForgeShortError(429, `${MAX_QUEUED} jobs are already waiting`);
    let id = null;
    for (let n = 1; n < 100 && !id; n += 1) { const c = `fs-${stamp(new Date(now()))}-voice-${n}`; if (!jobs.has(c) && !isDir(path.join(jobsDir, c))) id = c; }
    if (!id) throw new ForgeShortError(409, 'Too many voice jobs today');
    const job = { version: 1, id, kind: 'revoice', draftId, source, sentence: '', options: { route: 'revoice', voice, channel: String(meta.channel_id ?? 'default') }, state: 'queued', createdAt: now(), elapsedMs: 0, attempts: 0 };
    jobs.set(id, job);
    save(job);
    pump();
    return view(job);
  }

  // The tool does the take, the fit, the mix and the new sound on the video inside the job folder; it holds the one running slot like a video job,
  // because the voice needs the card. Only after it ends well is the draft in the library given the new video, sound and voice name.
  function startRevoice(job) {
    const block = revoiceBlock(job.draftId);
    if (block) return fail(job, block.message);
    let child;
    try {
      fs.mkdirSync(queueDir, { recursive: true });
      const cmd = (revoiceCommand ?? ((source, voice) => ({ bin: process.env.FORGEAI_PYTHON || 'python', args: [path.join(repo, '.claude', 'skills', 'forge-short', 'tools', 'revoice.py'), source, '--voice', voice] })))(job.source, job.options.voice);
      const out = fs.openSync(file(job.id, '.log'), 'a');
      try {
        child = spawnImpl(cmd.bin, cmd.args, { cwd: repo, env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' }, shell: false, windowsHide: true, stdio: ['ignore', out, out] });
      } finally { fs.closeSync(out); }
      Object.assign(job, { state: 'running', startedAt: job.startedAt ?? now(), runStartedAt: now(), endedAt: undefined, error: undefined, stopped: undefined, pid: child.pid, attempts: (job.attempts ?? 0) + 1 });
      save(job);
    } catch (error) {
      return fail(job, `Could not start the voice tool: ${String(error?.message ?? error).slice(0, 200)}`);
    }
    const slot = { job, child, timer: setT(() => { slot.timedOut = true; killTreeFn(child); }, revoiceMaxMs) };
    current = slot;
    const end = (code, spawnError) => {
      if (slot.done) return;
      slot.done = true; clearT(slot.timer);
      const lines = logTail(job);
      job.elapsedMs = (job.elapsedMs ?? 0) + (job.runStartedAt ? now() - job.runStartedAt : 0);
      job.runStartedAt = undefined; job.pid = undefined; job.endedAt = now(); job.state = 'failed';
      const result = [...lines].reverse().map(parsed).find((e) => e && e.ok === true) ?? null;
      if (job.cancelRequested) { job.state = 'cancelled'; job.error = undefined; }
      else if (slot.timedOut) job.error = `Stopped after ${Math.round(revoiceMaxMs / 60000)} minutes: the voice took too long.`;
      else if (spawnError) job.error = `Could not start the voice tool: ${String(spawnError.message).slice(0, 200)}`;
      else if (code === 0 && result && revoiceBlock(job.draftId)) job.error = `The new sound is in the job folder, but the draft was not changed: ${revoiceBlock(job.draftId).message}`;
      else if (code === 0 && result) {
        // The draft's video may still be open in the page's player; the update waits for it without holding the server. This job keeps the
        // running slot until the draft has its three files (or the wait gave up), so no other job and no Resume can start beside it, and
        // Cancel and the kill switch still find it. The record on disk says so (applying), so a restart during the wait fails it cleanly.
        job.state = 'running'; job.endedAt = undefined; job.applying = true;
        save(job);
        Promise.resolve().then(() => applyRevoice?.({ draftsDir, draftId: job.draftId, source: job.source, voice: job.options.voice, result, stopped: () => Boolean(job.cancelRequested) })).then(() => {
          if (job.cancelRequested) { job.state = 'cancelled'; job.warnings = [...(job.warnings ?? []), 'Cancel came after the draft already had the new voice.']; return; }
          job.state = 'done';
          job.warnings = [...(job.warnings ?? []), ...(Array.isArray(result.warnings) ? result.warnings.map((w) => `${String(w).slice(0, 160)}.`) : [])];
          job.lastMessage = result.restored ? 'The first voice is back.' : `New voice: ${job.options.voice}. The picture was not changed.`;
        }, (error) => {
          if (job.cancelRequested) { job.state = 'cancelled'; return; }
          job.state = 'failed';
          job.error = `The new sound is in the job folder, but the draft in the library could not be updated: ${String(error?.message || error?.code || error).slice(0, 200)}`;
        }).then(() => { job.endedAt = now(); job.applying = undefined; if (current === slot) current = null; save(job); pump(); });
        return;
      } else job.error = (lines.filter((l) => !l.startsWith('{')).slice(-3).join(' ') || `The voice tool exited with code ${code}`).slice(0, 500);
      if (current === slot) current = null;
      save(job);
      // A tool that was stopped (cancel, the clock, the kill switch) may have left its voice take running inside the container: end it before the next job.
      if (job.cancelRequested || slot.timedOut) return settle(job);
      pump();
    };
    child.on('error', (error) => end(null, error));
    child.on('close', (code) => end(code));
  }

  // ---- running one session ----------------------------------------------------------------------------------------------------------
  const dirOf = (job) => (job.kind === 'revoice' ? job.source : path.join(jobsDir, job.id));
  const nextRound = (job) => (job.reviewRound ?? 0) + 1;
  const hasVideo = (job) => { try { return fs.statSync(path.join(dirOf(job), 'final.mp4')).size > 0; } catch { return false; } };

  function writeFence(job, rootPid, craft = []) {
    const jobDir = dirOf(job);
    const policy = buildPolicy({ jobId: job.id, draftId: job.draftId, jobDir, repoRoot: repo, sessionId: job.sessionId, rootPid, channel: job.options.channel, home: process.env.USERPROFILE || process.env.HOME || '', skillZones: skillZonesOf(craft), reviewRead: job.phase === 'review' ? [...reviewReadable(nextRound(job)).map((f) => path.join(jobDir, f)), path.join(repo, '.claude/skills/forge-short'), path.join(repo, 'data/trends')] : null, reviewWrite: job.phase === 'review' ? path.join(jobDir, reviewFileFor(nextRound(job))) : null });
    fs.writeFileSync(file(job.id, '.policy.json'), JSON.stringify(policy, null, 1));
    const settings = buildSettings({ guardFile, policyFile: file(job.id, '.policy.json') });
    fs.writeFileSync(file(job.id, '.settings.json'), JSON.stringify(settings, null, 1));
  }

  // Work the dashboard does itself before a session (the trending scan, the review gates). It holds the job's slot (the running one, or the
  // plan-ahead one) while it works, so no second job starts there; it has its own clock and can be stopped: `end` runs once, whichever comes
  // first (the answer, the clock, a cancel, the kill switch). Work that fails only leaves a warning, and the session starts anyway.
  function holdFirst(job, next, ahead, { ms, timeout, work, extra = {}, waitWork = false }) {
    const abort = new AbortController();
    const slot = { job, child: null, scanning: true, done: false, ahead, ...extra };
    if (ahead) aheadSlot = slot; else current = slot;
    Object.assign(job, { state: 'running', startedAt: job.startedAt ?? now(), runStartedAt: now(), endedAt: undefined, error: undefined, stopped: undefined });
    save(job);
    const end = (warning) => {
      if (slot.done) return;
      slot.done = true; clearT(slot.timer); abort.abort();
      if (current === slot) current = null;
      if (aheadSlot === slot) aheadSlot = null;
      if (typeof warning === 'string') job.warnings = [...(job.warnings ?? []), warning];
      job.elapsedMs = (job.elapsedMs ?? 0) + (job.runStartedAt ? now() - job.runStartedAt : 0); job.runStartedAt = undefined;
      if (job.cancelRequested) { job.state = 'cancelled'; job.endedAt = now(); save(job); return pump(); }
      if (warning?.fail) { Object.assign(job, { state: 'failed', endedAt: now(), error: warning.fail }); save(job); return pump(); }
      if (slot.ahead && limitStop()) { job.state = 'queued'; save(job); return pump(); } // the line is held: back to its place; what was found stays
      next(slot.ahead); // still ahead, or the current job by now (pump moved it over)
    };
    // waitWork: work that runs a process (the gates) is stopped and waited for before the slot is free, so the card and the folder are never
    // shared with what comes next; `end` then runs when the work has settled.
    slot.end = waitWork ? () => abort.abort(new Error('stopped')) : end;
    slot.timer = setT(() => (waitWork ? abort.abort(new Error(timeout)) : end(timeout)), ms);
    Promise.resolve().then(() => (slot.done ? undefined : work(abort.signal, () => slot.done))).then((warning) => end(warning)).catch((error) => end(String(error?.message ?? error)));
    return slot;
  }

  // Before the planner: what is being watched right now, read from YouTube by the dashboard (the planner itself has no way to see view counts).
  function scanFirst(job, next, ahead) {
    job.trendingTried = true;
    holdFirst(job, next, ahead, {
      ms: scanMs, timeout: 'Trending scan took too long and was stopped; the planner searches the web instead.',
      work: (signal, over) => trendingFn(job.options.channel, { signal }).then((found) => {
        if (over() || !found?.videos?.length) return undefined;
        fs.mkdirSync(path.join(dirOf(job), 'plan'), { recursive: true });
        fs.writeFileSync(path.join(dirOf(job), TRENDING_FILE), JSON.stringify(found, null, 1));
        job.trendingReady = true;
        return found.errors?.length ? `Trending scan: part of it failed (${found.errors.join('; ').slice(0, 200)}).` : undefined;
      }, (error) => `Trending scan failed (${String(error?.message ?? error).slice(0, 200)}); the planner searches the web instead.`),
    });
  }

  // Before each review round (Phase 1 gates, owner 2026-12-12): the pipeline measures the scene and cuts the strips the reviewer reads
  // (gateFn, normally runGates below), into gates/r<round>/. From round 2 on it also gets the seconds the last round asked to fix. The round
  // counts as gated only when gates.py says it is complete and every image is there; the worker's process id is kept on the job (a restart
  // then waits for it, as for a session). A gate that fails (its setup, its run, or an incomplete input) is tried once more; after that the
  // round is not reviewed at all, the builder goes on and the job carries a loud warning. A gate that cannot be stopped fails the job and
  // holds the card while its process lives.
  function gateFirst(job, next, ahead) {
    const round = nextRound(job);
    let stuck = null;
    const hold = `gate-hold-${job.id}`;
    const onStop = () => { try { joinCard(queueDir, hold, { pid: process.pid, front: true }); } catch { /* the queue still holds */ } };
    holdFirst(job, next, ahead, {
      ms: gateMs, waitWork: true, timeout: `took longer than ${Math.round(gateMs / 60000)} minutes`, extra: { gating: true },
      // Setting up the round's folder is part of the attempt: an error there is counted like any other, never retried at once.
      work: (signal) => Promise.resolve()
        .then(() => {
          const dir = path.join(dirOf(job), gatesDirFor(round));
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(path.join(dir, 'recheck.json'), JSON.stringify(round > 1 ? (job.review?.fixes ?? []) : []));
          // Stopped (a timeout or Cancel): the dashboard takes the front of the card line for this gate at once, synchronously, before the
          // gate's own stop handler (registered later, inside gateFn) kills anything. Killing the wrapper drops the wrapper's place in the line;
          // this one stays until every process of the gate is gone (below), or becomes the stuck gate's hold (held()). Codex review 4.
          // holdFirst also aborts the signal when the work has ENDED: the listener is removed before that (below), so only a real stop holds.
          signal.addEventListener('abort', onStop, { once: true });
          return gateFn(job, { jobDir: dirOf(job), round, signal, onPid: (pid) => { job.pid = pid; save(job); } });
        })
        .then(() => (gatesReady(job, round) ? null : 'it left no complete review input for this round'),
          (e) => { stuck = Array.isArray(e?.stuckPids) && e.stuckPids.length ? e.stuckPids : null; return String(stuck || !signal.aborted ? e?.message ?? e : signal.reason?.message ?? 'stopped').slice(0, 300); })
        .then((why) => {
          job.pid = undefined;
          signal.removeEventListener('abort', onStop);
          if (!stuck) leaveCard(queueDir, hold); // nothing of the gate survived: the card is free again
          if (stuck) { // stopped, but a process of it lives on: the card stays held by it (as for a stray session), and the owner is told
            job.stray = { pids: stuck, from: now(), job: job.id, hold: `gate-hold-${job.id}` }; strays.push(job.stray); held();
            return { fail: `The review gate could not be stopped: ${why}. No video starts until that process has ended (end it in Task Manager, or wait); then press Retry.` };
          }
          if (!why) { job.gatedRound = round; return undefined; }
          if (job.cancelRequested) return undefined;
          const tries = (job.gateTries?.[round] ?? 0) + 1;
          job.gateTries = { ...job.gateTries, [round]: tries };
          if (tries < 2) return `Review gates, round ${round}: attempt ${tries} failed (${why}); trying once more.`;
          job.gatedRound = round; job.gatesFailed = { ...job.gatesFailed, [round]: true };
          return `REVIEW ROUND ${round} WAS NOT REVIEWED: the review gates failed twice (${why}). Look at this round of the video yourself.`;
        }),
    });
  }
  // A round is ready only when gates.py says it is complete (every strip it planned: the opening, one per spoken action word, the re-checks,
  // the measured faults, the loop) and every image it lists is there, inside the reviewer's folder.
  const gatesReady = (job, round) => {
    const rv = path.join(dirOf(job), reviewInputDir(round));
    const g = readJson(path.join(dirOf(job), gatesDirFor(round), 'gates.json'));
    const within = (f) => typeof f === 'string' && path.resolve(f).toLowerCase().startsWith(`${path.resolve(rv).toLowerCase()}${path.sep}`) && fs.existsSync(f);
    return Boolean(g && g.round === round && g.complete === true && Array.isArray(g.strips) && g.strips.length && Array.isArray(g.expected)
      && g.expected.every((n) => g.strips.some((x) => x.name === n)) && g.strips.every((x) => within(x.file) && (x.faces ?? []).every(within))
      && fs.existsSync(path.join(rv, 'REVIEW-INPUT.md')));
  };
  // A video that was not reviewed (a round, or all of it) carries that onto its draft, where the Library and the Publish box show it. Only a
  // note: nothing is blocked (owner rule 7). A draft already on YouTube is never touched.
  function markDraft(job) {
    const notes = (job.warnings ?? []).filter((w) => /not reviewed/i.test(w));
    const f = path.join(draftsDir, `cb-${job.draftId}`, 'metadata.json');
    const meta = notes.length ? readJson(f) : null;
    if (!meta || meta.youtube || meta.upload_attempt) return;
    const tmp = `${f}.${process.pid}.review.tmp`;
    try { fs.writeFileSync(tmp, `${JSON.stringify({ ...meta, review_warning: notes.join(' ') }, null, 2)}\n`); fs.renameSync(tmp, f); } catch { try { fs.unlinkSync(tmp); } catch { /* not made */ } }
  }
  // From a review round to the builder's finish: after the reviewer's verdict, or straight away when the round could not be reviewed.
  function toFinish(job, round, review, ahead) {
    const mode = hasVideo(job) ? 'final' : 'preview';
    job.review = { by: job.options.reviewer, round, mode, ...review };
    job.reviews = [...(job.reviews ?? []), job.review];
    // The preview round is always followed by a look at the finished video; from then on a pass ends the reviews, and so does the last round.
    job.reviewRound = round; job.reviewDone = mode === 'final' && (!review.fixes.length || round >= REVIEW_ROUNDS);
    job.phase = 'finish'; job.sessionId = job.buildSessionId; job.freshTried = undefined; job.endedAt = undefined;
    save(job);
    return start(job, { resume: Boolean(job.sessionId), continued: false, ahead });
  }

  function start(job, { resume, continued, ahead = false }) {
    // A builder that cannot tell its fact truthfully leaves NO-DRAFT.md in its job folder (route strange, strange.md sections 1 and 5). Nothing
    // of that job starts again, in any phase or session: no review, no finish, no draft. The owner removes the file to try it again.
    const refused = job.kind === 'revoice' ? null : (() => { try { return fs.readFileSync(path.join(dirOf(job), 'NO-DRAFT.md'), 'utf8'); } catch { return null; } })();
    if (refused !== null) { leaveCard(queueDir, job.id); return fail(job, `The builder made no draft: ${refused.trim().split(/\r?\n/)[0].slice(0, 300) || 'it gave no reason'}`); }
    if (job.kind === 'revoice') return startRevoice(job);
    if (job.phase === 'plan' && trendingFn && !job.trendingTried) return scanFirst(job, (a) => start(job, { resume, continued, ahead: a }), ahead);
    if (job.phase === 'review' && gateFn && job.gatedRound !== nextRound(job)) return gateFirst(job, (a) => start(job, { resume, continued, ahead: a }), ahead);
    if (job.phase === 'review' && job.gatesFailed?.[nextRound(job)]) return toFinish(job, nextRound(job), { verdict: 'unreviewed', fixes: [] }, ahead);
    const jobDir = dirOf(job);
    let child;
    try {
      fs.mkdirSync(path.join(jobDir, 'tmp'), { recursive: true });
      if (!job.sessionId || continued) job.sessionId = crypto.randomUUID();
      const craft = craftSkillsFn();
      writeFence(job, null, craft);
      const planning = job.phase === 'plan'; const reviewing = job.phase === 'review';
      // Every reviewer attempt (a first start, a resume after the usage limit, the ask-again) starts with no verdict for its round: only
      // what this attempt writes is read when it ends.
      if (reviewing) fs.rmSync(path.join(jobDir, reviewFileFor(nextRound(job))), { force: true });
      const argv = forgeShortArgv({ model: planning ? job.options.thinker : reviewing ? job.options.reviewer : job.options.model, sessionId: job.sessionId, resume, settingsFile: file(job.id, '.settings.json'), ...(planning ? { tools: PLAN_TOOLS } : reviewing ? { tools: REVIEW_TOOLS } : {}) });
      const cmd = commandFor(argv);
      try { job.logFrom = fs.statSync(file(job.id, '.log')).size; } catch { job.logFrom = 0; }
      const out = fs.openSync(file(job.id, '.log'), 'a');
      const prompt = planning ? buildPlanPrompt({ job, root: repo, resume, continued, channel: briefOf(job.options.channel) }) : reviewing ? buildReviewPrompt({ job, root: repo, round: nextRound(job), preview: !hasVideo(job) }) : buildPrompt({ job, root: repo, resume, continued, craftSkills: craft, channel: briefOf(job.options.channel) });
      try {
        child = spawnImpl(cmd.bin, cmd.args, { cwd: jobDir, env: envFor({ jobDir, jobId: job.id, root: repo, sessionId: job.sessionId }), shell: cmd.shell, windowsHide: true, stdio: ['pipe', out, out] });
      } finally { fs.closeSync(out); }
      Object.assign(job, { state: 'running', startedAt: job.startedAt ?? now(), runStartedAt: now(), endedAt: undefined, error: undefined, stopped: undefined, pid: child.pid, attempts: (job.attempts ?? 0) + 1, lastRun: { resume, continued } });
      if (Number.isInteger(child.pid)) writeFence(job, child.pid, craft);
      save(job);
      child.stdin?.on('error', () => {});
      child.stdin?.end(prompt);
    } catch (error) {
      return fail(job, `Could not start the Claude CLI: ${String(error?.message ?? error).slice(0, 200)}`);
    }
    const slot = { job, child, ahead, timer: setT(() => { slot.timedOut = true; holdCard(job); killTreeFn(child); }, maxRunMs) };
    if (ahead) aheadSlot = slot; else current = slot;
    child.on('error', (error) => { if (!slot.done) { slot.spawnError = error; finish(slot, null); } });
    child.on('close', (code) => finish(slot, code));
    if (!ahead) planNext();
  }

  // The last `bytes` of the job's log, and nothing from before `since` (where this attempt's output starts): the result of an earlier attempt
  // (a usage limit, say) must not be read as the result of this one.
  function logTail(job, bytes = TAIL_BYTES, since = 0) {
    try {
      const fd = fs.openSync(file(job.id, '.log'), 'r');
      try {
        const size = fs.fstatSync(fd).size; const start = Math.min(since, size); const from = Math.max(start, size - bytes); const buf = Buffer.alloc(size - from);
        fs.readSync(fd, buf, 0, buf.length, from);
        return buf.toString('utf8').split(/\r?\n/).slice(from > start ? 1 : 0).filter(Boolean); // cut inside a line only when the tail was cut
      } finally { fs.closeSync(fd); }
    } catch { return []; }
  }
  const parsed = (line) => { if (!line.startsWith('{')) return null; try { return JSON.parse(line); } catch { return null; } };

  function finish(slot, code) {
    if (slot.done) return;
    slot.done = true;
    clearT(slot.timer);
    const { job } = slot;
    if (current === slot) current = null;
    if (aheadSlot === slot) aheadSlot = null;
    const lines = logTail(job, 1024 * 1024, job.logFrom ?? 0);
    const events = lines.map(parsed);
    const result = [...events].reverse().find((e) => e?.type === 'result') ?? null;
    const raw = lines.filter((l, i) => !events[i]).slice(-6).join(' ');
    const resultText = String(result?.result ?? '').trim();
    job.elapsedMs = (job.elapsedMs ?? 0) + (job.runStartedAt ? now() - job.runStartedAt : 0);
    job.runStartedAt = undefined; job.pid = undefined; job.endedAt = now();
    job.lastMessage = resultText ? resultText.slice(0, 6000) : job.lastMessage;
    job.state = 'failed';
    if (job.cancelRequested) { job.state = 'cancelled'; job.error = undefined; }
    else if (slot.timedOut) job.error = `Stopped after ${Math.round(maxRunMs / 3600000)} hours: the session took too long.`;
    else if (slot.spawnError) job.error = `Could not start the Claude CLI: ${String(slot.spawnError.message).slice(0, 200)}`;
    else if (result && !result.is_error && code === 0 && job.phase === 'plan') {
      // The planner is done: take its route and length when they are valid, then start the builder in a session of its own.
      const plan = readJson(path.join(dirOf(job), PLAN_FILE));
      const named = job.options.route === 'auto' && NAMED_ROUTES.includes(plan?.route); // an Auto planner may not hand over a named-only route: its plan (and its length) is not used
      if (plan && typeof plan === 'object' && !named) {
        if (job.options.lengthAuto && LENGTHS.includes(plan.length)) job.options.length = TEST_ROUTES.includes(job.options.route) ? 30 : plan.length;
        if (job.options.route === 'auto' && typeof plan.route === 'string' && ROUTES.includes(plan.route) && plan.route !== 'auto' && !NAMED_ROUTES.includes(plan.route)) job.options.route = plan.route; // chain, kids and math are named-only routes: only a job that names one uses it
        job.planDone = true; job.planSummary = resultText.slice(0, 1500);
      } else job.warnings = [...(job.warnings ?? []), named ? `The planner chose the route "${plan.route}", which only a job that names it may use; its plan is not used and the builder chooses the topic itself.` : 'The planner ended without a readable plan; the builder chooses the topic itself.'];
      job.phase = 'build'; job.sessionId = undefined; job.freshTried = undefined; job.endedAt = undefined;
      // Planned ahead, with plan-ahead alone: back to the queue in its old place; when its turn comes pump starts its builder exactly as below.
      if (slot.ahead && !twoAtOnce) { job.state = 'queued'; save(job); return pump(); }
      save(job);
      return start(job, { resume: false, continued: false, ahead: slot.ahead });
    }
    else if (result && !result.is_error && code === 0 && job.phase === 'review') {
      // The reviewer is done: read its verdict and reopen the builder's own session.
      const round = nextRound(job);
      const raw = readJson(path.join(dirOf(job), reviewFileFor(round))); // this round's own file: an earlier verdict is never read again
      const text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);
      const fixes = raw && raw.verdict === 'fix' && Array.isArray(raw.fixes)
        ? raw.fixes.filter((f) => f && typeof f === 'object' && text(f.change, 400)).slice(0, MAX_FIXES).map((f) => ({ second: text(f.second, 40), problem: text(f.problem, 300), change: text(f.change, 400) }))
        : [];
      // A verdict counts only when it is readable and, for a pass, describes every strip the pipeline gave it (a description, not just the
      // strip's name). Otherwise the reviewer is asked once more in a new session; a second miss leaves the round NOT reviewed, never passed.
      // A fix is taken as it is: its fixes are real work for the builder, even when some strips went undescribed.
      const given = (readJson(path.join(dirOf(job), gatesDirFor(round), 'gates.json'))?.strips ?? []).map((x) => x.name);
      // A description is what the picture shows: the hands, body or face field with 3 words or more (matches_words is a judgement, not a
      // description; Codex review 4).
      const described = (x) => x && typeof x === 'object' && ['hands', 'body', 'face'].some((k) => typeof x[k] === 'string' && x[k].trim().split(/\s+/).length >= 3);
      const seen = new Set((Array.isArray(raw?.strips) ? raw.strips : []).filter(described).map((x) => String(x.strip ?? '').trim()));
      const undescribed = given.filter((n) => !seen.has(n));
      // The opening check (owner, 2026-12-12): a pass must name what is strange in S00; naming nothing makes the opening itself a fix.
      const opening = text(raw?.opening_strange, 300);
      if (raw?.verdict === 'pass' && /^(nothing|none|no)/i.test(opening)) {
        raw.verdict = 'fix';
        fixes.push({ second: '0 to 1', problem: 'The reviewer could name nothing strange in the opening frames.', change: 'Make the strange thing big, clear and in view from the first frame.' });
      }
      const readable = raw && (raw.verdict === 'pass' || (raw.verdict === 'fix' && fixes.length > 0)); // a "fix" with no usable fix is not a verdict
      const missing = !readable ? 'without a readable verdict' : !fixes.length && !opening ? 'without naming what is strange in the opening' : !fixes.length && undescribed.length ? `without describing strip${undescribed.length === 1 ? '' : 's'} ${undescribed.slice(0, 12).join(', ')}` : null;
      if (missing && !job.reviewAsked?.[round]) {
        job.reviewAsked = { ...job.reviewAsked, [round]: true };
        job.warnings = [...(job.warnings ?? []), `Review round ${round} ended ${missing}; the reviewer was asked again.`];
        job.sessionId = undefined; job.freshTried = undefined; job.endedAt = undefined; save(job);
        return start(job, { resume: false, continued: false, ahead: slot.ahead });
      }
      if (missing) {
        job.warnings = [...(job.warnings ?? []), `REVIEW ROUND ${round} WAS NOT REVIEWED: the reviewer ended ${missing} twice. Look at this round of the video yourself.`];
        return toFinish(job, round, { verdict: 'unreviewed', fixes: [], described: seen.size }, slot.ahead);
      }
      if (fixes.length && undescribed.length) job.warnings = [...(job.warnings ?? []), `Review round ${round} asked for fixes without describing strips ${undescribed.slice(0, 12).join(', ')}.`];
      if (fixes.some((f) => !/\d/.test(f.second))) job.warnings = [...(job.warnings ?? []), `Review round ${round}: a fix names no second, so the next round cannot show it again.`];
      return toFinish(job, round, { verdict: fixes.length ? 'fix' : 'pass', fixes, firstSecond: text(raw?.first_second, 300), weakestSecond: text(raw?.weakest_second, 300), described: seen.size }, slot.ahead);
    }
    else if (result && !result.is_error && code === 0) {
      const stage = deriveStage({ jobDir: dirOf(job), draftsDir, draftId: job.draftId, length: job.options.length });
      // With a reviewer the builder stops before the final render (the preview round) and again after each fix round that is not the last; the
      // reviewer looks in a session of its own, then the builder goes on in its own session.
      const reviewNow = job.phase === 'finish' ? ['encoded', 'title'].includes(stage.key) : ['test_sheets', 'rendering', 'encoded', 'title'].includes(stage.key);
      if (job.options.reviewer && !job.reviewDone && reviewNow) {
        job.phase = 'review'; job.buildSessionId = job.sessionId; job.sessionId = undefined; job.freshTried = undefined; job.endedAt = undefined;
        job.lastMessageBuild = job.lastMessage;
        save(job);
        return start(job, { resume: false, continued: false, ahead: slot.ahead });
      }
      if (stage.key === 'draft' && job.options.reviewer && !job.reviewDone) job.warnings = [...(job.warnings ?? []), 'The builder made the draft before the review; it was not reviewed.'];
      if (stage.key === 'draft') { job.state = 'done'; markDraft(job); }
      else job.error = `The session ended without a finished draft (it got as far as: ${stage.label}). Read its last message below.`;
    } else {
      const failure = result?.is_error ? resultText : raw;
      const limit = limitFrom(failure);
      // The first job to meet the limit is the stopped card and holds the line. One that meets it while another is already stopped goes back
      // to its place with its phase and session kept, and goes on in its turn: one stopped card, one Resume, whichever slot met it first.
      if (limit.reached && twoAtOnce && limitStop()) Object.assign(job, { state: 'queued', error: undefined, endedAt: undefined, resumeNext: true });
      else if (limit.reached) { job.state = 'stopped'; job.stopped = { reason: 'limit', resetText: limit.resetText }; job.error = undefined; }
      else if (job.lastRun?.resume && /no conversation found|session.*not found|could not find.*session/i.test(failure) && !job.freshTried && !(slot.ahead && !twoAtOnce && limitStop())) {
        job.freshTried = true; save(job); return start(job, { resume: false, continued: true, ahead: slot.ahead });
      } else job.error = (failure || `The Claude CLI exited with code ${code}`).slice(0, 500);
    }
    // Plan-ahead alone: the second slot never decides what becomes of a job. A planner that ran ahead and did not end well goes back to its place
    // in the line and is planned again when its turn comes; no other planner is started ahead meanwhile. (With two at once the job is its own.)
    if (slot.ahead && !twoAtOnce && job.state !== 'cancelled') {
      const why = job.stopped ? `the usage limit${job.stopped.resetText ? `, ${job.stopped.resetText}` : ''}` : String(job.error ?? 'it failed').slice(0, 160);
      Object.assign(job, { state: 'queued', error: undefined, stopped: undefined, endedAt: undefined, resumeNext: true, warnings: [...(job.warnings ?? []), `Planning ahead did not finish (${why}); this job is planned again when its turn comes.`] });
      aheadHold = true;
    }
    save(job);
    if (job.cancelRequested || slot.timedOut) return settle(job); // stopped from outside: a voice take it started may go on in the container
    leaveCard(queueDir, job.id);
    pump();
  }

  function fail(job, error) {
    job.state = 'failed'; job.error = error; job.endedAt = now(); job.pid = undefined; job.runStartedAt = undefined;
    save(job);
    pump();
    return view(job);
  }

  function cancel(id) {
    load();
    const job = jobs.get(id);
    if (!job) throw new ForgeShortError(404, 'No such job');
    if (job.state === 'queued') { job.state = 'cancelled'; job.endedAt = now(); save(job); pump(); return view(job); } // the job behind it may now be the one to plan ahead
    if (job.state === 'stopped') { job.state = 'cancelled'; job.endedAt = now(); job.stopped = undefined; save(job); pump(); return view(job); } // the line it held goes on
    if (job.state !== 'running') throw new ForgeShortError(409, `The job is ${job.state}; nothing to cancel`);
    job.cancelRequested = true; save(job);
    const slot = slotOf(job);
    if (slot?.scanning) slot.end(); // the trending scan: stop waiting for it and free the slot now
    else if (slot?.child) { holdCard(job); killTreeFn(slot.child); } // this job's own process id, nothing else
    return view(job);
  }

  function resume(id) {
    load();
    const job = jobs.get(id);
    if (!job) throw new ForgeShortError(404, 'No such job');
    if (!['stopped', 'failed'].includes(job.state)) throw new ForgeShortError(409, 'Only a stopped or failed job can be resumed');
    // Resumed while something else runs: a failed job goes to the back of the line; a job stopped on the limit keeps its place at the head, so
    // it is the one that tries the account again, before any video that was waiting behind it.
    if (current || aheadSlot || settling || held()) { if (job.state !== 'stopped') job.createdAt = now(); job.state = 'queued'; job.error = undefined; job.resumeNext = true; save(job); pump(); return view(job); }
    start(job, { resume: Boolean(job.sessionId && job.attempts > 0), continued: false });
    return view(job);
  }
  // The one door every queued job (new, or resumed while another ran) goes through.
  const firstQueued = () => [...jobs.values()].filter((j) => j.state === 'queued').sort((a, b) => a.createdAt - b.createdAt)[0];
  function pump() {
    load();
    if (held()) { strayTimer ??= setT(() => { strayTimer = null; pump(); }, pollMs); return; } // look again in a moment
    if (current || settling) return planNext();
    // The current job ended while the next one was running in the second slot: that job simply becomes the current job and keeps running,
    // and the job behind it may take the second slot. Not while a usage limit holds the line. With plan-ahead alone also not while an older job
    // waits (a job stopped on the limit that was resumed): then it stays the planner ahead, its job goes back into the line when it ends, and
    // the line goes on in its order. With two at once the older job takes the second slot instead (planNext), at once or after the plan.
    if (aheadSlot) {
      if (limitStop()) return;
      const first = firstQueued(); const older = Boolean(first && (first.createdAt < aheadSlot.job.createdAt || (first.createdAt === aheadSlot.job.createdAt && first.resumeNext))); // a tie (made in one request): the resumed one
      // Two at once: an older job waiting (one stopped on the limit and resumed) takes the free slot itself and is the first to try the account
      // again; the job in the second slot goes on where it is. A voice job never runs beside a video, so it waits for both.
      if (twoAtOnce && older && first.kind !== 'revoice') {
        const again = first.resumeNext; first.resumeNext = undefined;
        start(first, { resume: Boolean(again && first.sessionId && first.attempts > 0), continued: false });
      } else if (twoAtOnce || !older) { current = aheadSlot; current.ahead = false; aheadSlot = null; planNext(); }
      return;
    }
    const next = firstQueued();
    if (!next || (next.kind !== 'revoice' && limitStop())) return;
    const again = next.resumeNext; next.resumeNext = undefined;
    aheadHold = false;
    start(next, { resume: Boolean(again && next.sessionId && next.attempts > 0), continued: false });
  }
  // The second slot: only while the current job is a video job past its plan phase (so the next planner can read its plan and take another
  // subject), only the first queued job, never a voice job, never during a hold, one at a time. With plan-ahead alone, only a planner.
  function planNext() {
    if (!planAhead || aheadHold || aheadSlot || settling || !current || current.job.kind === 'revoice' || current.job.phase === 'plan' || limitStop()) return;
    const next = firstQueued();
    if (!next || next.kind === 'revoice') return;
    if (!twoAtOnce && (next.phase !== 'plan' || !next.options?.thinker)) return;
    const again = next.resumeNext; next.resumeNext = undefined;
    start(next, { resume: Boolean(again && next.sessionId && next.attempts > 0), continued: false, ahead: true });
  }

  function stopAll(reason = 'stopped') {
    for (const job of jobs.values()) if (job.state === 'queued') { job.state = 'cancelled'; job.endedAt = now(); job.error = reason; save(job); }
    for (const slot of [current, aheadSlot]) if (slot) { slot.job.cancelRequested = true; save(slot.job); if (slot.scanning) slot.end(); else if (slot.child) { if (slot.job.kind !== 'revoice') holdCard(slot.job); killTreeFn(slot.child); } }
  }

  // ---- what the page sees ------------------------------------------------------------------------------------------------------------
  function view(job, { detail = false } = {}) {
    const running = job.state === 'running';
    const v = {
      id: job.id, ...(job.kind ? { kind: job.kind } : {}), draftId: job.draftId, libraryDraftId: `cb-${job.draftId}`, sentence: job.sentence, options: job.options, state: job.state,
      createdAt: job.createdAt, startedAt: job.startedAt ?? null, endedAt: job.endedAt ?? null,
      elapsedMs: (job.elapsedMs ?? 0) + (running && job.runStartedAt ? now() - job.runStartedAt : 0),
      attempts: job.attempts ?? 0, error: job.error ?? null, stopped: job.stopped ?? null,
      warnings: [...(job.warnings ?? []), ...(job.state === 'queued' && limitStop() ? ['The line waits for the Claude usage limit. Press Resume on the stopped video (or Cancel it) and the line goes on.'] : [])],
      queuePosition: job.state === 'queued' ? [...jobs.values()].filter((j) => j.state === 'queued').sort((a, b) => a.createdAt - b.createdAt).findIndex((j) => j.id === job.id) + 1 : null,
    };
    const jobDir = dirOf(job);
    if (job.kind === 'revoice') {
      // A voice job has no stages of its own to read from disk: it names the video and what it is doing.
      v.title = readPublish(jobDir)?.title ?? null;
      if (running) v.stage = { key: 'revoice', label: `recording and fitting the voice ${job.options.voice}` };
      else if (job.state === 'done') v.stage = { key: 'draft', label: 'the draft has the new voice' };
      if (detail) {
        v.tail = logTail(job).filter((l) => !l.startsWith('{')).map((l) => l.slice(0, 300)).slice(-TAIL_LINES);
        v.lastMessage = job.lastMessage ?? null; v.publish = readPublish(jobDir);
        v.hasVideo = Boolean(servedFile(jobDir, 'video')); v.hasSheet = Boolean(servedFile(jobDir, 'sheet'));
        v.draftExists = isDir(path.join(draftsDir, `cb-${job.draftId}`)); v.canResume = job.state === 'failed';
      }
      return v;
    }
    if (running || job.state === 'stopped' || job.state === 'failed' || job.state === 'done') {
      const stage = deriveStage({ jobDir, draftsDir, draftId: job.draftId, length: job.options.length });
      const ahead = running && !twoAtOnce && aheadSlot?.job === job ? 'planning ahead: ' : ''; // with two at once the second job is a whole video, not a plan ahead
      v.stage = job.phase === 'plan' ? { key: 'plan', label: slotOf(job)?.scanning ? `${ahead}reading what is trending on YouTube` : `${ahead || 'planning: '}topic, length and script (${job.options.thinker})` }
        : job.phase === 'review' ? { key: 'review', label: slotOf(job)?.gating ? `review round ${nextRound(job)}: measuring the scene and cutting strips` : `review round ${nextRound(job)} by ${job.options.reviewer}: ${hasVideo(job) ? 'the finished video' : 'the preview'}` }
        : job.phase === 'finish' && stage.key !== 'draft' ? { key: 'finish', label: `${job.review?.fixes?.length ? `fixing ${job.review.fixes.length} thing${job.review.fixes.length === 1 ? '' : 's'} the reviewer named` : job.review?.verdict === 'unreviewed' ? 'NOT reviewed' : 'review passed'}, then ${job.reviewDone ? 'drafting' : job.review?.mode === 'preview' ? 'the final render' : 'another look'}` } : stage;
    }
    if (job.state === 'done') v.title = readPublish(jobDir)?.title ?? null; // the list names a finished video by its title
    if (detail) {
      v.tail = logTail(job).map((l) => { const e = parsed(l); return e ? lineOf(e) : l.slice(0, 300); }).filter(Boolean).slice(-TAIL_LINES);
      v.lastMessage = job.lastMessage ?? null;
      v.planSummary = job.planSummary ?? null;
      v.review = job.review ?? null;
      v.publish = readPublish(jobDir);
      v.hasVideo = Boolean(servedFile(jobDir, 'video')); v.hasSheet = Boolean(servedFile(jobDir, 'sheet'));
      v.draftExists = isDir(path.join(draftsDir, `cb-${job.draftId}`));
      v.canResume = ['stopped', 'failed'].includes(job.state);
    }
    return v;
  }

  function list() {
    load();
    const order = { running: 0, stopped: 1, queued: 2 };
    return [...jobs.values()].sort((a, b) => (order[a.state] ?? 3) - (order[b.state] ?? 3) || (a.state === 'running' ? Number(aheadSlot?.job === a) - Number(aheadSlot?.job === b) : a.state === 'queued' ? a.createdAt - b.createdAt : b.createdAt - a.createdAt)).map((j) => view(j, { detail: j.state === 'running' }));
  }
  function get(id) { load(); const job = jobs.get(id); if (!job) throw new ForgeShortError(404, 'No such job'); return view(job, { detail: true }); }
  function fileOf(id, kind) {
    load();
    if (!ID_RE.test(id) || !jobs.has(id)) return null;
    return servedFile(dirOf(jobs.get(id)), kind);
  }

  return { options, create, createMany, revoice, list, get, cancel, resume, stopAll, fileOf, recover: load, pump, isBusy: () => Boolean(current || aheadSlot) || settling > 0, queueDir, _jobs: jobs };
}

// ---- the review gates (Phase 1, owner 2026-12-12) ----------------------------------------------------------------------------------------
/** The real gateFn: blender_worker/codebuilt/gates.py on the job folder, inside the graphics card's line (card.js), because it loads the whole
 *  scene in Blender and, on the preview round, renders frames. A busy card (exit 75) is asked again every minute until the job's gate clock ends. */
// The process and everything below it, each with its start time (so a number Windows gives again later is not taken for it).
// ponytail: two known gaps, both needing Blender to survive taskkill /T /F first (not seen so far): (1) a card.js waiter in another process
// that lists _card in the split second between the gate-hold write and the wrapper's death; (2) a dashboard restart inside the 30 s stop
// wait, before the survivor's PID is saved in job.stray. Either lets one other video's GPU work overlap a stray Blender (slow or out of
// memory, no data loss). Upgrade path if it is ever seen: write the gate-hold entry from card.js itself before it runs the command, and
// save the whole process tree in job.stray as soon as the stop begins (Codex review 5, 2026-12-12).
const processTree = (pid) => {
  try { const rows = listProcesses(); const kids = descendantsOf(pid, rows); return rows.filter((r) => r[0] === pid || kids.has(r[0])).map((r) => ({ pid: r[0], started: r[3] ?? null })); } catch { return [{ pid, started: null }]; }
};
export function runGates({ root, queueDir, python = 'python', node = process.execPath, cardFile = path.join(HERE, 'card.js'), retryMs = 60_000, stopWaitMs = 30_000, treeOf = processTree, kill = killTree, alive = pidAlive }) {
  const script = `${path.resolve(root).split(path.sep).join('/')}/blender_worker/codebuilt/gates.py`;
  return (job, { jobDir, round, signal, onPid = () => {} }) => new Promise((resolve, reject) => {
    const command = `${python} ${script} ${String(jobDir).split(path.sep).join('/')} --round ${Number(round)}`;
    let wait = null;
    const once = () => {
      if (signal?.aborted) return reject(new Error('stopped'));
      let out = '';
      const child = spawn(node, [cardFile, queueDir, job.id, encodeCommand(command)], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      if (Number.isInteger(child.pid)) onPid(child.pid);
      const keep = (d) => { out = (out + d).slice(-4000); };
      child.stdout.on('data', keep); child.stderr.on('data', keep);
      // Stopped: every process of the gate (card.js, python, Blender) is listed first, then killed, then waited for, at most stopWaitMs. The
      // answer comes only when all are gone; those still alive after that are named (stuckPids) and the card stays held while any of them lives.
      // The card itself is held by gateFirst from the moment of the stop (its abort listener runs before this one), so killing the wrapper and
      // with it its place in the card line leaves no gap for another video's GPU work.
      const stop = () => {
        const tree = treeOf(child.pid);
        kill(child);
        const until = Date.now() + stopWaitMs;
        const look = () => {
          const left = tree.filter((p) => alive(p.pid));
          if (!left.length) return reject(new Error('stopped'));
          if (Date.now() >= until) return reject(Object.assign(new Error(`process${left.length === 1 ? '' : 'es'} ${left.map((p) => p.pid).join(', ')} of the review gate ${left.length === 1 ? 'was' : 'were'} still running ${Math.round(stopWaitMs / 1000)} s after it was stopped`), { stuckPids: left }));
          return setTimeout(look, 250);
        };
        look();
      };
      signal?.addEventListener('abort', stop, { once: true });
      child.on('error', (e) => { signal?.removeEventListener('abort', stop); if (!signal?.aborted) reject(e); });
      child.on('close', (code) => {
        signal?.removeEventListener('abort', stop);
        if (signal?.aborted) return undefined; // stop() answers
        if (code === 0) return resolve(out);
        if (code === 75) { // the other video has the card: try again later. The waiting listener goes away when the retry starts, so a stop
          // during the retry is answered only by that attempt's own stop() (which reports survivors), never by this stale one (Codex review 5).
          const giveUp = () => { clearTimeout(wait); reject(new Error('stopped')); };
          wait = setTimeout(() => { signal?.removeEventListener('abort', giveUp); once(); }, retryMs);
          signal?.addEventListener('abort', giveUp, { once: true });
          return undefined;
        }
        return reject(new Error(`gates.py exited ${code}: ${out.trim().split(/\r?\n/).slice(-2).join(' | ').slice(0, 300)}`));
      });
    };
    once();
  });
}
