// "Make a short": the queue and the runner, with a stub standing in for the Claude CLI (tests/helpers/fakeClaude.mjs). No model, no card, no voice service.
// What these guard (real damage only): one job at a time; cancel stops only that job's own process tree; a restart never leaves a job "running";
// a limit stop can be resumed in the same session; a job can never reach the uploader; no API key reaches the session.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import express from 'express';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRATCH = path.resolve(HERE, '../../../output/temp/forge-short-tests');
fs.mkdirSync(SCRATCH, { recursive: true });
const base = fs.mkdtempSync(path.join(SCRATCH, 't-'));
const jobsDir = path.join(base, 'output/agent-jobs'); const draftsDir = path.join(base, 'output/drafts');
fs.mkdirSync(jobsDir, { recursive: true }); fs.mkdirSync(draftsDir, { recursive: true });
fs.mkdirSync(path.join(base, '.claude/skills/forge-short/voices/woman'), { recursive: true });
fs.writeFileSync(path.join(base, '.claude/skills/forge-short/voices/woman/voice.json'), JSON.stringify({ who: 'woman, early thirties, warm' }));
process.env.CLAUDE_HOME = path.join(base, 'claude-home'); fs.mkdirSync(process.env.CLAUDE_HOME, { recursive: true });
process.env.ANTHROPIC_API_KEY = 'sk-must-not-reach-the-session';
process.env.FORGEAI_DRAFTS_DIR = draftsDir;
const STUB = path.join(HERE, 'helpers/fakeClaude.mjs');

const { createForgeShort, ForgeShortError } = await import('../forgeShort/jobs.js');
const { cliEnv } = await import('../forgeShort/cli.js');
const { deriveStage: stageFn } = await import('../forgeShort/stage.js');
const { mountForgeShort } = await import('../routes/forgeShort.js');

const make = (extra = {}) => createForgeShort({
  root: base, jobsDir, draftsDir, channelIds: () => ['default', 'ch2'],
  commandFor: (argv) => ({ bin: process.execPath, args: [STUB, ...argv], shell: false }),
  envFor: (o) => ({ ...cliEnv(o), FAKE_STEP_MS: '30', FORGEAI_DRAFTS_DIR: draftsDir }),
  pollMs: 25,
  stopRevoiceTake: async () => {}, // no container here; the tests that care pass their own
  twoAtOnce: false, // the tests below "two at once" turn it on; the older ones test one video at a time with plan-ahead
  ...extra,
});
const until = async (fn, ms = 20000) => { const t = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t > ms) throw new Error(`timed out waiting: ${fn}`); await new Promise((r) => setTimeout(r, 25)); } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; } };
const state = (fs_, id) => fs_.get(id).state;
// These tests share one jobs folder, and a queue made while an older one's session is still alive waits for it (as after a restart): a test that
// stops its queue waits until its sessions are gone.
const stopped = async (q) => { q.stopAll('test cleanup'); await until(() => !q.isBusy()); for (const j of q.list()) if (j.state === 'stopped') q.cancel(j.id); }; // a stopped job left on disk would hold every later queue
// A complete gates round as gates.py leaves it: gates.json one level up, the reviewer's folder with REVIEW-INPUT.md and the strip images.
const writeGates = (jobDir, round, names = ['S00', 'L99']) => {
  const rv = path.join(jobDir, `gates/r${round}/review`); fs.mkdirSync(rv, { recursive: true });
  for (const n of names) fs.writeFileSync(path.join(rv, `${n}.jpg`), 'x');
  fs.writeFileSync(path.join(rv, 'REVIEW-INPUT.md'), '# Review input');
  fs.writeFileSync(path.join(jobDir, `gates/r${round}/gates.json`), JSON.stringify({ round, mode: 'final', complete: true, expected: names, strips: names.map((n) => ({ name: n, file: path.join(rv, `${n}.jpg`), faces: [] })) }));
};
const calls = (id) => fs.readFileSync(path.join(jobsDir, id, 'stub-calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

test('one job at a time, in order; cancelling a queued job leaves the others; cancelling the running job stops only its own process tree', async () => {
  const fsx = make();
  const bystander = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' }); // same program name as the stub: a kill by name would take it too
  try {
    const a = fsx.create({ sentence: 'slow one' });
    const b = fsx.create({ sentence: 'what if the moon were square' });
    const c = fsx.create({ sentence: 'how doors lock' });
    assert.equal(a.state, 'running'); assert.equal(b.state, 'queued'); assert.equal(c.state, 'queued');
    assert.deepEqual([b.queuePosition, c.queuePosition], [1, 2]);
    assert.deepEqual(fsx.list().map((j) => j.state), ['running', 'queued', 'queued']);
    assert.equal(fsx.list().filter((j) => j.state === 'running').length, 1);
    await until(() => fs.existsSync(path.join(jobsDir, a.id, 'child.pid')) && fs.existsSync(path.join(jobsDir, a.id, 'self.pid')));
    const kid = Number(fs.readFileSync(path.join(jobsDir, a.id, 'child.pid'), 'utf8')); const self = Number(fs.readFileSync(path.join(jobsDir, a.id, 'self.pid'), 'utf8'));
    assert.ok(alive(kid) && alive(self));

    assert.equal(fsx.cancel(b.id).state, 'cancelled');
    assert.equal(state(fsx, c.id), 'queued');
    fsx.cancel(a.id);
    await until(() => state(fsx, a.id) === 'cancelled');
    await until(() => !alive(kid) && !alive(self));
    assert.ok(alive(bystander.pid), 'a process of the same program that this job did not start must survive the cancel');
    await until(() => state(fsx, c.id) === 'done'); // the queue went on with the next job
    assert.equal(state(fsx, b.id), 'cancelled');
  } finally { bystander.kill(); await stopped(fsx); }
});

test('a finished job: stage from the folder, the files, the draft, and what the session was given', async () => {
  const fsx = make();
  const job = fsx.create({ sentence: 'What if every bee disappeared?', route: 'what-if', length: 60, voice: 'woman', model: 'opus', channel: 'ch2' });
  assert.match(job.id, /^fs-\d{4}-every-bee-disappeared$/); assert.equal(job.draftId, job.id.replace('fs-', 'hm-'));
  await until(() => state(fsx, job.id) === 'done');
  const d = fsx.get(job.id);
  assert.equal(d.stage.key, 'draft'); assert.equal(d.hasVideo, true); assert.equal(d.hasSheet, true); assert.equal(d.draftExists, true);
  assert.equal(d.publish.title, 'If bees vanished'); assert.deepEqual(d.publish.tags, ['bees', 'what if']);
  assert.match(d.lastMessage, /Weakest/); assert.ok(d.elapsedMs > 0); assert.ok(d.tail.some((l) => /forge-short/.test(l)));
  assert.equal(fsx.fileOf(job.id, 'video'), fs.realpathSync(path.join(jobsDir, job.id, 'final.mp4')));
  assert.equal(fsx.fileOf('fs-0101-nothere', 'video'), null);

  const [call] = calls(job.id);
  const flag = (name) => call.argv[call.argv.indexOf(name) + 1];
  assert.equal(path.resolve(call.cwd), path.resolve(jobsDir, job.id));          // the session works inside its job folder
  assert.equal(path.resolve(call.temp), path.resolve(jobsDir, job.id, 'tmp'));   // and TEMP is inside it too
  assert.equal(call.key, null);                                                  // no API key reaches the CLI: the logged-in account only
  assert.equal(flag('--model'), 'opus'); assert.equal(flag('--permission-mode'), 'acceptEdits'); assert.equal(flag('--permission-prompts'), 'none');
  assert.equal(flag('--tools'), 'Skill,Read,Write,Edit,Glob,Grep,Bash,WebFetch,WebSearch'); // no Task: no subagents
  assert.match(flag('--session-id'), /^[0-9a-f-]{36}$/);
  for (const must of [`Sentence: "What if every bee disappeared?"`, `Length: 60 seconds`, `Voice: woman`, `Channel: ch2`, `Your job id: ${job.id}`, `Your draft id: ${job.draftId}`, '--channel ch2', '--by claude-opus-5-5', 'forge-short', 'Never upload', 'subagents']) assert.ok(call.prompt.includes(must), must);
  const settings = JSON.parse(fs.readFileSync(flag('--settings'), 'utf8'));
  assert.match(settings.hooks.PreToolUse[0].hooks[0].command, /guard\.js .*\.policy\.json$/);
  assert.ok(settings.permissions.deny.some((r) => /uploader/.test(r)));
  const policy = JSON.parse(fs.readFileSync(path.join(fsx.queueDir, `${job.id}.policy.json`), 'utf8'));
  assert.equal(policy.draftId, job.draftId); assert.ok(policy.rootPid > 0);
});

test('a job names are made from the sentence and made unique; the form is checked', async () => {
  const fsx = make();
  const a = fsx.create({ sentence: '' }); const b = fsx.create({ sentence: '' });
  assert.match(a.id, /^fs-\d{4}-auto$/); assert.match(b.id, /^fs-\d{4}-auto-2$/);
  for (const [body, why] of [[{ model: 'gpt' }, /model/], [{ length: 45 }, /Length/], [{ route: 'x' }, /route/], [{ voice: 'nobody' }, /voice/], [{ channel: 'nope' }, /channel/], [{ sentence: 'x'.repeat(301) }, /300/]]) {
    assert.throws(() => fsx.create(body), (e) => e instanceof ForgeShortError && e.status === 400 && why.test(e.message), JSON.stringify(body));
  }
  await stopped(fsx);
});

test('the Claude limit stops the job with the reset time; Resume continues the SAME session; a crash and an unfinished run are failures, not done', async () => {
  const fsx = make();
  const limited = fsx.create({ sentence: 'limit test' });
  await until(() => state(fsx, limited.id) === 'stopped');
  const stopped = fsx.get(limited.id);
  assert.equal(stopped.stopped.reason, 'limit'); assert.match(stopped.stopped.resetText, /resets 9pm/); assert.equal(stopped.canResume, true);
  assert.equal(stopped.stage.key, 'test_sheets');
  const sessionId = calls(limited.id)[0].argv[calls(limited.id)[0].argv.indexOf('--session-id') + 1];
  fsx.resume(limited.id);
  await until(() => state(fsx, limited.id) === 'done');
  const second = calls(limited.id)[1];
  assert.equal(second.argv[second.argv.indexOf('--resume') + 1], sessionId); assert.ok(!second.argv.includes('--session-id'));
  assert.match(second.prompt, /Continue exactly where you stopped/);
  assert.equal(fsx.get(limited.id).attempts, 2);

  const crashed = fsx.create({ sentence: 'crash now' });
  await until(() => state(fsx, crashed.id) === 'failed');
  assert.match(fsx.get(crashed.id).error, /boom/);
  const nodraft = fsx.create({ sentence: 'nodraft please' });
  await until(() => state(fsx, nodraft.id) === 'failed');
  assert.match(fsx.get(nodraft.id).error, /without a finished draft/);
  // a builder that could not tell its fact truthfully left NO-DRAFT.md (route strange): nothing of that job starts again, also not on Retry
  fs.writeFileSync(path.join(jobsDir, nodraft.id, 'NO-DRAFT.md'), 'No source supports the last line.\nmore\n');
  fsx.resume(nodraft.id);
  assert.match(fsx.get(nodraft.id).error, /made no draft: No source supports the last line\.$/);
  assert.deepEqual([state(fsx, nodraft.id), calls(nodraft.id).length], ['failed', 1]);
  assert.throws(() => fsx.resume(limited.id), /Only a stopped or failed/);
});

test('a restart does not leave a job "running": it becomes failed; waiting jobs go on', async () => {
  const dir = path.join(jobsDir, '_forge-short-queue'); fs.mkdirSync(dir, { recursive: true });
  const rec = (id, extra) => fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ version: 1, id, draftId: id.replace('fs-', 'hm-'), sentence: 'restart check', options: { route: 'auto', length: 30, voice: 'auto', model: 'sonnet', channel: 'default' }, createdAt: Date.now(), elapsedMs: 0, attempts: 1, ...extra }));
  rec('fs-0101-was-running', { state: 'running', pid: 2147483000, runStartedAt: Date.now() - 5000 });
  rec('fs-0101-was-waiting', { state: 'queued', attempts: 0, createdAt: Date.now() + 1 });
  const fsx = make();
  fsx.recover();
  const gone = fsx.get('fs-0101-was-running');
  assert.equal(gone.state, 'failed'); assert.match(gone.error, /Dashboard restarted/); assert.ok(gone.elapsedMs >= 5000);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'fs-0101-was-running.json'), 'utf8')).state, 'failed'); // also on disk
  assert.equal(gone.canResume, true);
  assert.equal(fsx.get('fs-0101-was-waiting').state, 'queued');
  fsx.pump();
  await until(() => state(fsx, 'fs-0101-was-waiting') === 'done');
});

test('a job can never reach the uploader or YouTube: no code path to it', () => {
  const forgeShortDir = path.resolve(HERE, '../forgeShort');
  const sources = [...fs.readdirSync(forgeShortDir).map((f) => path.join(forgeShortDir, f)), path.resolve(HERE, '../routes/forgeShort.js')].map((f) => fs.readFileSync(f, 'utf8'));
  for (const src of sources) assert.doesNotMatch(src, /from ['"][^'"]*(?:routes\/uploader|uploader\/server|youtube)[^'"]*['"]|\/api\/uploader\/send|\/api\/youtube\/publish/);
  const client = path.resolve(HERE, '../../client/src/components/episode/MakeShort.jsx');
  if (fs.existsSync(client)) assert.doesNotMatch(fs.readFileSync(client, 'utf8'), /sendToUploader|\/api\/uploader|publishToYoutube/);
});

test('the routes: create, list, detail, video with ranges, cancel; bad ids and bad input are refused', async () => {
  const fsx = make();
  const app = express(); app.use(express.json()); mountForgeShort(app, fsx);
  const server = http.createServer(app); await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  const call = async (p, init) => { const r = await fetch(url(p), init); return { r, body: r.headers.get('content-type')?.includes('json') ? await r.json() : null }; };
  const post = (p, body) => call(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  try {
    const opts = (await call('/api/forge-short/options')).body;
    assert.deepEqual(opts.voices.map((v) => v.id), ['auto', 'woman']); assert.match(opts.voices[1].who, /woman, early thirties/); assert.deepEqual(opts.channels, ['default', 'ch2']);
    assert.equal((await post('/api/forge-short/jobs', { model: 'gpt' })).r.status, 400);
    const created = await post('/api/forge-short/jobs', { sentence: 'how a zipper works' });
    assert.equal(created.r.status, 201); const id = created.body.job.id;
    assert.equal((await call(`/api/forge-short/jobs/${id}/video`)).r.status, 404); // not there yet
    await until(() => state(fsx, id) === 'done');
    assert.equal((await call('/api/forge-short/jobs')).body.jobs[0].id, id);
    assert.equal((await call(`/api/forge-short/jobs/${id}`)).body.job.publish.title, 'If bees vanished');
    const ranged = await call(`/api/forge-short/jobs/${id}/video`, { headers: { range: 'bytes=0-3' } });
    assert.equal(ranged.r.status, 206); assert.equal(ranged.r.headers.get('content-type'), 'video/mp4');
    assert.equal((await call(`/api/forge-short/jobs/${id}/sheet`)).r.status, 200);
    for (const bad of ['..%2F..%2Fx', 'fs-0101-%2e%2e', 'nope', 'FS-0101-x']) assert.equal((await call(`/api/forge-short/jobs/${bad}`)).r.status, 404, bad);
    assert.equal((await post(`/api/forge-short/jobs/${id}/cancel`)).r.status, 409);
    assert.equal((await post(`/api/forge-short/jobs/${id}/resume`)).r.status, 409);
    assert.equal((await call('/api/forge-short/jobs/fs-0101-unknown')).r.status, 404);
  } finally { await stopped(fsx); server.close(); }
});

test('the stage is read from the job folder, in the order the skill works', () => {
  const deriveStage = stageFn;
  const dir = fs.mkdtempSync(path.join(base, 'stage-')); const drafts = fs.mkdtempSync(path.join(base, 'drafts-'));
  const at = (len = 30) => deriveStage({ jobDir: dir, draftsDir: drafts, draftId: 'hm-0101-x', length: len });
  const put = (rel, data = 'x') => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), data); };
  assert.equal(at().key, 'starting');
  put('MAKING-OF.md', '# x\n## Fact table\n'); assert.equal(at().key, 'facts');
  put('voice/timing.json', '{}'); assert.equal(at().key, 'voice');
  put('test1/sheet_a.jpg'); assert.equal(at().key, 'test_sheets');
  for (let i = 0; i < 120; i += 1) put(`final_frames/o_${String(i).padStart(4, '0')}.jpg`, '');
  const r = at(); assert.equal(r.key, 'rendering'); assert.equal(r.frames, 120); assert.equal(r.total, 900); assert.match(r.label, /120 of 900/);
  put('final.mp4'); assert.equal(at().key, 'encoded');
  put('publish.json', '{}'); assert.equal(at().key, 'title');
  fs.mkdirSync(path.join(drafts, 'cb-hm-0101-x')); assert.equal(at().key, 'draft');
});

// ---- channel defaults, count, and the daily maker (2026-11-26) ---------------------------------------------------------------------------
const { validateForgeShort } = await import('../forgeShort/channelDefaults.js');
const { createDailyMaker, localDay } = await import('../forgeShort/dailyMaker.js');
const CH2 = { id: 'ch2', name: 'Chan Two', description: 'Imagined questions answered in thirty seconds', api_key: 'SECRET-KEY-1', client_secret: 'SECRET-2', token: { refresh_token: 'SECRET-3' },
  profile: { niche: 'what if questions', language: 'en', avoid: ['politics'] }, forge_short: { route: 'unreal', length: 60, voice: 'woman' } };

test('the channel defaults fill Auto route and voice and a missing length, never an explicit choice; a deleted voice counts as Auto', async () => {
  let ch = CH2;
  const fsx = make({ channelOf: (id) => (id === 'ch2' ? ch : null) });
  assert.deepEqual(fsx.options().channelDefaults, { ch2: CH2.forge_short });
  const a = fsx.create({ channel: 'ch2' });
  assert.deepEqual([a.options.route, a.options.length, a.options.voice], ['unreal', 60, 'woman']);
  const b = fsx.create({ channel: 'ch2', route: 'teardown', length: 30 });
  assert.deepEqual([b.options.route, b.options.length], ['teardown', 30]);
  assert.deepEqual([fsx.create({ channel: 'ch2', route: 'strange' }).options.length, fsx.options().routes.includes('strange')], [30, true]); // a test route: named, 30 s only (the channel's 60 becomes 30)
  assert.throws(() => fsx.create({ channel: 'ch2', route: 'strange', length: 60 }), /30 second/);
  ch = { ...CH2, forge_short: { voice: 'deleted-long-ago' } };
  assert.equal(fsx.create({ channel: 'ch2' }).options.voice, 'auto'); // no error: the folder is gone
  assert.equal(fsx.create({ channel: 'default' }).options.route, 'auto'); // a channel without the field: today's behaviour
  ch = { ...CH2, forge_short: { route: 'not-a-route', length: 45 } }; // a hand-edited file never breaks the page or a job
  assert.deepEqual(fsx.create({ channel: 'ch2' }).options, { route: 'auto', length: 30, voice: 'auto', model: 'sonnet', channel: 'ch2' });
  await stopped(fsx);
});

test('the author is told the channel name, text and niche, and nothing secret', async () => {
  const fsx = make({ channelOf: (id) => (id === 'ch2' ? CH2 : null) });
  const job = fsx.create({ channel: 'ch2' });
  await until(() => state(fsx, job.id) === 'done');
  const { prompt } = calls(job.id)[0];
  for (const must of ['Channel name: "Chan Two"', 'Imagined questions answered in thirty seconds', 'Channel niche: "what if questions"', '["politics"]', 'Pick a topic that fits this channel.']) assert.ok(prompt.includes(must), must);
  assert.doesNotMatch(prompt, /SECRET/);
});

test('count: 1 to 5 jobs, only with an empty sentence; ids stay unique; the route answers with job and jobs', async () => {
  const fsx = make(); const before = fsx.list().length;
  for (const [body, why] of [[{ count: 2, sentence: 'bees' }, /empty/], [{ count: 6 }, /1 to 5/], [{ count: 0 }, /1 to 5/], [{ count: 1.5 }, /1 to 5/], [{ count: '2' }, /1 to 5/]]) {
    assert.throws(() => fsx.createMany(body), (e) => e instanceof ForgeShortError && e.status === 400 && why.test(e.message), JSON.stringify(body));
  }
  assert.equal(fsx.list().length, before, 'a refused request makes no job');
  assert.equal(fsx.create({ count: 1, sentence: 'one is fine with a sentence' }).state, 'running');
  await stopped(fsx);
  const counted = make(); const app = express(); app.use(express.json()); mountForgeShort(app, counted);
  const server = http.createServer(app); await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/forge-short/jobs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ count: 5 }) });
    const body = await r.json();
    assert.equal(r.status, 201); assert.equal(body.jobs.length, 5); assert.equal(body.job.id, body.jobs[0].id);
    assert.equal(new Set(body.jobs.map((j) => j.id)).size, 5);
    assert.deepEqual(body.jobs.map((j) => j.state), ['running', 'queued', 'queued', 'queued', 'queued']);
  } finally { await stopped(counted); server.close(); }
});

test('forge_short on a channel: the allowed values, and no daily time in the night', () => {
  assert.deepEqual(validateForgeShort({ route: 'unreal', length: 30, voice: 'auto', daily: { enabled: false, count: 4, time: '07:00' } }), { route: 'unreal', length: 30, voice: 'auto', daily: { enabled: false, count: 4, time: '07:00' } });
  assert.equal(validateForgeShort(null), null);
  for (const bad of [{ route: 'x' }, { length: 45 }, { voice: '../x' }, { extra: 1 }, { daily: { count: 5 } }, { daily: { count: 0 } }, { daily: { enabled: 'yes' } }, { daily: { time: '9:00' } }, { daily: { time: '23:00' } }, { daily: { time: '03:30' } }, { daily: { time: '06:59' } }, { daily: { x: 1 } }, []]) {
    assert.throws(() => validateForgeShort(bad), TypeError, JSON.stringify(bad));
  }
  assert.doesNotThrow(() => validateForgeShort({ daily: { time: '20:59' } }));
});

test('the daily maker: off by default, once per local day (also after a restart), catch-up later in the day, not at night, not while paused; it only calls create', () => {
  const stateFile = path.join(base, 'daily', `state-${Date.now()}.json`);
  const at = (h, m = 0, d = 26) => new Date(2026, 10, d, h, m).getTime();
  let clock = at(8, 0); let halt = null; const made = []; let full = false;
  let list = [{ id: 'ch2', name: 'Chan Two', forge_short: { daily: { enabled: false, count: 2, time: '09:00' } } }, { id: 'other', name: 'No setting' }];
  const maker = () => createDailyMaker({ create: (b) => { if (full) throw new ForgeShortError(429, 'full'); made.push(b); return {}; }, channels: () => list, haltFn: () => halt, stateFile, now: () => clock });
  let m = maker();
  clock = at(10); assert.deepEqual(m.tick(), [], 'off unless the channel says enabled'); assert.equal(made.length, 0);
  list = [{ ...list[0], forge_short: { daily: { enabled: true, count: 2, time: '09:00' } } }, list[1]];
  clock = at(8, 59); m.tick(); assert.equal(made.length, 0, 'not before the time');
  halt = 'pipeline_paused'; clock = at(9); m.tick(); assert.equal(made.length, 0, 'Pause holds it'); halt = 'pipeline_halted'; m.tick(); assert.equal(made.length, 0, 'the kill switch holds it');
  halt = null; assert.deepEqual(m.tick(), [{ channel: 'ch2', queued: 2 }]);
  assert.deepEqual(made[0], { sentence: '', route: 'auto', voice: 'auto', model: 'sonnet', channel: 'ch2' });
  m.tick(); clock = at(12); m.tick(); assert.equal(made.length, 2, 'once per day');
  m = maker(); clock = at(15); m.tick(); assert.equal(made.length, 2, 'a restart the same day queues nothing');
  assert.equal(JSON.parse(fs.readFileSync(stateFile, 'utf8')).ch2, localDay(new Date(at(9)))); assert.deepEqual(m.status(), [{ channel: 'ch2', name: 'Chan Two', enabled: true, count: 2, time: '09:00', lastRun: '2026-11-26' }]);
  clock = at(23, 30, 27); m.tick(); clock = at(6, 30, 28); m.tick(); assert.equal(made.length, 2, 'never between 21:00 and 07:00');
  clock = at(11, 0, 27); full = true; m.tick(); assert.equal(made.length, 2); full = false; m.tick(); assert.equal(made.length, 4, 'a full line is tried again, the next day starts fresh');
  // a dashboard that starts late catches up once; the timer is the injected one
  const timers = []; const late = createDailyMaker({ create: (b) => { made.push(b); return {}; }, channels: () => list, stateFile: path.join(base, 'daily', 'late.json'), now: () => at(18), setT: (fn, ms) => { timers.push({ fn, ms }); return {}; }, clearT: () => {} });
  late.start(); late.start(); assert.equal(timers.length, 1); timers[0].fn(); assert.equal(made.length, 6); assert.equal(timers.length, 2); late.stop();
});

// Owner, 2026-11-26: one button, a planner (Opus) thinks first, then the builder makes the video from the plan.
test('with a thinker the planner runs first in its own session without Bash, its length and route are taken, then the builder runs', async () => {
  const fsx = make();
  assert.throws(() => fsx.create({ sentence: '', length: 'auto' }), /needs a thinker/);
  assert.throws(() => fsx.create({ sentence: '', thinker: 'gpt' }), /Unknown thinker/);
  const job = fsx.create({ sentence: 'bees plan', route: 'auto', length: 'auto', thinker: 'opus', model: 'sonnet' });
  assert.equal(fsx.get(job.id).stage.key, 'plan');
  await until(() => state(fsx, job.id) === 'done');
  const [plan, build] = calls(job.id);
  assert.equal(calls(job.id).length, 2);
  assert.equal(plan.argv[plan.argv.indexOf('--model') + 1], 'opus'); assert.equal(build.argv[build.argv.indexOf('--model') + 1], 'sonnet');
  assert.doesNotMatch(plan.argv[plan.argv.indexOf('--tools') + 1], /Bash|Edit/); assert.match(build.argv[build.argv.indexOf('--tools') + 1], /Bash/);
  assert.notEqual(plan.argv[plan.argv.indexOf('--session-id') + 1], build.argv[build.argv.indexOf('--session-id') + 1]);
  assert.match(build.prompt, /plan\/PLAN\.md/); assert.match(build.prompt, /Length: 60 seconds/); assert.match(build.prompt, /Route: unreal/);
  assert.deepEqual([fsx.get(job.id).options.length, fsx.get(job.id).options.route], [60, 'unreal']);
  // a planner that leaves no plan does not stop the video: the builder chooses for itself and the job says so
  const bare = fsx.create({ sentence: 'noplan bees', thinker: 'opus' });
  await until(() => state(fsx, bare.id) === 'done');
  assert.doesNotMatch(calls(bare.id)[1].prompt, /plan\/PLAN\.md/); assert.match(fsx.get(bare.id).warnings.join(' '), /without a readable plan/);
});

test('with a reviewer: the pipeline gates run before each round, the reviewer is blind to the builder\'s notes, a fix is re-checked, then the SAME builder session drafts', async () => {
  const gated = [];
  // the stub gate writes the round's real artifacts as gates.py does (gates.json one level up, the reviewer's folder with the input and images);
  // in the job's name: "gatefail" fails every attempt, "gateonce" the first, "gatepartial" leaves a strip it planned without its image
  const gateFn = async (job, { jobDir, round }) => {
    const dir = path.join(jobDir, `gates/r${round}`); const rv = path.join(dir, 'review');
    gated.push({ id: job.id, round, recheck: JSON.parse(fs.readFileSync(path.join(dir, 'recheck.json'), 'utf8')) });
    if (/gatefail/.test(job.id) || (/gateonce/.test(job.id) && gated.filter((g) => g.id === job.id).length === 1)) throw new Error('blender crashed');
    fs.mkdirSync(rv, { recursive: true });
    const names = /gatepartial/.test(job.id) ? ['S00', 'L99'] : ['S00', 'S01', 'L99'];
    for (const n of names) fs.writeFileSync(path.join(rv, `${n}.jpg`), 'x');
    fs.writeFileSync(path.join(dir, 'gates.json'), JSON.stringify({ round, mode: 'final', complete: !/gatepartial/.test(job.id), expected: ['S00', 'S01', 'L99'], strips: names.map((n) => ({ name: n, file: path.join(rv, `${n}.jpg`), faces: [] })) }));
    fs.writeFileSync(path.join(dir, 'request.json'), '{"beats": "the builder\'s claims"}');
    fs.writeFileSync(path.join(rv, 'REVIEW-INPUT.md'), '# Review input');
  };
  const fsx = make({ gateFn });
  assert.throws(() => fsx.create({ sentence: 'x', reviewer: 'gpt' }), /Unknown reviewer/);
  assert.throws(() => fsx.create({ sentence: 'x', model: 'opus', reviewer: 'opus' }), /different model/);
  const job = fsx.create({ sentence: 'fixme palm eyes', model: 'sonnet', reviewer: 'auto' });
  assert.equal(job.options.reviewer, 'opus');
  await until(() => state(fsx, job.id) === 'done');
  const [build, review, finish, recheck, last] = calls(job.id);
  assert.equal(calls(job.id).length, 5);
  assert.match(build.prompt, /Do NOT run to_draft\.py yet/); assert.match(build.prompt, /beats\.json/);
  assert.equal(review.argv[review.argv.indexOf('--model') + 1], 'opus');
  assert.equal(review.argv[review.argv.indexOf('--tools') + 1], 'Read,Write,Glob,Grep');
  assert.notEqual(review.argv[review.argv.indexOf('--session-id') + 1], build.argv[build.argv.indexOf('--session-id') + 1]);
  assert.match(review.prompt, /gates\/r1\/review\/REVIEW-INPUT\.md/); assert.match(review.prompt, /Nothing else in the job folder/); assert.doesNotMatch(review.prompt, /MAKING-OF|beats\.json|build_and_render/); assert.doesNotMatch(review.prompt, /open_0\.jpg/);
  // the fence refuses the builder's own account to a reviewer, and the builder's own fence is not blind
  const { decide, buildPolicy } = await import('../forgeShort/guard.js');
  const builderFence = JSON.parse(fs.readFileSync(path.join(fsx.queueDir, `${job.id}.policy.json`), 'utf8'));
  assert.equal(builderFence.reviewRead, null);
  assert.equal(decide({ tool_name: 'Read', tool_input: { file_path: path.join(jobsDir, job.id, 'MAKING-OF.md') } }, builderFence), null);
  // the real review allowlist: this round's evidence and the narration only; another round's folder, the frames and the scripts are refused
  const { reviewReadable } = await import('../forgeShort/cli.js');
  const jd = path.join(jobsDir, job.id);
  const asR2 = buildPolicy({ jobId: job.id, draftId: job.draftId, jobDir: jd, repoRoot: base, sessionId: 's', reviewRead: reviewReadable(2).map((f) => path.join(jd, f)), reviewWrite: path.join(jd, 'review', 'review-r2.json') });
  const read = (...f) => decide({ tool_name: 'Read', tool_input: { file_path: path.join(jd, ...f) } }, asR2);
  assert.equal(read('gates', 'r2', 'review', 'S01.jpg'), null); assert.equal(read('voice', 'timing.json'), null);
  for (const f of [['MAKING-OF.md'], ['gates', 'r2', 'request.json'], ['gates', 'r2', 'gate_a.log'], ['gates', 'r2', 'tmp', 'x.py'], ['gates', 'r2', 'gates.json'], ['gates', 'r1', 'review', 'S00.jpg'],
    ['review', 'review-r1.json'], ['frames', 'f_0001.jpg'], ['src', 'build_and_render.py'], ['beats.json'], ['test1', 'sheet_a.jpg']]) assert.match(read(...f), /not part of the review's evidence/);
  assert.match(decide({ tool_name: 'Grep', tool_input: { pattern: 'x', path: jd } }, asR2), /not part of the review's evidence/);
  // a link inside the reviewer's folder does not lead out of it: the fence decides on the real path
  fs.mkdirSync(path.join(jd, 'src'), { recursive: true }); fs.writeFileSync(path.join(jd, 'src', 'build_and_render.py'), '# the builder');
  fs.mkdirSync(path.join(jd, 'gates', 'r2', 'review'), { recursive: true }); fs.symlinkSync(path.join(jd, 'src'), path.join(jd, 'gates', 'r2', 'review', 'peek'), 'junction');
  assert.match(read('gates', 'r2', 'review', 'peek', 'build_and_render.py'), /not part of the review's evidence/);
  fs.rmdirSync(path.join(jd, 'gates', 'r2', 'review', 'peek')); // unlink the junction itself, never what it points to
  // a reviewer writes only its own round's verdict
  const write = (...f) => decide({ tool_name: 'Write', tool_input: { file_path: path.join(jd, ...f), content: '{}' } }, asR2);
  assert.equal(write('review', 'review-r2.json'), null); assert.match(write('review', 'review-r1.json'), /writes only its verdict file/); assert.match(write('beats.json'), /writes only its verdict file/);
  // round 1 asked for a fix: the builder fixes in its own session and stops; round 2 re-checks that second; the last finish drafts
  assert.equal(finish.argv[finish.argv.indexOf('--resume') + 1], build.argv[build.argv.indexOf('--session-id') + 1]);
  assert.equal(finish.argv[finish.argv.indexOf('--model') + 1], 'sonnet');
  assert.match(finish.prompt, /Verdict: fix/); assert.match(finish.prompt, /Move the camera closer in shot 1/); assert.match(finish.prompt, /STOP before to_draft\.py/);
  assert.doesNotMatch(finish.prompt, /9: x/); // a fix that names no change is dropped
  assert.match(recheck.prompt, /review round 2/); assert.match(recheck.prompt, /Re-check[\s\S]*At 0 to 1: The figure is small\./);
  assert.match(last.prompt, /Verdict: pass/); assert.match(last.prompt, /last review round/);
  assert.deepEqual(gated.filter((g) => g.id === job.id).map((g) => [g.round, g.recheck.length]), [[1, 0], [2, 1]]);
  assert.ok(fs.existsSync(path.join(jobsDir, job.id, 'review', 'review-r1.json')) && fs.existsSync(path.join(jobsDir, job.id, 'review', 'review-r2.json')));
  const done = fsx.get(job.id);
  assert.equal(done.review.verdict, 'pass'); assert.equal(done.review.round, 2); assert.equal(done.draftExists, true);
  assert.equal(fsx._jobs.get(job.id).reviews[0].fixes.length, 1);
  assert.equal(fs.readFileSync(path.join(jobsDir, job.id, 'fixed.txt'), 'utf8'), 'passed');
  // a pass changes nothing and still drafts; a reviewer that leaves no verdict does not stop the video
  const ok = fsx.create({ sentence: 'steel bones', reviewer: 'fable' });
  await until(() => state(fsx, ok.id) === 'done');
  assert.match(calls(ok.id)[2].prompt, /Verdict: pass/); assert.equal(fsx.get(ok.id).review.verdict, 'pass');
  // no verdict, a pass that describes no strip, a pass that only names the strips: asked once more, then the round is NOT reviewed (never a
  // pass), and the draft says so where the owner publishes it
  for (const [sentence, why] of [['noverdict magnet', /without a readable verdict/], ['blindpass sun', /without describing strips S00, S01, L99/], ['namesonly dust', /without describing strips S00, S01, L99/],
    ['judgeonly mist', /without describing strips S00, S01, L99/], ['fixnone sleet', /without a readable verdict/]]) {
    const j = fsx.create({ sentence, reviewer: 'auto' });
    await until(() => state(fsx, j.id) === 'done');
    assert.equal(calls(j.id).filter((c) => /as the REVIEWER/.test(c.prompt)).length, 2, sentence);
    const w = fsx.get(j.id).warnings.join(' ');
    assert.match(w, why); assert.match(w, /REVIEW ROUND 1 WAS NOT REVIEWED/); assert.equal(fsx.get(j.id).review.verdict, 'unreviewed');
    assert.match(calls(j.id).at(-1).prompt, /Review round 1 could not be done/);
    assert.match(JSON.parse(fs.readFileSync(path.join(draftsDir, `cb-${fsx._jobs.get(j.id).draftId}`, 'metadata.json'), 'utf8')).review_warning, /REVIEW ROUND 1 WAS NOT REVIEWED/);
  }
  assert.equal(JSON.parse(fs.readFileSync(path.join(draftsDir, `cb-${fsx._jobs.get(ok.id).draftId}`, 'metadata.json'), 'utf8')).review_warning, undefined); // a reviewed video: no note
  // round 2 writes no verdict, twice: round 1's file is never read again (no stale pass, no stale fix); round 2 is not reviewed
  const stale = fsx.create({ sentence: 'stale moon', reviewer: 'auto' });
  await until(() => state(fsx, stale.id) === 'done');
  assert.equal(fsx.get(stale.id).review.round, 2); assert.equal(fsx.get(stale.id).review.verdict, 'unreviewed'); assert.equal(fsx.get(stale.id).review.fixes.length, 0);
  assert.match(fsx.get(stale.id).warnings.join(' '), /REVIEW ROUND 2 WAS NOT REVIEWED: the reviewer ended without a readable verdict twice/);
  // a gate that fails once is tried again and the round counts as gated only then; one that always fails: the reviewer is told, the job warns
  const once = fsx.create({ sentence: 'gateonce rain', reviewer: 'auto' });
  await until(() => state(fsx, once.id) === 'done');
  assert.deepEqual(gated.filter((g) => g.id === once.id).map((g) => g.round), [1, 1]); assert.equal(fsx.get(once.id).review.verdict, 'pass');
  assert.match(calls(once.id)[1].prompt, /as the REVIEWER/);
  // a gate that always fails, one that leaves a planned strip without its image, and one whose own setup fails (a file where its folder
  // goes): each is tried twice, never more, and the round is then NOT reviewed, loudly; no reviewer is shown a half-made input
  for (const [sentence, why] of [['gatefail snow', /blender crashed/], ['gatepartial hail', /no complete review input/], ['gatesfile fog', /EEXIST|ENOTDIR|exists|not a directory/i]]) {
    const j = fsx.create({ sentence, reviewer: 'auto' });
    await until(() => state(fsx, j.id) === 'done');
    const w = fsx.get(j.id).warnings.join(' ');
    assert.match(w, /attempt 1 failed/); assert.match(w, why); assert.match(w, /REVIEW ROUND 1 WAS NOT REVIEWED/);
    assert.equal(fsx.get(j.id).review.verdict, 'unreviewed'); assert.equal(fsx._jobs.get(j.id).gateTries[1], 2);
    assert.equal(calls(j.id).filter((c) => /as the REVIEWER/.test(c.prompt)).length, 0); assert.match(calls(j.id)[1].prompt, /Review round 1 could not be done/);
    assert.equal(gated.filter((g) => g.id === j.id).length, /gatesfile/.test(sentence) ? 0 : 2);
  }
  // a verdict written before the usage limit is not read after the resume: the resumed attempt wrote none, so there is no fix
  const capped = fsx.create({ sentence: 'rcap wind', reviewer: 'auto' });
  await until(() => state(fsx, capped.id) === 'stopped');
  assert.ok(fs.existsSync(path.join(jobsDir, capped.id, 'review', 'review-r1.json')));
  fsx.resume(capped.id);
  await until(() => state(fsx, capped.id) === 'done');
  assert.equal(fsx._jobs.get(capped.id).reviews[0].fixes.length, 0); assert.equal(fsx._jobs.get(capped.id).reviews[0].verdict, 'unreviewed');
  assert.match(fsx.get(capped.id).warnings.join(' '), /REVIEW ROUND 1 WAS NOT REVIEWED/);
  // a builder that drafts anyway is not reviewed, and the job says so; without a reviewer nothing changes
  const eager = fsx.create({ sentence: 'eager one', reviewer: 'auto' });
  await until(() => state(fsx, eager.id) === 'done');
  assert.equal(calls(eager.id).length, 1); assert.match(fsx.get(eager.id).warnings.join(' '), /not reviewed/);
  const plain = fsx.create({ sentence: 'plain one' });
  await until(() => state(fsx, plain.id) === 'done');
  assert.equal(calls(plain.id).length, 1); assert.doesNotMatch(calls(plain.id)[0].prompt, /Do NOT run to_draft/);
});

test('a gate that runs too long is stopped and waited for before anything else uses the slot; the retry then gates the round', async () => {
  const log = [];
  const gateFn = (job, { jobDir, round, signal, onPid }) => new Promise((resolve, reject) => {
    const n = log.filter((l) => l[0] === 'start').length + 1;
    log.push(['start', n, Date.now()]); onPid(process.pid);
    if (n > 1) { writeGates(jobDir, round); return resolve(); }
    // the first attempt hangs; on the abort its process takes a moment to die (as a killed Blender does)
    signal.addEventListener('abort', () => setTimeout(() => { log.push(['settled', n, Date.now()]); reject(signal.reason); }, 120));
  });
  const fsx = make({ gateFn, gateMs: 60 });
  const job = fsx.create({ sentence: 'hang once', reviewer: 'auto' });
  await until(() => state(fsx, job.id) === 'done');
  const [first, settled, second] = log;
  assert.deepEqual([first[0], settled[0], second[0]], ['start', 'settled', 'start']);
  assert.ok(second[2] >= settled[2]);                                  // never two gate processes for one job, never a freed slot under a live one
  assert.match(fsx.get(job.id).warnings.join(' '), /attempt 1 failed \(took longer than/);
  assert.equal(fsx.get(job.id).review.verdict, 'pass'); assert.equal(fsx._jobs.get(job.id).pid, undefined);
});

test('a gate whose process cannot be stopped fails its job with a clear error, and no other job starts until that process has ended', async () => {
  const { listProcesses } = await import('../forgeShort/guard.js');
  const { line } = await import('../forgeShort/card.js');
  // two survivors (python died, Blender did not, say): the first ends early, the second lives on; the hold follows the one still running
  const kids = [0, 1].map(() => spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' }));
  const started = new Map(listProcesses().map((r) => [r[0], r[3]]));
  const gateFn = (job, { signal }) => new Promise((resolve, reject) => {
    // "reuse": a third entry names a live process with another start time, as a number Windows gave again would: it holds nothing
    const pids = [...kids.map((k) => ({ pid: k.pid, started: started.get(k.pid) })), { pid: process.pid, started: 1 }];
    signal.addEventListener('abort', () => reject(Object.assign(new Error(`processes ${pids.map((p) => p.pid).join(', ')} of the review gate were still running 30 s after it was stopped`), { stuckPids: pids })));
  });
  const fsx = make({ gateFn, gateMs: 60 });
  const stuck = fsx.create({ sentence: 'stuck gate', reviewer: 'auto' });
  const next = fsx.create({ sentence: 'after the stuck one' });
  const holding = () => line(fsx.queueDir).some((e) => e.owner === `gate-hold-${stuck.id}`);
  try {
    await until(() => state(fsx, stuck.id) === 'failed');
    assert.match(fsx.get(stuck.id).error, /could not be stopped: processes \d+, \d+, \d+ of the review gate were still running/); assert.match(fsx.get(stuck.id).error, /No video starts until/);
    assert.ok(holding());                                                 // held in the card's own line: no running video gets a turn either
    kids[0].kill(); await until(() => !alive(kids[0].pid));
    await new Promise((r) => setTimeout(r, 6000));                         // past the 5 s process snapshot
    assert.equal(state(fsx, next.id), 'queued'); assert.ok(holding());   // one survivor still runs: still held, with no time limit
  } finally { for (const k of kids) k.kill(); }
  await until(() => state(fsx, next.id) === 'done', 30000);              // the last one ended (the reused number never counted): the line goes on
  assert.equal(holding(), false); assert.equal(fsx._jobs.get(stuck.id).stray, undefined);
});

test('a stopped gate whose child survives: no other video card.js waiter gets the card at any moment, until that child has ended', async () => {
  const { listProcesses } = await import('../forgeShort/guard.js');
  const { join: joinLine, line, waitTurn, leave } = await import('../forgeShort/card.js');
  const live = () => spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' });
  const wrapper = live(); const blender = live(); // the gate's card.js wrapper (its place in the line) and a Blender that outlives the stop
  const started = new Map(listProcesses().map((r) => [r[0], r[3]]));
  let fsx = null;
  const gateFn = (job, { signal }) => new Promise((resolve, reject) => {
    joinLine(fsx.queueDir, job.id, { pid: wrapper.pid });               // the wrapper's turn on the card
    signal.addEventListener('abort', () => {
      wrapper.kill();                                                    // the stop kills the wrapper at once: its place in the line goes
      setTimeout(() => reject(Object.assign(new Error(`process ${blender.pid} of the review gate was still running after it was stopped`), { stuckPids: [{ pid: blender.pid, started: started.get(blender.pid) }] })), 400);
    });
  });
  fsx = make({ gateFn, gateMs: 150 });
  fs.mkdirSync(path.join(fsx.queueDir, '_card'), { recursive: true });
  assert.deepEqual(line(fsx.queueDir).filter((e) => /^gate-hold-/.test(e.owner)), []); // every gate that ended (passed, failed, timed out) left the card free
  let granted = null; let other = null; let stuck = null;
  try {
    stuck = fsx.create({ sentence: 'gate with a survivor', reviewer: 'auto' });
    await until(() => line(fsx.queueDir).some((e) => e.owner === stuck.id));
    // another video asks for the card the whole time (as card.js does), polling every 10 ms
    other = waitTurn(fsx.queueDir, 'fs-other-video', { waitMs: 60000, wait: () => new Promise((r) => { setTimeout(r, 10); }) }).then((t) => { granted = Date.now(); return t; });
    await until(() => state(fsx, stuck.id) === 'failed');
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(granted, null);                                         // not in the gap between the wrapper's end and the hold
    assert.ok(line(fsx.queueDir).some((e) => e.owner === `gate-hold-${stuck.id}`));
  } finally { blender.kill(); wrapper.kill(); }
  const died = Date.now();
  const turn = await other;
  assert.ok(turn.name && granted >= died);                               // the card is given only once the survivor has ended
  leave(fsx.queueDir, turn.name);
  await stopped(fsx);
});

test('card.js runs its command with Git Bash, never whatever "bash" PATH finds first', async () => {
  const { gitBash } = await import('../forgeShort/card.js');
  assert.equal(gitBash({}, { platform: 'win32', exists: () => false }), null);
  assert.equal(gitBash({ CLAUDE_CODE_GIT_BASH_PATH: 'D:/Git/bin/bash.exe' }, { platform: 'win32', exists: (p) => p === 'D:/Git/bin/bash.exe' }), 'D:/Git/bin/bash.exe');
  assert.match(gitBash({ ProgramFiles: 'C:/PF' }, { platform: 'win32', exists: (p) => /PF/.test(p) }), /PF[\\/]Git[\\/]bin[\\/]bash\.exe$/);
  assert.equal(gitBash({}, { platform: 'linux' }), 'bash');
});

test('two real gate wrappers take turns on the card, and a stopped one is waited for until its whole process tree has ended', async () => {
  const { runGates } = await import('../forgeShort/jobs.js');
  const q = fs.mkdtempSync(path.join(base, 'cardq-')); fs.mkdirSync(path.join(q, '_card'));
  const log = path.join(q, 'log.txt');
  // stands in for python + gates.py: notes when it runs (the gate's real command line, through card.js and bash, with the script's path first)
  const fake = path.join(q, 'fakegate.mjs').split(path.sep).join('/');
  fs.writeFileSync(fake, `import fs from 'node:fs'; const id = process.argv[3]; fs.appendFileSync(${JSON.stringify(log)}, 'start ' + id + ' ' + Date.now() + '\\n');
setTimeout(() => { fs.appendFileSync(${JSON.stringify(log)}, 'end ' + id + ' ' + Date.now() + '\\n'); process.exit(0); }, Number(process.env.FAKE_GATE_MS || 800));`);
  const run = runGates({ root: base, queueDir: q, python: `node ${fake}`, retryMs: 200 });
  const jobs = ['fs-a', 'fs-b'];
  for (const id of [...jobs, 'fs-c', 'fs-d']) fs.mkdirSync(path.join(q, id));
  await Promise.all(jobs.map((id) => run({ id }, { jobDir: path.join(q, id), round: 1 })));
  const rows = fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => l.split(' ')).map(([what, dir, t]) => [what, path.basename(dir), t]);
  assert.equal(rows.length, 4);
  assert.equal(rows[0][1], rows[1][1]); assert.equal(rows[0][0], 'start'); assert.equal(rows[1][0], 'end'); // one at a time: start, end, start, end
  assert.ok(Number(rows[2][2]) >= Number(rows[1][2]));
  // stopped while it runs: the answer comes only when every process of its tree is gone
  process.env.FAKE_GATE_MS = '60000';
  const ac = new AbortController(); let pid = null;
  const p = run({ id: 'fs-c' }, { jobDir: path.join(q, 'fs-c'), round: 1, signal: ac.signal, onPid: (x) => { pid = x; } });
  await until(() => fs.existsSync(log) && /start \S*fs-c /.test(fs.readFileSync(log, 'utf8')));
  ac.abort(new Error('took longer than 1 minutes'));
  await assert.rejects(p, /stopped/);
  delete process.env.FAKE_GATE_MS;
  assert.equal(alive(pid), false); assert.doesNotMatch(fs.readFileSync(log, 'utf8'), /end \S*fs-c /);
  // a tree that will not die within the wait is named, so the dashboard can hold the card for it
  const ac2 = new AbortController();
  const p2 = runGates({ root: base, queueDir: q, python: `node ${fake}`, stopWaitMs: 300, kill: () => {}, treeOf: (x) => [{ pid: x, started: null }] })({ id: 'fs-d' }, { jobDir: path.join(q, 'fs-d'), round: 1, signal: ac2.signal, onPid: (x) => { pid = x; } });
  process.env.FAKE_GATE_MS = '60000';
  await until(() => Number.isInteger(pid) && /start \S*fs-d /.test(fs.readFileSync(log, 'utf8')));
  ac2.abort(new Error('stopped'));
  const e = await p2.then(() => null, (x) => x);
  delete process.env.FAKE_GATE_MS;
  assert.deepEqual(e.stuckPids, [{ pid, started: null }]); assert.match(e.message, /still running 0 s after it was stopped/);
  process.kill(pid); await until(() => !alive(pid));
});

test('the trending scan runs once before the planner, holds the one running slot, and a failure only leaves a warning', async () => {
  let scans = 0;
  const fsx = make({ trendingFn: async (channel) => { scans += 1; await new Promise((r) => setTimeout(r, 80)); if (channel === 'ch2') throw new Error('quota'); return { scanned_at: 'now', videos: [{ title: 'What if you grew', views_per_day: 9 }], errors: [] }; } });
  const a = fsx.create({ sentence: 'bees plan', thinker: 'opus' });
  const b = fsx.create({ sentence: 'second', thinker: 'opus', channel: 'ch2' });
  assert.equal(a.state, 'running'); assert.equal(b.state, 'queued');
  assert.match(fsx.get(a.id).stage.label, /trending/);
  await until(() => state(fsx, a.id) === 'done' && state(fsx, b.id) === 'done');
  assert.equal(scans, 2);
  assert.match(calls(a.id)[0].prompt, /plan\/trending\.json/); assert.doesNotMatch(calls(a.id)[0].prompt, /proven-questions/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(jobsDir, a.id, 'plan/trending.json'), 'utf8')).videos.length, 1);
  assert.doesNotMatch(calls(b.id)[0].prompt, /plan\/trending\.json/); assert.match(fsx.get(b.id).warnings.join(' '), /Trending scan failed \(quota\)/);
  // a job without a planner is not scanned for; cancelling during the scan cancels the job and lets the next one start
  const c = fsx.create({ sentence: 'no planner' });
  await until(() => state(fsx, c.id) === 'done');
  assert.equal(scans, 2);
  const d = fsx.create({ sentence: 'to cancel', thinker: 'opus' }); const e = fsx.create({ sentence: 'after it' });
  fsx.cancel(d.id);
  await until(() => state(fsx, d.id) === 'cancelled' && state(fsx, e.id) === 'done');
  assert.equal(fs.existsSync(path.join(jobsDir, d.id, 'stub-calls.jsonl')), false);
  // a scan that never answers: its own clock ends it and the planner starts; a cancel during it frees the slot at once and stops the request
  let aborted = 0;
  const hang = make({ scanMs: 150, trendingFn: (channel, { signal }) => new Promise(() => { signal.addEventListener('abort', () => { aborted += 1; }); }) });
  const slow = hang.create({ sentence: 'bees plan hang', thinker: 'opus' });
  await until(() => state(hang, slow.id) === 'done');
  assert.match(hang.get(slow.id).warnings.join(' '), /took too long/); assert.equal(aborted, 1);
  const never = make({ scanMs: 60000, trendingFn: (channel, { signal }) => new Promise(() => { signal.addEventListener('abort', () => { aborted += 1; }); }) });
  const stuck = never.create({ sentence: 'stuck scan', thinker: 'opus' }); const waiting = never.create({ sentence: 'waits behind it' });
  await new Promise((r) => setTimeout(r, 20)); // the request is out
  assert.equal(never.cancel(stuck.id).state, 'cancelled'); assert.equal(aborted, 2);
  assert.equal(state(never, waiting.id), 'running');
  await until(() => state(never, waiting.id) === 'done');
});

test('trending: only Shorts of the last two weeks, fastest first, never our own channel; settings are checked', async () => {
  const { rank, scanTrending, validateTrending, secondsOf } = await import('../forgeShort/trending.js');
  const now = Date.parse('2026-12-01T12:00:00Z');
  const v = (id, days, views, dur = 'PT30S', ch = 'UCother') => ({ id, snippet: { title: `t ${id}\u0007`, channelTitle: 'C', channelId: ch, publishedAt: new Date(now - days * 86400000).toISOString() }, contentDetails: { duration: dur }, statistics: { viewCount: String(views) }, found_by: 'x' });
  const out = rank([v('a', 2, 1000), v('b', 1, 9000), v('old', 20, 1e9), v('long', 1, 1e9, 'PT5M'), v('mine', 1, 1e9, 'PT30S', 'UCme'), v('a', 2, 1000)], { now, ownChannelId: 'UCme' });
  assert.deepEqual(out.map((x) => x.url.split('/').pop()), ['b', 'a']); assert.equal(out[0].views_per_day, 9000); assert.equal(out[1].title, 't a');
  assert.equal(secondsOf('PT1M5S'), 65);
  assert.deepEqual(validateTrending({ channels: ['@zackdfilms'], queries: [' what if you '] }), { channels: ['@zackdfilms'], queries: ['what if you'] });
  assert.throws(() => validateTrending({ channels: ['https://youtube.com/x'] }), /handle/); assert.throws(() => validateTrending({ other: 1 }), /unknown field/);
  // one failing part is reported and the rest is kept; the sign-in goes in a header, never in the address
  const seen = [];
  const fetchFn = async (url, opt) => {
    seen.push([url, opt.headers.Authorization]);
    const u = new URL(url); const part = u.pathname.split('/').pop();
    const body = part === 'channels' ? (u.searchParams.get('forHandle') === '@gone' ? { items: [] } : { items: [{ contentDetails: { relatedPlaylists: { uploads: 'UU1' } } }] })
      : part === 'playlistItems' ? { items: [{ contentDetails: { videoId: 'a' } }] } : part === 'search' ? { items: [{ id: { videoId: 'b' } }] } : { items: [v('a', 2, 1000), v('b', 1, 9000)] };
    return { ok: true, status: 200, json: async () => body };
  };
  const res = await scanTrending({ settings: { channels: ['@ok', '@gone'], queries: ['what if'] }, auth: { bearer: 'TOKEN' }, fetchFn, now });
  assert.equal(res.videos.length, 2); assert.match(res.errors.join(' '), /@gone/);
  assert.ok(seen.every(([url, h]) => !url.includes('TOKEN') && h === 'Bearer TOKEN'));
  await assert.rejects(() => scanTrending({ settings: {}, auth: { bearer: 'T' }, fetchFn, now }), /follows no channels/);
});

// "Redo the voice" (owner, 2026-12-02). Real damage guarded: a video that is already on YouTube is never touched, a draft is only changed after the
// tool ended well, and the voice job holds the one running slot (the voice needs the card a video job is using).
test('redo the voice: refuses a draft on YouTube or without its job folder; the draft is changed only after the tool ends well', async () => {
  const mk = (id, meta) => { fs.mkdirSync(path.join(draftsDir, `cb-${id}`), { recursive: true }); fs.writeFileSync(path.join(draftsDir, `cb-${id}`, 'metadata.json'), JSON.stringify({ channel_id: 'default', ...meta })); };
  const source = (id, name, full = true) => {
    const dir = path.join(jobsDir, name);
    for (const f of full ? ['final.mp4', 'voice/voiceover.wav', 'voice/timing.json', 'voice/request.json', 'audio/mix.wav', 'src/audio.py'] : ['final.mp4']) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), 'x'); }
    fs.mkdirSync(path.join(jobsDir, id), { recursive: true }); fs.writeFileSync(path.join(jobsDir, id, 'import.json'), JSON.stringify({ id, source: dir }));
    return dir;
  };
  mk('hm-0101-live', { youtube: { video_id: 'abc' } }); source('hm-0101-live', 'fs-0101-live');
  mk('hm-0101-bare', {}); source('hm-0101-bare', 'fs-0101-bare', false);
  mk('hm-0101-good', {}); const good = source('hm-0101-good', 'fs-0101-good');
  mk('hm-0101-bad', {}); source('hm-0101-bad', 'fs-0101-bad');
  mk('hm-0101-away', {}); fs.mkdirSync(path.join(jobsDir, 'hm-0101-away'), { recursive: true }); fs.writeFileSync(path.join(jobsDir, 'hm-0101-away', 'import.json'), JSON.stringify({ source: base }));
  mk('hm-0101-cut', { upload_attempt: { at: 1 } }); source('hm-0101-cut', 'fs-0101-cut');
  mk('hm-0101-late', {}); source('hm-0101-late', 'fs-0101-late');
  const applied = []; const stopped = [];
  const q = make({
    applyRevoice: (a) => applied.push(a), stopRevoiceTake: async (src) => { stopped.push(path.basename(src)); },
    revoiceCommand: (src, voice) => ({ bin: process.execPath, args: ['-e', src.endsWith('bad') ? 'console.log("the take failed"); process.exit(1)' : `setTimeout(() => console.log(JSON.stringify({ ok: true, voice: ${JSON.stringify(voice)}, factors: [1.2], warnings: ["sentence 1 was sped up by 20%"] })), 150)`] }),
  });
  assert.throws(() => q.revoice({ draft: 'cb-hm-0101-live', voice: 'woman' }), (e) => e.status === 409 && /YouTube/.test(e.message));
  assert.throws(() => q.revoice({ draft: 'cb-hm-0101-cut', voice: 'woman' }), (e) => e.status === 409 && /YouTube/.test(e.message)); // an upload that was cut off
  assert.throws(() => q.revoice({ draft: 'cb-hm-0101-bare', voice: 'woman' }), (e) => e.status === 409);
  assert.throws(() => q.revoice({ draft: 'cb-hm-0101-away', voice: 'woman' }), (e) => e.status === 409); // a source outside the jobs folder
  assert.throws(() => q.revoice({ draft: 'cb-hm-0101-good', voice: 'nobody' }), (e) => e.status === 400);
  assert.throws(() => q.revoice({ draft: '../x', voice: 'woman' }), (e) => e.status === 400);
  const job = q.revoice({ draft: 'cb-hm-0101-good', voice: 'woman' });
  assert.equal(job.kind, 'revoice'); assert.equal(job.state, 'running');
  assert.throws(() => q.revoice({ draft: 'cb-hm-0101-good', voice: 'woman' }), (e) => e.status === 409); // one voice job per video
  const behind = q.revoice({ draft: 'cb-hm-0101-bad', voice: 'woman' });
  assert.equal(behind.state, 'queued'); assert.equal(applied.length, 0); // the slot is held; nothing in the library has changed yet
  await until(() => state(q, job.id) === 'done');
  assert.deepEqual(applied.map((a) => [a.draftId, a.source, a.voice]), [['hm-0101-good', good, 'woman']]);
  assert.match(q.get(job.id).warnings.join(' '), /sped up by 20%/);
  await until(() => state(q, behind.id) === 'failed');
  assert.equal(applied.length, 1); assert.match(q.get(behind.id).error, /the take failed/);
  // published while the voice job ran: the draft is not changed
  const late = q.revoice({ draft: 'cb-hm-0101-late', voice: 'woman' });
  mk('hm-0101-late', { youtube: { video_id: 'now-live' } });
  await until(() => state(q, late.id) === 'failed');
  assert.equal(applied.length, 1); assert.match(q.get(late.id).error, /YouTube/);
  // cancelled while running: the take inside the container is ended before the next job may start
  mk('hm-0101-good', {});
  const again = q.revoice({ draft: 'cb-hm-0101-good', voice: 'woman' });
  q.cancel(again.id);
  await until(() => state(q, again.id) === 'cancelled' && stopped.includes('fs-0101-good'));
});

test('redo the voice: the draft gets all three files or stays as it was', async () => {
  const { applyRevoiceToDraft } = await import('../forgeShort/revoice.js');
  const folder = path.join(draftsDir, 'cb-hm-0102-atom'); const src = path.join(jobsDir, 'fs-0102-atom');
  fs.mkdirSync(folder, { recursive: true }); fs.mkdirSync(path.join(src, 'audio'), { recursive: true });
  const old = { 'metadata.json': '{"a":1}', 'video.mp4': 'old video', 'audio.wav': 'old audio', 'report.json': '{"narrator_voice":"first"}' };
  for (const [n, t] of Object.entries(old)) fs.writeFileSync(path.join(folder, n), t);
  fs.writeFileSync(path.join(src, 'final.mp4'), 'new video'); fs.writeFileSync(path.join(src, 'audio/mix.wav'), 'new audio');
  const names = { video: 'video.mp4', audio: 'audio.wav', report: 'report.json' };
  const revise = (failAt) => (draft, role, bytes) => { if (role === failAt) throw new Error('refused'); fs.writeFileSync(path.join(draft.folder, names[role]), bytes); return { meta: draft.meta }; };
  await assert.rejects(() => applyRevoiceToDraft({ draftsDir, draftId: 'hm-0102-atom', source: src, voice: 'woman', revise: revise('report') }), /refused/);
  for (const [n, t] of Object.entries(old)) assert.equal(fs.readFileSync(path.join(folder, n), 'utf8'), t);
  // the bug of 2026-12-02: the video was open in the page's player, the replace gave EPERM, and the job failed. Now it waits for the file,
  // and a file that never comes free ends with a plain sentence and an untouched draft.
  const held = (free) => { let n = 0; return (draft, role, bytes) => { if (role === 'video' && (n += 1) <= free) throw Object.assign(new Error('x'), { code: 'EPERM' }); return revise(null)(draft, role, bytes); }; };
  await assert.rejects(() => applyRevoiceToDraft({ draftsDir, draftId: 'hm-0102-atom', source: src, voice: 'woman', revise: held(1e9), waitMs: 60, stepMs: 10 }), /open in a player/);
  for (const [n, t] of Object.entries(old)) assert.equal(fs.readFileSync(path.join(folder, n), 'utf8'), t);
  assert.deepEqual(fs.readdirSync(folder).filter((n) => n.includes('.tmp')), []);
  await applyRevoiceToDraft({ draftsDir, draftId: 'hm-0102-atom', source: src, voice: 'woman', revise: held(3), waitMs: 2000, stepMs: 10 });
  assert.equal(fs.readFileSync(path.join(folder, 'video.mp4'), 'utf8'), 'new video');
  // published while it waited for the file: nothing of the draft is changed, and its YouTube record is not written over
  for (const [n, t] of Object.entries(old)) fs.writeFileSync(path.join(folder, n), t);
  const publishedMeanwhile = (draft, role, bytes) => { fs.writeFileSync(path.join(folder, 'metadata.json'), '{"a":1,"youtube":{"video_id":"live"}}'); throw Object.assign(new Error('x'), { code: 'EPERM' }); };
  await assert.rejects(() => applyRevoiceToDraft({ draftsDir, draftId: 'hm-0102-atom', source: src, voice: 'woman', revise: publishedMeanwhile, waitMs: 500, stepMs: 10 }), /YouTube/);
  assert.equal(fs.readFileSync(path.join(folder, 'video.mp4'), 'utf8'), 'old video');
  assert.equal(JSON.parse(fs.readFileSync(path.join(folder, 'metadata.json'), 'utf8')).youtube.video_id, 'live');
  // Cancel during the wait
  for (const [n, t] of Object.entries(old)) fs.writeFileSync(path.join(folder, n), t);
  await assert.rejects(() => applyRevoiceToDraft({ draftsDir, draftId: 'hm-0102-atom', source: src, voice: 'woman', revise: held(1e9), waitMs: 5000, stepMs: 10, stopped: (() => { let n = 0; return () => (n += 1) > 3; })() }), /cancelled/);
  assert.equal(fs.readFileSync(path.join(folder, 'video.mp4'), 'utf8'), 'old video');
  for (const [n, t] of Object.entries(old)) fs.writeFileSync(path.join(folder, n), t);
  await applyRevoiceToDraft({ draftsDir, draftId: 'hm-0102-atom', source: src, voice: 'woman', revise: revise(null) });
  assert.equal(fs.readFileSync(path.join(folder, 'video.mp4'), 'utf8'), 'new video');
  assert.equal(JSON.parse(fs.readFileSync(path.join(folder, 'report.json'), 'utf8')).narrator_voice, 'woman');
});

// Plan ahead (owner, 2026-12-10): the next job's planner runs while the current job builds. Real damage guarded: two builders (Blender, the voice,
// the card) never run at once; only one planner runs ahead, only for the first queued job with a planner; cancel and the kill switch reach it;
// a usage limit met ahead does not stop the waiting jobs; after a restart nothing starts beside a session that is still alive.
const { PLAN_TOOLS } = await import('../forgeShort/cli.js');
const holdDir = fs.mkdtempSync(path.join(base, 'hold-'));
const hold = (what, sentence) => fs.writeFileSync(path.join(holdDir, `${what}-${sentence}`), '');
const release = (what, sentence) => fs.rmSync(path.join(holdDir, `${what}-${sentence}`), { force: true });
// A queue whose CLI children are written down by the parent the moment it starts them: a "heavy" one is any session that is not a planner
// (builder, reviewer, finish). `n(id)` is how many sessions that job has had; `wait` fails at once when two heavy ones ran together.
// When the test ends, whatever still runs is stopped and every hold is lifted, so a failed test cannot leave a child waiting.
const fenced = (t, extra = {}) => {
  const live = new Map(); const seen = { heavy: 0, all: 0, voiceBeside: false }; const started = []; const voices = new Set();
  const fsx = make({
    envFor: (o) => ({ ...cliEnv(o), FAKE_STEP_MS: '30', FORGEAI_DRAFTS_DIR: draftsDir, FAKE_HOLD_DIR: holdDir }),
    spawnImpl: (bin, args, opts) => {
      const child = spawn(bin, args, opts);
      const heavy = args[args.indexOf('--tools') + 1] !== PLAN_TOOLS.join(',');
      const voice = !args.includes('--tools'); // a voice job runs its tool, not the CLI
      if (live.size && (voice || [...live.keys()].some((c) => voices.has(c)))) seen.voiceBeside = true;
      if (voice) voices.add(child);
      live.set(child, heavy); started.push({ id: path.basename(opts.cwd), heavy, pid: child.pid });
      seen.heavy = Math.max(seen.heavy, [...live.values()].filter(Boolean).length); seen.all = Math.max(seen.all, live.size);
      child.on('close', () => live.delete(child));
      return child;
    },
    ...extra,
  });
  t.after(async () => { for (const f of fs.readdirSync(holdDir)) fs.rmSync(path.join(holdDir, f), { force: true }); await stopped(fsx); });
  const of = (id) => started.filter((s) => s.id === id);
  const wait = (fn) => until(() => {
    assert.ok(seen.heavy <= (extra.twoAtOnce ? 2 : 1), 'too many builders ran at once'); assert.ok(seen.all <= 2, 'three sessions ran at once');
    assert.ok(!seen.voiceBeside, 'a voice job ran beside another session'); return fn();
  });
  return { fsx, seen, of, n: (id) => of(id).length, wait };
};
const raw = (fsx, id) => fsx._jobs.get(id);

test('plan ahead: the next planner runs while the current job builds; it goes back to its place; its builder waits for the current job', async (t) => {
  const { fsx, seen, n, wait } = fenced(t);
  hold('build', 'pa first'); hold('plan', 'pa second');
  const a = fsx.create({ sentence: 'pa first' });
  const b = fsx.create({ sentence: 'pa second', thinker: 'opus', length: 'auto' });
  const c = fsx.create({ sentence: 'pa third', thinker: 'opus' });
  assert.equal(state(fsx, a.id), 'running'); assert.equal(state(fsx, b.id), 'running'); assert.equal(n(b.id), 1); // started the moment it was queued
  assert.match(fsx.get(b.id).stage.label, /^planning ahead: topic, length and script \(opus\)/);
  assert.deepEqual(fsx.list().slice(0, 2).map((j) => j.id), [a.id, b.id]); // the current job is listed first
  raw(fsx, a.id).createdAt = raw(fsx, b.id).createdAt + 5; // the clock went back: the order on the page is the slot, not the time
  assert.deepEqual(fsx.list().slice(0, 2).map((j) => j.id), [a.id, b.id]);
  assert.equal(fsx.isBusy(), true);
  release('plan', 'pa second');
  await wait(() => state(fsx, b.id) === 'queued' && raw(fsx, b.id).planDone);
  assert.equal(raw(fsx, b.id).phase, 'build'); assert.equal(fsx.get(b.id).queuePosition, 1);
  assert.equal(n(c.id), 0, 'only the first queued job is planned ahead');
  assert.equal(state(fsx, a.id), 'running'); assert.equal(n(b.id), 1, 'the builder waits for the current job');
  release('build', 'pa first');
  await wait(() => state(fsx, c.id) === 'done');
  assert.equal(state(fsx, a.id), 'done'); assert.equal(state(fsx, b.id), 'done');
  const [plan, build] = calls(b.id);
  assert.equal(calls(b.id).length, 2); assert.equal(plan.argv[plan.argv.indexOf('--model') + 1], 'opus'); assert.match(build.prompt, /plan\/PLAN\.md/);
  assert.equal(raw(fsx, b.id).options.length, 60); // the plan made ahead is used
  assert.equal(seen.heavy, 1, 'never two builders at once'); assert.equal(seen.all, 2);
});

test('plan ahead: when the current job ends first, the planner keeps running as the current job; a job without a planner is never started ahead', async (t) => {
  const { fsx, seen, n, wait } = fenced(t);
  hold('build', 'pb first'); hold('plan', 'pb second');
  const a = fsx.create({ sentence: 'pb first' });
  const b = fsx.create({ sentence: 'pb second', thinker: 'opus' });
  assert.equal(state(fsx, b.id), 'running');
  release('build', 'pb first');
  await wait(() => state(fsx, a.id) === 'done');
  assert.equal(state(fsx, b.id), 'running'); assert.equal(n(b.id), 1, 'not killed and started again');
  assert.match(fsx.get(b.id).stage.label, /^planning: /);
  hold('build', 'pb third'); const c = fsx.create({ sentence: 'pb third' }); // no planner: waits even while only a planner runs
  assert.equal(state(fsx, c.id), 'queued'); assert.equal(n(c.id), 0);
  release('plan', 'pb second');
  await wait(() => state(fsx, b.id) === 'done' && state(fsx, c.id) === 'running');
  const d = fsx.create({ sentence: 'pb fourth' }); // no planner, behind a builder: not touched
  assert.equal(state(fsx, d.id), 'queued'); assert.equal(n(d.id), 0);
  release('build', 'pb third');
  await wait(() => state(fsx, d.id) === 'done');
  assert.equal(n(b.id), 2); assert.equal(seen.heavy, 1);
});

test('plan ahead: cancel of the job planned ahead and stopAll end its session and leave the right jobs alone; a cancelled job in front frees the slot; switched off, one at a time', async (t) => {
  const { fsx, of, n, wait } = fenced(t);
  hold('build', 'pc first'); hold('plan', 'pc second'); hold('plan', 'pc third');
  const a = fsx.create({ sentence: 'pc first' });
  const b = fsx.create({ sentence: 'pc second', thinker: 'opus' });
  assert.equal(state(fsx, b.id), 'running');
  const bPid = of(b.id)[0].pid;
  fsx.cancel(b.id);
  await wait(() => state(fsx, b.id) === 'cancelled' && !alive(bPid));
  assert.equal(state(fsx, a.id), 'running');
  const front = fsx.create({ sentence: 'pc in front' }); // no planner: while it waits in front, nothing behind it is planned ahead
  const c = fsx.create({ sentence: 'pc third', thinker: 'opus' });
  assert.equal(state(fsx, c.id), 'queued'); assert.equal(n(c.id), 0);
  fsx.cancel(front.id);
  assert.equal(state(fsx, c.id), 'running'); assert.equal(n(c.id), 1); // the cancel itself starts it, not the current job's next step
  const cPid = of(c.id)[0].pid; const aPid = of(a.id)[0].pid;
  assert.equal(fsx.isBusy(), true);
  fsx.stopAll('kill switch test');
  await wait(() => state(fsx, a.id) === 'cancelled' && state(fsx, c.id) === 'cancelled' && !alive(aPid) && !alive(cPid));
  assert.equal(fsx.isBusy(), false);

  const off = fenced(t, { planAhead: false });
  hold('build', 'pd first');
  const x = off.fsx.create({ sentence: 'pd first' });
  const y = off.fsx.create({ sentence: 'pd second', thinker: 'opus' });
  assert.equal(state(off.fsx, x.id), 'running'); assert.equal(state(off.fsx, y.id), 'queued'); assert.equal(off.n(y.id), 0);
  release('build', 'pd first');
  await off.wait(() => state(off.fsx, y.id) === 'done');
  assert.equal(off.seen.all, 1, 'with the setting off only one session ever runs');
});

test('plan ahead: the usage limit met by the planner that runs ahead does not stop the waiting jobs; that job is planned again in its turn', async (t) => {
  const { fsx, seen, n, wait } = fenced(t);
  hold('build', 'pe first');
  const a = fsx.create({ sentence: 'pe first' });
  const b = fsx.create({ sentence: 'pe quota second', thinker: 'opus' });
  const c = fsx.create({ sentence: 'pe third', thinker: 'opus' });
  await wait(() => state(fsx, b.id) === 'queued' && raw(fsx, b.id).warnings?.length);
  assert.match(raw(fsx, b.id).warnings[0], /Planning ahead did not finish \(the usage limit, resets 9pm/); assert.equal(raw(fsx, b.id).phase, 'plan');
  assert.equal(fsx.get(b.id).queuePosition, 1); assert.equal(fsx.get(b.id).stopped, null);
  assert.equal(n(c.id), 0, 'no other planner is started ahead'); assert.equal(state(fsx, c.id), 'queued'); assert.equal(state(fsx, a.id), 'running');
  release('build', 'pe first');
  await wait(() => state(fsx, c.id) === 'done');
  assert.equal(state(fsx, a.id), 'done'); assert.equal(state(fsx, b.id), 'done');
  const [first, second] = calls(b.id); // the same planner session goes on when its turn comes
  assert.equal(second.argv[second.argv.indexOf('--resume') + 1], first.argv[first.argv.indexOf('--session-id') + 1]);
  assert.equal(n(b.id), 3); assert.equal(n(c.id), 2); assert.equal(seen.heavy, 1);
});

test('after a restart no job starts beside a session of the old dashboard that is still alive; Resume waits too', async (t) => {
  const old = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' }); // stands in for a builder the old dashboard left running
  t.after(() => old.kill());
  const dir = path.join(jobsDir, '_forge-short-queue'); fs.mkdirSync(dir, { recursive: true });
  const id = 'fs-0101-left-running';
  fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ version: 1, id, draftId: 'hm-0101-left-running', sentence: 'left running', options: { route: 'auto', length: 30, voice: 'auto', model: 'sonnet', channel: 'default' }, state: 'running', pid: old.pid, runStartedAt: Date.now(), createdAt: Date.now(), elapsedMs: 0, attempts: 0 }));
  const { fsx, seen, n, wait } = fenced(t);
  const next = fsx.create({ sentence: 'pf after restart' });
  assert.equal(state(fsx, id), 'failed'); assert.match(fsx.get(id).error, new RegExp(`process ${old.pid}\\) is still running: no job starts`));
  assert.equal(state(fsx, next.id), 'queued'); assert.equal(n(next.id), 0);
  fsx.resume(id);
  assert.equal(state(fsx, id), 'queued'); assert.equal(n(id), 0);
  await new Promise((r) => setTimeout(r, 120)); // several looks at the old session: still nothing
  assert.equal(n(next.id) + n(id), 0);
  old.kill();
  await wait(() => state(fsx, next.id) === 'done' && state(fsx, id) === 'done');
  assert.equal(seen.all, 1, 'one after the other');
});

// Owner, 2026-12-10: after a usage limit the line waits. Before, every waiting video started, stopped on the same limit and needed its own Resume.
test('a job stopped on the usage limit holds the line and says so; Resume, or Cancel, lets the line go on; the resumed job goes first', async (t) => {
  const { fsx, n, wait } = fenced(t);
  hold('plan', 'pg waits behind');
  const a = fsx.create({ sentence: 'limit holds line' });
  const b = fsx.create({ sentence: 'pg waits behind', thinker: 'opus' });
  await wait(() => state(fsx, a.id) === 'stopped');
  assert.match(fsx.get(b.id).stage.label, /^planning ahead: /); // a planner that was already running stays the planner ahead: it may finish its plan
  release('plan', 'pg waits behind');
  await wait(() => raw(fsx, b.id).planDone);
  assert.equal(state(fsx, b.id), 'queued'); assert.equal(n(b.id), 1, 'its builder is not started');
  assert.match(fsx.get(b.id).warnings.join(' '), /waits for the Claude usage limit/);
  const c = fsx.create({ sentence: 'pg also waits' });
  assert.equal(state(fsx, c.id), 'queued'); assert.equal(n(c.id), 0);
  fsx.resume(a.id);
  await wait(() => state(fsx, c.id) === 'done');
  assert.equal(state(fsx, a.id), 'done'); assert.equal(state(fsx, b.id), 'done'); assert.deepEqual(fsx.get(b.id).warnings, []);

  const d = fsx.create({ sentence: 'limit again' });
  const e = fsx.create({ sentence: 'pg after cancel' });
  await wait(() => state(fsx, d.id) === 'stopped');
  assert.equal(n(e.id), 0);
  fsx.cancel(d.id);
  assert.equal(state(fsx, e.id), 'running'); // the cancel itself starts it
  await wait(() => state(fsx, e.id) === 'done');

  // Resume pressed while the planner ahead still runs: the stopped job keeps its place and tries the account first; the planner is not promoted.
  hold('plan', 'pg planner runs on');
  const f = fsx.create({ sentence: 'limit keeps place' });
  const g = fsx.create({ sentence: 'pg planner runs on', thinker: 'opus' });
  await wait(() => state(fsx, f.id) === 'stopped');
  fsx.resume(f.id);
  assert.equal(state(fsx, f.id), 'queued'); assert.equal(fsx.get(f.id).queuePosition, 1);
  assert.match(fsx.get(g.id).stage.label, /^planning ahead: /);
  release('plan', 'pg planner runs on');
  await wait(() => n(f.id) === 2);
  assert.equal(n(g.id), 1, 'the resumed job starts before the builder of the job behind it');
  await wait(() => state(fsx, g.id) === 'done');
  assert.equal(state(fsx, f.id), 'done');

  // A resumed session that dies at once with a plain error is a failure, not the old limit read again from the log (that would hold the line).
  const h = fsx.create({ sentence: 'limit then bust' });
  await wait(() => state(fsx, h.id) === 'stopped');
  fsx.resume(h.id);
  await wait(() => state(fsx, h.id) !== 'running');
  assert.equal(state(fsx, h.id), 'failed'); assert.match(fsx.get(h.id).error, /bust at the start/);
});

test('a trending scan that ran ahead and ends while the line is held starts no session: its job goes back to its place', async (t) => {
  let scanDone; let scans = 0;
  const { fsx, n, wait } = fenced(t, { trendingFn: () => { scans += 1; return new Promise((r) => { scanDone = r; }); } });
  hold('build', 'limit during scan');
  const a = fsx.create({ sentence: 'limit during scan' });
  const b = fsx.create({ sentence: 'pg scanned ahead', thinker: 'opus' });
  assert.match(fsx.get(b.id).stage.label, /^planning ahead: reading what is trending/);
  release('build', 'limit during scan');
  await wait(() => state(fsx, a.id) === 'stopped');
  scanDone(null);
  await wait(() => state(fsx, b.id) === 'queued');
  assert.equal(n(b.id), 0, 'no planner session during the hold');
  fsx.resume(a.id);
  await wait(() => state(fsx, b.id) === 'done');
  assert.equal(state(fsx, a.id), 'done'); assert.equal(scans, 1, 'not scanned a second time');
});

// Two at once (owner, 2026-12-10): the second slot runs a whole video job beside the current one. Real damage guarded: never three sessions,
// never a voice job beside a video session, one stopped card on the usage limit and no job lost, cancel and the kill switch reach both slots.
const two = (t, extra = {}) => fenced(t, { twoAtOnce: true, ...extra });

test('two at once: a second video is built beside the current one, a third waits; when the current one ends the second takes over and the third starts', async (t) => {
  const { fsx, seen, n, wait } = two(t);
  hold('build', 'ta first'); hold('plan', 'ta second'); hold('build', 'ta second');
  const a = fsx.create({ sentence: 'ta first' });
  const b = fsx.create({ sentence: 'ta second', thinker: 'opus' });
  const c = fsx.create({ sentence: 'ta third' });
  assert.equal(state(fsx, a.id), 'running'); assert.equal(state(fsx, b.id), 'running'); assert.equal(state(fsx, c.id), 'queued');
  assert.match(fsx.get(b.id).stage.label, /^planning: /); // a whole video, not a plan ahead
  release('plan', 'ta second');
  await wait(() => n(b.id) === 2); // its builder starts at once, beside the current job
  assert.equal(state(fsx, b.id), 'running'); assert.equal(state(fsx, a.id), 'running'); assert.equal(n(c.id), 0);
  assert.equal(fsx.get(c.id).queuePosition, 1);
  release('build', 'ta first');
  await wait(() => state(fsx, a.id) === 'done' && n(c.id) === 1);
  assert.equal(state(fsx, b.id), 'running'); assert.equal(n(b.id), 2, 'the second job is not started again when it becomes the current one');
  release('build', 'ta second');
  await wait(() => state(fsx, b.id) === 'done' && state(fsx, c.id) === 'done');
  assert.equal(seen.all, 2); assert.equal(seen.heavy, 2);
});

test('two at once: a voice job never runs beside a video, and nothing starts beside it', async (t) => {
  const meta = (id) => { fs.mkdirSync(path.join(draftsDir, `cb-${id}`), { recursive: true }); fs.writeFileSync(path.join(draftsDir, `cb-${id}`, 'metadata.json'), JSON.stringify({ channel_id: 'default' })); };
  const src = path.join(jobsDir, 'fs-0103-two-voice');
  for (const f of ['final.mp4', 'voice/voiceover.wav', 'voice/timing.json', 'voice/request.json', 'audio/mix.wav', 'src/audio.py']) { fs.mkdirSync(path.dirname(path.join(src, f)), { recursive: true }); fs.writeFileSync(path.join(src, f), 'x'); }
  meta('hm-0103-two-voice'); fs.mkdirSync(path.join(jobsDir, 'hm-0103-two-voice'), { recursive: true }); fs.writeFileSync(path.join(jobsDir, 'hm-0103-two-voice', 'import.json'), JSON.stringify({ source: src }));
  const { fsx, n, wait } = two(t, { applyRevoice: () => {}, revoiceCommand: () => ({ bin: process.execPath, args: ['-e', 'setTimeout(() => console.log(JSON.stringify({ ok: true })), 150)'] }) });
  hold('build', 'tb first'); hold('build', 'tb second');
  const a = fsx.create({ sentence: 'tb first' });
  const b = fsx.create({ sentence: 'tb second' });
  const v = fsx.revoice({ draft: 'cb-hm-0103-two-voice', voice: 'woman' });
  const c = fsx.create({ sentence: 'tb third' });
  assert.equal(state(fsx, b.id), 'running'); assert.equal(state(fsx, v.id), 'queued'); assert.equal(n(c.id), 0);
  release('build', 'tb first');
  await wait(() => state(fsx, a.id) === 'done');
  assert.equal(state(fsx, v.id), 'queued', 'the voice job waits for the video still being made'); assert.equal(n(c.id), 0, 'nothing passes the voice job');
  release('build', 'tb second');
  await wait(() => state(fsx, c.id) === 'done');
  assert.equal(state(fsx, v.id), 'done'); assert.equal(state(fsx, b.id), 'done');
});

test('two at once: the first job to meet the usage limit is the one stopped card; the other goes back with its session; one Resume continues both in order', async (t) => {
  const { fsx, n, wait } = two(t);
  hold('build', 'limit two first'); hold('build', 'limit two second');
  const a = fsx.create({ sentence: 'limit two first' });
  const b = fsx.create({ sentence: 'limit two second' });
  const c = fsx.create({ sentence: 'tc third' });
  release('build', 'limit two first');
  await wait(() => state(fsx, a.id) === 'stopped');
  assert.equal(state(fsx, b.id), 'running', 'a job already being made goes on'); assert.equal(n(c.id), 0);
  release('build', 'limit two second');
  await wait(() => state(fsx, b.id) === 'queued');
  assert.equal(fsx.list().filter((j) => j.state === 'stopped').length, 1, 'one stopped card');
  assert.equal(fsx.get(b.id).stopped, null); assert.equal(fsx.get(b.id).queuePosition, 1); assert.equal(n(c.id), 0);
  fsx.resume(a.id);
  await wait(() => state(fsx, c.id) === 'done');
  assert.equal(state(fsx, a.id), 'done'); assert.equal(state(fsx, b.id), 'done');
  const [first, second] = calls(b.id); // the same session goes on
  assert.equal(second.argv[second.argv.indexOf('--resume') + 1], first.argv[first.argv.indexOf('--session-id') + 1]);
  assert.deepEqual([n(a.id), n(b.id), n(c.id)], [2, 2, 1]);
});

test('two at once: cancel of the second job and stopAll end the sessions in both slots', async (t) => {
  const { fsx, of, wait } = two(t);
  hold('build', 'td first'); hold('build', 'td second'); hold('build', 'td third');
  const a = fsx.create({ sentence: 'td first' });
  const b = fsx.create({ sentence: 'td second' });
  const c = fsx.create({ sentence: 'td third' });
  const bPid = of(b.id)[0].pid;
  fsx.cancel(b.id);
  await wait(() => state(fsx, b.id) === 'cancelled' && !alive(bPid) && state(fsx, c.id) === 'running');
  assert.equal(state(fsx, a.id), 'running');
  const aPid = of(a.id)[0].pid; const cPid = of(c.id)[0].pid;
  fsx.stopAll('kill switch test');
  await wait(() => state(fsx, a.id) === 'cancelled' && state(fsx, c.id) === 'cancelled' && !alive(aPid) && !alive(cPid));
  assert.equal(fsx.isBusy(), false);
});

test('two at once: an older job resumed while the second job is still planning takes the free slot and tries the account first', async (t) => {
  const { fsx, n, wait } = two(t);
  hold('plan', 'te second');
  const a = fsx.create({ sentence: 'limit te first' });
  const b = fsx.create({ sentence: 'te second', thinker: 'opus' });
  await wait(() => state(fsx, a.id) === 'stopped');
  assert.equal(raw(fsx, b.id).phase, 'plan'); assert.equal(state(fsx, b.id), 'running');
  fsx.resume(a.id);
  await wait(() => n(a.id) === 2); // at once, not after the other's plan
  assert.equal(raw(fsx, b.id).phase, 'plan', 'the other job is still planning, in its own slot'); assert.equal(n(b.id), 1);
  release('plan', 'te second');
  await wait(() => state(fsx, a.id) === 'done' && state(fsx, b.id) === 'done');
});

test('two dashboard restarts in a row: a session of the first one that is still alive still holds the queue', async (t) => {
  const old = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' });
  t.after(() => old.kill());
  const dir = path.join(jobsDir, '_forge-short-queue'); fs.mkdirSync(dir, { recursive: true });
  const id = 'fs-0101-left-twice';
  fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ version: 1, id, draftId: 'hm-0101-left-twice', sentence: 'left twice', options: { route: 'auto', length: 30, voice: 'auto', model: 'sonnet', channel: 'default' }, state: 'running', pid: old.pid, runStartedAt: Date.now(), createdAt: Date.now(), elapsedMs: 0, attempts: 0 }));
  make().recover(); // the first restart: the record says failed now
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8')).state, 'failed');
  const { fsx, n, wait } = two(t); // the second restart
  const next = fsx.create({ sentence: 'pf after two restarts' });
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(state(fsx, next.id), 'queued'); assert.equal(n(next.id), 0);
  old.kill();
  await wait(() => state(fsx, next.id) === 'done');
});

test('two at once: a cancelled video has its voice take ended in the container, and holds the card and the line until then', async (t) => {
  const { line } = await import('../forgeShort/card.js');
  const asked = []; let finishStop = null; const atKill = [];
  const { killTree } = await import('../forgeShort/lookCall.js');
  const { fsx, n, wait } = two(t, { killTreeFn: (c) => { atKill.push(line(path.join(jobsDir, '_forge-short-queue'))[0]?.owner ?? null); killTree(c); }, stopRevoiceTake: (src, o) => { asked.push([path.basename(src), o]); return asked.length === 1 ? new Promise((r) => { finishStop = r; }) : Promise.resolve(); } });
  hold('build', 'th first'); hold('build', 'th second');
  const a = fsx.create({ sentence: 'th first' });
  const b = fsx.create({ sentence: 'th second' });
  fsx.cancel(a.id);
  await wait(() => asked.length === 1 && finishStop);
  assert.deepEqual(asked[0], [a.id, { whole: true }]);
  assert.equal(atKill[0], a.id, 'the card was held for it before its session was stopped');
  assert.equal(line(fsx.queueDir)[0]?.owner, a.id, 'the dashboard holds the card while the take is stopped');
  const c = fsx.create({ sentence: 'th third' });
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(n(c.id), 0, 'nothing starts meanwhile'); assert.equal(state(fsx, b.id), 'running');
  finishStop();
  await wait(() => n(c.id) === 1);
  assert.equal(line(fsx.queueDir).length, 0);
});
