// The Voices page's builder (claude-pro · claude-fable-5-2 · 2026-11-21). The owner describes a voice, hears a sample and a test sentence, keeps it or
// deletes it. A kept voice is a folder in the forge-short skill's voices/ (reference.wav + voice.json), which is where "Make a short" reads its voices.
//
// Folders, all under <agent-jobs>/voice-lab/:
//   cand-<stamp>-<slug>/   one candidate: candidate.json, request.json, reference.wav, test.wav, run.log (and upload.bin for the owner's own recording)
//   test-<voice id>/       the last test sentence spoken by a kept voice: test.json, request.json, reference.wav (a copy), test.wav
//   removed/<id>-<stamp>/  a kept voice the owner deleted. It is moved here, not erased, so it can be put back.
// The sound is made by voiceLab/voice_lab.py inside the voice container (docker exec), one at a time: it needs about 5 GB of card memory.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';

export const VOICE_ID_RE = /^[a-z0-9-]{1,40}$/; // the same rule "Make a short" uses for a voice folder
export const CAND_ID_RE = /^cand-\d{8}-\d{6}-[a-z0-9-]{1,30}$/;
export const REMOVED_RE = /^[a-z0-9-]{1,40}-\d{8}-\d{6}$/;
export const MAX_CANDIDATES = 30;
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const NEED_CARD_MIB = 6000;
const RUN_SECONDS = 900;
const RESERVED = new Set(['auto', 'custom']);
const DEFAULT_REFERENCE = 'Okay, so look at this. It seems simple from the outside, but there is a neat little trick hiding in the middle of it.';
const DEFAULT_TEST = 'What if the Moon were only as far away as the space station? Tides would climb over the tallest buildings, twice a day.';
const DESIGNED_LICENCE = 'invented voice; Qwen3-TTS VoiceDesign + Base, Apache-2.0';
const OWN_LICENCE = "the owner's own voice, recorded and cloned by him; Qwen3-TTS Base, Apache-2.0";

export class VoiceLabError extends Error { constructor(status, message) { super(message); this.status = status; } }

const pad = (n) => String(n).padStart(2, '0');
const stampOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`; };
const dayOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export const slugOf = (s, max = 30) => String(s ?? '').normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '');
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const writeJson = (file, data) => { const tmp = `${file}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(data, null, 1)); fs.renameSync(tmp, file); };

const run = (bin, args) => new Promise((resolve) => {
  execFile(bin, args, { windowsHide: true, timeout: 15000 }, (error, stdout) => resolve(error ? null : String(stdout)));
});

/** True when no voice tool of ours is left inside the container (killing the docker client does not stop the Python it started). */
export async function defaultWorkerGone({ container = 'forgeai-narrative', runFn = run } = {}) {
  await runFn('docker', ['exec', container, 'pkill', '-f', 'voice_lab.py']); // best effort: the image may have no pkill
  const top = await runFn('docker', ['top', container]);
  return top == null || !/voice_lab\.py/.test(top);
}

/** null when a voice can be made now, otherwise the sentence the page shows. Looks only; changes nothing. */
export async function defaultBusyCheck({ container = 'forgeai-narrative', runFn = run } = {}) {
  const top = await runFn('docker', ['top', container]);
  if (top == null) return `The voice service (${container}) is not running. Start it, then try again.`;
  if (/voice(?:_lab)?\.py|ffmpeg/.test(top)) return 'The voice service is busy with a video right now. Try again in a few minutes.';
  const free = await runFn('nvidia-smi', ['--query-gpu=memory.free', '--format=csv,noheader,nounits']);
  const mib = free == null ? NaN : Number(free.trim().split(/\r?\n/)[0]);
  if (Number.isFinite(mib) && mib < NEED_CARD_MIB) return `The graphics card has only ${(mib / 1024).toFixed(1)} GB free (a render is probably running). A voice needs about ${NEED_CARD_MIB / 1000} GB. Try again when it is done.`;
  return null;
}

export function createVoiceLab({
  root, jobsDir, now = () => Date.now(), spawnImpl = spawn, busyCheck = defaultBusyCheck, voiceInUse = () => false,
  workerGone = defaultWorkerGone, drainPollMs = 3000, container = 'forgeai-narrative', toolPath = process.env.FORGEAI_VOICE_LAB_TOOL || '/forgeai/dashboard/server/voiceLab/voice_lab.py', random = Math.random,
} = {}) {
  const repo = path.resolve(root);
  const labDir = path.join(jobsDir, 'voice-lab');
  const removedDir = path.join(labDir, 'removed');
  const voicesDir = path.join(repo, '.claude', 'skills', 'forge-short', 'voices');
  const cands = new Map(); // id -> record
  const queue = [];
  let current = null; // { task, child }
  let loaded = false;

  const candDir = (id) => path.join(labDir, id);
  const testDir = (voiceId) => path.join(labDir, `test-${voiceId}`);
  const saveCand = (rec) => { rec.updatedAt = now(); writeJson(path.join(candDir(rec.id), 'candidate.json'), rec); };
  const containerPath = (dir) => {
    const rel = path.relative(repo, dir).replace(/\\/g, '/');
    if (!rel.startsWith('output/') || rel.split('/').includes('..')) throw new VoiceLabError(500, 'The voice folder must be inside the project output folder');
    return `/forgeai/${rel}`;
  };

  // ---- startup: what is on disk. Nothing of ours is running after a restart, so anything "running" or "queued" has failed. -----------
  function load() {
    if (loaded) return;
    loaded = true;
    let names = [];
    try { names = fs.readdirSync(labDir); } catch { return; }
    const stale = 'The dashboard restarted while this was being made.';
    for (const name of names) {
      if (CAND_ID_RE.test(name)) {
        const rec = readJson(path.join(labDir, name, 'candidate.json'));
        if (!rec || rec.id !== name) continue;
        let changed = false;
        // The tool writes result.json last: with it, the sound on disk is whole and the candidate is kept as made.
        const whole = isFile(path.join(labDir, name, 'result.json')) && !readJson(path.join(labDir, name, 'result.json'))?.error;
        const has = (f) => whole && isFile(path.join(labDir, name, f));
        // Only work that had started counts: a run removes the old result.json (and the old test.wav) first, so what is there is its own.
        if (['queued', 'running'].includes(rec.state)) { rec.state = rec.state === 'running' && has('reference.wav') ? 'ready' : 'failed'; rec.error = rec.state === 'failed' ? stale : undefined; changed = true; }
        if (['queued', 'running'].includes(rec.test?.state)) { rec.test = rec.test.state === 'running' && has('test.wav') ? { ...rec.test, state: 'ready' } : { ...rec.test, state: 'failed', error: stale }; changed = true; }
        cands.set(name, rec);
        if (changed) saveCand(rec);
      } else if (/^test-/.test(name) && VOICE_ID_RE.test(name.slice(5))) {
        const file = path.join(labDir, name, 'test.json');
        const t = readJson(file);
        if (t && ['queued', 'running'].includes(t.state)) writeJson(file, { ...t, state: 'failed', error: stale });
      }
    }
  }

  // ---- kept voices ---------------------------------------------------------------------------------------------------------------------
  function voiceOf(id) {
    if (!VOICE_ID_RE.test(id)) return null;
    const dir = path.join(voicesDir, id);
    const v = readJson(path.join(dir, 'voice.json'));
    if (!v || !isFile(path.join(dir, 'reference.wav'))) return null;
    const test = readJson(path.join(testDir(id), 'test.json'));
    return {
      id, name: String(v.name ?? '').slice(0, 40), who: String(v.who ?? id).slice(0, 200), description: String(v.voice_description ?? ''), referenceText: String(v.reference_text ?? ''),
      kind: v.kind === 'own' ? 'own' : 'designed', keptOn: v.accepted_by_owner ?? null,
      test: test ? { state: test.state, text: test.text, error: test.error ?? null, at: test.at ?? null } : null,
    };
  }
  function voices() {
    let names = [];
    try { names = fs.readdirSync(voicesDir); } catch { return []; }
    return names.sort().map(voiceOf).filter(Boolean);
  }
  function removed() {
    let names = [];
    try { names = fs.readdirSync(removedDir); } catch { return []; }
    return names.filter((n) => REMOVED_RE.test(n) && isDir(path.join(removedDir, n))).sort().reverse().map((n) => {
      const v = readJson(path.join(removedDir, n, 'voice.json'));
      return { name: n, id: n.replace(/-\d{8}-\d{6}$/, ''), who: String(v?.who ?? n).slice(0, 200) };
    });
  }

  const candView = (rec) => ({
    id: rec.id, kind: rec.kind, name: rec.name, description: rec.description, referenceText: rec.referenceText, state: rec.state, error: rec.error ?? null,
    createdAt: rec.createdAt, test: rec.test ?? null,
    queuePosition: rec.state === 'queued' ? queue.findIndex((t) => t.rec === rec) + 1 : null,
  });

  function list() {
    load();
    return {
      voices: voices(),
      candidates: [...cands.values()].sort((a, b) => b.createdAt - a.createdAt).map(candView),
      removed: removed(),
      working: Boolean(current) || queue.length > 0,
      defaults: { referenceText: DEFAULT_REFERENCE, testText: DEFAULT_TEST },
      limits: { description: 1200, name: 80, referenceText: 300, testText: 400, ownSeconds: [3, 40] },
    };
  }

  // ---- the one worker ------------------------------------------------------------------------------------------------------------------
  async function admit() {
    load();
    if (current || queue.length) return; // our own work is already in line: the new item waits behind it
    const reason = await busyCheck({ container });
    if (reason) throw new VoiceLabError(409, reason);
  }

  function pump() {
    if (current) return;
    const task = queue.shift();
    if (!task) return;
    const { dir } = task;
    let child;
    try {
      for (const name of ['result.json', ...(task.kind === 'test' ? ['test.wav'] : [])]) fs.rmSync(path.join(dir, name), { force: true });
      writeJson(path.join(dir, 'request.json'), task.request);
      const out = fs.openSync(path.join(dir, 'run.log'), 'w');
      try {
        child = spawnImpl('docker', ['exec', container, 'timeout', String(RUN_SECONDS), 'python3', toolPath, `${containerPath(dir)}/request.json`], { windowsHide: true, stdio: ['ignore', out, out] });
      } finally { fs.closeSync(out); }
    } catch (error) {
      task.done(String(error?.message ?? error).slice(0, 200));
      return pump();
    }
    const slot = { task, child };
    current = slot;
    const release = () => { if (current === slot) current = null; pump(); };
    // A stopped worker may still be running inside the container: the next one waits until it is gone (or its own time limit has passed).
    const drain = async (left = Math.ceil((RUN_SECONDS * 1000) / Math.max(1, drainPollMs))) => {
      let gone = true;
      try { gone = await workerGone({ container }); } catch { gone = true; }
      if (gone || left <= 0) return release();
      setTimeout(() => drain(left - 1), drainPollMs);
    };
    const end = (code, spawnError) => {
      if (slot.ended) return;
      slot.ended = true;
      let problem = null;
      const result = readJson(path.join(dir, 'result.json'));
      let log = '';
      try { log = fs.readFileSync(path.join(dir, 'run.log'), 'utf8'); } catch { /* no log */ }
      if (slot.cancelled) problem = 'Stopped.';
      else if (spawnError) problem = `Could not start docker: ${String(spawnError.message).slice(0, 160)}`;
      else if (result?.error) problem = String(result.error).slice(0, 300);
      else if (/out of memory/i.test(log)) problem = 'The graphics card ran out of memory: another job is using it. Try again when it is done.';
      else if (code === 124) problem = `It took longer than ${RUN_SECONDS / 60} minutes and was stopped.`;
      else if (code !== 0 || !result) problem = (log.trim().split(/\r?\n/).filter(Boolean).slice(-2).join(' ') || `The voice tool ended with code ${code}`).slice(0, 300);
      else if (!isFile(path.join(dir, 'reference.wav'))) problem = 'No sample was written.';
      else if (task.request.test_text && !isFile(path.join(dir, 'test.wav'))) problem = 'No test sentence was written.';
      try { task.done(problem); } catch { /* the record could not be saved; the slot must still be freed */ }
      if (slot.cancelled) drain(); else release();
    };
    child.on('error', (error) => end(null, error));
    child.on('close', (code) => end(code));
    try { task.started(); } catch { /* the record could not be saved; the worker runs on and its end is still handled */ }
  }

  // ---- candidates ------------------------------------------------------------------------------------------------------------------------
  function newCandidate({ kind, name, description, referenceText, testText, seed }) {
    if (cands.size >= MAX_CANDIDATES) throw new VoiceLabError(429, `There are already ${MAX_CANDIDATES} candidates. Keep or delete some first.`);
    let id = `cand-${stampOf(now())}-${slugOf(name) || 'voice'}`;
    for (let n = 2; cands.has(id) || isDir(candDir(id)); n += 1) id = `cand-${stampOf(now())}-${(slugOf(name, 26) || 'voice')}-${n}`;
    const rec = {
      version: 1, id, kind, name, description, referenceText, state: 'queued', createdAt: now(),
      seed: Number.isInteger(seed) && seed > 0 && seed < 1e6 ? seed : 1 + Math.floor(random() * 99998),
      test: testText ? { state: 'queued', text: testText, at: now() } : null,
    };
    fs.mkdirSync(candDir(id), { recursive: true });
    cands.set(id, rec);
    saveCand(rec);
    return rec;
  }

  function enqueueCreate(rec) {
    queue.push({
      kind: 'create', rec, dir: candDir(rec.id),
      request: {
        ...(rec.kind === 'own' ? { source_audio: 'upload.bin' } : { voice_description: rec.description }),
        reference_text: rec.referenceText, test_text: rec.test?.text ?? '', seed: rec.seed,
      },
      started: () => { rec.state = 'running'; if (rec.test) rec.test.state = 'running'; saveCand(rec); },
      done: (problem) => {
        if (!cands.has(rec.id)) return;
        const haveRef = isFile(path.join(candDir(rec.id), 'reference.wav'));
        rec.state = problem && !haveRef ? 'failed' : 'ready';
        rec.error = rec.state === 'failed' ? problem : undefined;
        if (rec.test) rec.test = { ...rec.test, state: problem ? 'failed' : 'ready', error: problem ?? undefined, at: now() };
        saveCand(rec);
      },
    });
    pump();
  }

  function fields(body, { own = false } = {}) {
    const name = clean(body.name, 80);
    if (name.length < 2) throw new VoiceLabError(400, 'Give the voice a short name, for example "woman, forties, calm storyteller".');
    if (!slugOf(name)) throw new VoiceLabError(400, 'The name needs at least one English letter or digit.');
    const description = own ? '' : clean(body.description, 1200);
    if (!own && description.length < 20) throw new VoiceLabError(400, 'Describe the voice in a sentence or two: age, accent, mood, pace.');
    const referenceText = clean(body.referenceText, 300) || (own ? '' : DEFAULT_REFERENCE);
    if (own && referenceText.length < 8) throw new VoiceLabError(400, 'Type the exact words you say in the recording.');
    const testText = clean(body.testText, 400) || DEFAULT_TEST;
    return { name, description, referenceText, testText, seed: Number(body.seed) };
  }

  async function createDesigned(body = {}) {
    const f = fields(body);
    await admit();
    const rec = newCandidate({ kind: 'designed', ...f });
    enqueueCreate(rec);
    return candView(rec);
  }

  async function createOwn(body = {}, audio) {
    if (String(body.mine) !== 'yes') throw new VoiceLabError(400, 'Tick the box: only your own voice may be copied.');
    const f = fields(body, { own: true });
    if (!Buffer.isBuffer(audio) || audio.length < 2000) throw new VoiceLabError(400, 'Choose a recording first.');
    if (audio.length > MAX_UPLOAD_BYTES) throw new VoiceLabError(413, 'The recording is larger than 25 MB.');
    await admit();
    const rec = newCandidate({ kind: 'own', ...f });
    fs.writeFileSync(path.join(candDir(rec.id), 'upload.bin'), audio);
    enqueueCreate(rec);
    return candView(rec);
  }

  const working = (dir) => current?.task.dir === dir || queue.some((t) => t.dir === dir);

  /** Speak a sentence in a kept voice or in a ready candidate. */
  async function test({ kind, id, text } = {}) {
    load();
    const sentence = clean(text, 400) || DEFAULT_TEST;
    if (kind === 'candidate') {
      const rec = CAND_ID_RE.test(String(id)) ? cands.get(id) : null;
      if (!rec) throw new VoiceLabError(404, 'No such candidate');
      if (rec.state !== 'ready') throw new VoiceLabError(409, 'This candidate has no sample yet');
      if (working(candDir(rec.id))) throw new VoiceLabError(409, 'This voice is already being made');
      await admit();
      if (!cands.has(rec.id) || rec.state !== 'ready') throw new VoiceLabError(404, 'No such candidate');
      if (working(candDir(rec.id))) throw new VoiceLabError(409, 'This voice is already being made');
      rec.test = { state: 'queued', text: sentence, at: now() };
      saveCand(rec);
      queue.push({
        kind: 'test', rec, dir: candDir(rec.id), request: { reference_text: rec.referenceText, test_text: sentence, seed: rec.seed },
        started: () => { rec.test.state = 'running'; saveCand(rec); },
        done: (problem) => { if (!cands.has(rec.id)) return; rec.test = { ...rec.test, state: problem ? 'failed' : 'ready', error: problem ?? undefined, at: now() }; saveCand(rec); },
      });
      pump();
      return candView(rec);
    }
    const voice = voiceOf(String(id));
    if (!voice) throw new VoiceLabError(404, 'No such voice');
    const dir = testDir(voice.id);
    if (working(dir)) throw new VoiceLabError(409, 'This voice is already speaking a test');
    await admit();
    if (!voiceOf(voice.id)) throw new VoiceLabError(404, 'No such voice');
    if (working(dir)) throw new VoiceLabError(409, 'This voice is already speaking a test');
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(path.join(voicesDir, voice.id, 'reference.wav'), path.join(dir, 'reference.wav'));
    const file = path.join(dir, 'test.json');
    const t = { state: 'queued', text: sentence, at: now() };
    writeJson(file, t);
    queue.push({
      kind: 'test', dir, request: { reference_text: voice.referenceText, test_text: sentence, seed: 7 },
      started: () => { if (isDir(dir)) writeJson(file, { ...t, state: 'running' }); },
      done: (problem) => { if (isDir(dir)) writeJson(file, { ...t, state: problem ? 'failed' : 'ready', error: problem ?? undefined, at: now() }); },
    });
    pump();
    return voiceOf(voice.id);
  }

  /** A ready candidate becomes a voice "Make a short" can use. Never overwrites a voice. */
  function keep(candId, body = {}) {
    load();
    const rec = CAND_ID_RE.test(String(candId)) ? cands.get(candId) : null;
    if (!rec) throw new VoiceLabError(404, 'No such candidate');
    if (rec.state !== 'ready') throw new VoiceLabError(409, 'This candidate has no sample yet');
    if (working(candDir(rec.id))) throw new VoiceLabError(409, 'Wait until its test sentence is finished');
    const who = clean(body.name, 80) || rec.name;
    const id = slugOf(clean(body.id, 40) || who, 40);
    if (!VOICE_ID_RE.test(id)) throw new VoiceLabError(400, 'The name needs at least one English letter or digit.');
    if (RESERVED.has(id)) throw new VoiceLabError(400, `"${id}" already means something in Make a short. Choose another name.`);
    const dest = path.join(voicesDir, id);
    if (fs.existsSync(dest)) throw new VoiceLabError(409, `There is already a voice called "${id}". Choose another name.`);
    const tmp = path.join(voicesDir, `.new-${id}-${process.pid}`);
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
    fs.copyFileSync(path.join(candDir(rec.id), 'reference.wav'), path.join(tmp, 'reference.wav'));
    fs.writeFileSync(path.join(tmp, 'voice.json'), `${JSON.stringify({
      who, ...(rec.kind === 'own' ? { kind: 'own' } : { voice_description: rec.description }), reference_text: rec.referenceText,
      accepted_by_owner: dayOf(now()), licence: rec.kind === 'own' ? OWN_LICENCE : DESIGNED_LICENCE, made_on: 'the Voices page', seed: rec.seed,
    }, null, 1)}\n`);
    fs.renameSync(tmp, dest);
    if (isFile(path.join(candDir(rec.id), 'test.wav')) && rec.test?.state === 'ready') {
      fs.mkdirSync(testDir(id), { recursive: true });
      fs.copyFileSync(path.join(candDir(rec.id), 'test.wav'), path.join(testDir(id), 'test.wav'));
      writeJson(path.join(testDir(id), 'test.json'), { state: 'ready', text: rec.test.text, at: rec.test.at });
    }
    cands.delete(rec.id);
    fs.rmSync(candDir(rec.id), { recursive: true, force: true });
    return voiceOf(id);
  }

  function removeCandidate(candId) {
    load();
    const rec = CAND_ID_RE.test(String(candId)) ? cands.get(candId) : null;
    if (!rec) throw new VoiceLabError(404, 'No such candidate');
    const dir = candDir(rec.id);
    for (let i = queue.length - 1; i >= 0; i -= 1) if (queue[i].dir === dir) queue.splice(i, 1);
    cands.delete(rec.id);
    if (current?.task.dir === dir) { current.cancelled = true; try { current.child.kill(); } catch { /* already gone */ } }
    fs.rmSync(dir, { recursive: true, force: true }); // a folder this module made, with a name it checked, holding plain files only
    return { ok: true };
  }

  const move = (from, to) => {
    try { fs.renameSync(from, to); } catch (error) {
      if (!['EXDEV', 'EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
      const part = `${to}.partial`;
      fs.rmSync(part, { recursive: true, force: true });
      fs.cpSync(from, part, { recursive: true });
      fs.renameSync(part, to);
      try { fs.rmSync(from, { recursive: true, force: true }); } catch { /* the copy is whole; the old folder can stay */ }
    }
  };

  /** Give a kept voice a person's name (owner, 2026-12-02), or change it. Only the shown name changes: the folder id that jobs and drafts use stays.
   * An empty name takes the name away. Writes voice.json in one step. */
  function rename(id, body = {}) {
    load();
    if (!VOICE_ID_RE.test(String(id)) || !voiceOf(id)) throw new VoiceLabError(404, 'No such voice');
    const name = clean(body.name, 60);
    if (name.length > 40) throw new VoiceLabError(400, 'The name can be up to 40 characters.');
    if (name && !/^[\p{L}][\p{L}\p{N} .'-]*$/u.test(name)) throw new VoiceLabError(400, "A name starts with a letter and has only letters, digits, spaces, dots, hyphens and apostrophes.");
    if (name && voices().some((v) => v.id !== id && v.name.toLowerCase() === name.toLowerCase())) throw new VoiceLabError(409, `Another voice is already called "${name}".`);
    const file = path.join(voicesDir, id, 'voice.json');
    const v = readJson(file);
    if (name) v.name = name; else delete v.name;
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(v, null, 1)}
`);
    fs.renameSync(tmp, file);
    return voiceOf(id);
  }

  /** Delete a kept voice: it is moved to voice-lab/removed/, so "Put back" can undo it. */
  function removeVoice(id) {
    load();
    if (!VOICE_ID_RE.test(String(id)) || !isDir(path.join(voicesDir, id))) throw new VoiceLabError(404, 'No such voice');
    const reason = voiceInUse(id);
    if (reason) throw new VoiceLabError(409, typeof reason === 'string' ? reason : 'A Make a short job may be using this voice. Delete it when the job is finished.');
    if (working(testDir(id))) throw new VoiceLabError(409, 'This voice is speaking a test. Try again in a minute.');
    fs.mkdirSync(removedDir, { recursive: true });
    const name = `${id}-${stampOf(now())}`;
    if (fs.existsSync(path.join(removedDir, name))) throw new VoiceLabError(409, 'Try again in a second');
    move(path.join(voicesDir, id), path.join(removedDir, name));
    fs.rmSync(testDir(id), { recursive: true, force: true });
    return { ok: true, removedTo: name };
  }

  function restore(name) {
    load();
    if (!REMOVED_RE.test(String(name)) || !isDir(path.join(removedDir, name))) throw new VoiceLabError(404, 'No such deleted voice');
    const id = name.replace(/-\d{8}-\d{6}$/, '');
    if (fs.existsSync(path.join(voicesDir, id))) throw new VoiceLabError(409, `There is already a voice called "${id}".`);
    fs.mkdirSync(voicesDir, { recursive: true });
    move(path.join(removedDir, name), path.join(voicesDir, id));
    return voiceOf(id);
  }

  /** The file behind a play button, or null. kind: voice | candidate; which: reference | test. */
  function audioFile(kind, id, which) {
    load();
    if (!['reference', 'test'].includes(which)) return null;
    let file = null;
    if (kind === 'voice' && VOICE_ID_RE.test(String(id))) file = which === 'reference' ? path.join(voicesDir, id, 'reference.wav') : path.join(testDir(id), 'test.wav');
    else if (kind === 'candidate' && CAND_ID_RE.test(String(id)) && cands.has(id)) file = path.join(candDir(id), `${which}.wav`);
    return file && isFile(file) ? file : null;
  }

  function stopAll() {
    queue.splice(0).forEach((t) => t.done('Stopped.'));
    if (current) { current.cancelled = true; try { current.child.kill(); } catch { /* already gone */ } }
  }

  return { list, createDesigned, createOwn, test, keep, rename, removeCandidate, removeVoice, restore, audioFile, stopAll, labDir, voicesDir, isBusy: () => Boolean(current) || queue.length > 0 };
}
