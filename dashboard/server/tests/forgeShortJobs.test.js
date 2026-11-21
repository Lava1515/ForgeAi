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
const jobsDir = path.join(base, 'output/agent-jobs'); const draftsDir = path.join(base, 'output/drafts'); const share = path.join(base, 'share');
fs.mkdirSync(jobsDir, { recursive: true }); fs.mkdirSync(draftsDir, { recursive: true });
fs.mkdirSync(path.join(base, '.claude/skills/forge-short/voices/woman'), { recursive: true });
fs.writeFileSync(path.join(base, '.claude/skills/forge-short/voices/woman/voice.json'), JSON.stringify({ who: 'woman, early thirties, warm' }));
process.env.CLAUDE_HOME = path.join(base, 'claude-home'); fs.mkdirSync(process.env.CLAUDE_HOME, { recursive: true });
process.env.ANTHROPIC_API_KEY = 'sk-must-not-reach-the-session';
process.env.UPLOADER_SHARE = share; process.env.FORGEAI_DRAFTS_DIR = draftsDir;
const STUB = path.join(HERE, 'helpers/fakeClaude.mjs');

const { createForgeShort, ForgeShortError } = await import('../forgeShort/jobs.js');
const { cliEnv } = await import('../forgeShort/cli.js');
const { deriveStage: stageFn } = await import('../forgeShort/stage.js');
const { mountForgeShort } = await import('../routes/forgeShort.js');

const make = (extra = {}) => createForgeShort({
  root: base, jobsDir, draftsDir, channelIds: () => ['default', 'ch2'],
  commandFor: (argv) => ({ bin: process.execPath, args: [STUB, ...argv], shell: false }),
  envFor: (o) => ({ ...cliEnv(o), FAKE_STEP_MS: '30', FORGEAI_DRAFTS_DIR: draftsDir, UPLOADER_SHARE: share }),
  ...extra,
});
const until = async (fn, ms = 20000) => { const t = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t > ms) throw new Error(`timed out waiting: ${fn}`); await new Promise((r) => setTimeout(r, 25)); } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; } };
const state = (fs_, id) => fs_.get(id).state;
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
    await until(() => fs.existsSync(path.join(jobsDir, a.id, 'child.pid')));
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
  } finally { bystander.kill(); }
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

test('a job names are made from the sentence and made unique; the form is checked', () => {
  const fsx = make();
  const a = fsx.create({ sentence: '' }); const b = fsx.create({ sentence: '' });
  assert.match(a.id, /^fs-\d{4}-auto$/); assert.match(b.id, /^fs-\d{4}-auto-2$/);
  for (const [body, why] of [[{ model: 'gpt' }, /model/], [{ length: 45 }, /Length/], [{ route: 'x' }, /route/], [{ voice: 'nobody' }, /voice/], [{ channel: 'nope' }, /channel/], [{ sentence: 'x'.repeat(301) }, /300/]]) {
    assert.throws(() => fsx.create(body), (e) => e instanceof ForgeShortError && e.status === 400 && why.test(e.message), JSON.stringify(body));
  }
  fsx.stopAll('test cleanup');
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

test('a job can never reach the uploader: no code path to it, and a change in its inbox is reported', async () => {
  const forgeShortDir = path.resolve(HERE, '../forgeShort');
  const sources = [...fs.readdirSync(forgeShortDir).map((f) => path.join(forgeShortDir, f)), path.resolve(HERE, '../routes/forgeShort.js')].map((f) => fs.readFileSync(f, 'utf8'));
  for (const src of sources) assert.doesNotMatch(src, /from ['"][^'"]*(?:routes\/uploader|uploader\/server|youtube)[^'"]*['"]|\/api\/uploader\/send|\/api\/youtube\/publish/);
  const client = path.resolve(HERE, '../../client/src/components/episode/MakeShort.jsx');
  if (fs.existsSync(client)) assert.doesNotMatch(fs.readFileSync(client, 'utf8'), /sendToUploader|\/api\/uploader|publishToYoutube/);
  const fsx = make();
  const job = fsx.create({ sentence: 'inbox surprise' });
  await until(() => state(fsx, job.id) === 'done');
  assert.match(fsx.get(job.id).warnings.join(' '), /uploader inbox changed/);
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
  } finally { fsx.stopAll(); server.close(); }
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
