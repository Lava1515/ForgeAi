// The Voices page's builder, with a stub standing in for docker and the voice tool. No model, no card.
// What these guard (real damage only): deleting a voice never erases it and can be undone; keeping never overwrites a voice; a voice a job
// may be using is not deleted; an id from the page can never point outside the voices folder; nothing starts while the card is busy.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRATCH = path.resolve(HERE, '../../../output/temp/voice-lab-tests');
fs.mkdirSync(SCRATCH, { recursive: true });
const { createVoiceLab, VoiceLabError } = await import('../voiceLab/lab.js');

function setup(extra = {}) {
  const base = fs.mkdtempSync(path.join(SCRATCH, 't-'));
  const jobsDir = path.join(base, 'output/agent-jobs');
  const voicesDir = path.join(base, '.claude/skills/forge-short/voices');
  fs.mkdirSync(path.join(voicesDir, 'woman'), { recursive: true });
  fs.writeFileSync(path.join(voicesDir, 'woman/voice.json'), JSON.stringify({ who: 'woman, warm', voice_description: 'A warm woman.', reference_text: 'Hello there.' }));
  fs.writeFileSync(path.join(voicesDir, 'woman/reference.wav'), 'WOMAN');
  const calls = [];
  let clock = Date.UTC(2026, 10, 21, 10, 0, 0);
  // The stub does what the tool does: reads request.json in the folder docker was pointed at, writes reference.wav, test.wav and result.json.
  const spawnImpl = (bin, args) => {
    calls.push([bin, ...args]);
    const child = new EventEmitter(); child.kill = () => {};
    const dir = path.join(base, args.at(-1).replace('/forgeai/', '').replace(/\/request\.json$/, ''));
    setTimeout(() => {
      const req = JSON.parse(fs.readFileSync(path.join(dir, 'request.json'), 'utf8'));
      if (!fs.existsSync(path.join(dir, 'reference.wav'))) fs.writeFileSync(path.join(dir, 'reference.wav'), `REF ${req.voice_description ?? req.source_audio}`);
      if (req.test_text) fs.writeFileSync(path.join(dir, 'test.wav'), `TEST ${req.test_text}`);
      fs.writeFileSync(path.join(dir, 'result.json'), '{"reference_s":5}');
      child.emit('close', 0);
    }, 5);
    return child;
  };
  const lab = createVoiceLab({ root: base, jobsDir, spawnImpl, busyCheck: async () => null, now: () => (clock += 1000), ...extra });
  return { lab, base, jobsDir, voicesDir, calls };
}
const until = async (fn, ms = 5000) => { const t = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t > ms) throw new Error(`timed out: ${fn}`); await new Promise((r) => setTimeout(r, 10)); } };
const DESC = 'A natural calm woman in her forties, soft neutral accent.';

test('describe, hear, keep: the kept voice is a folder Make a short can read, and a second keep never overwrites it', async () => {
  const { lab, voicesDir, calls } = setup();
  const c = await lab.createDesigned({ name: 'Woman, forties, calm', description: DESC, testText: 'Say this.' });
  assert.equal(c.state, 'running');
  await until(() => lab.list().candidates[0].state === 'ready');
  assert.deepEqual(calls[0].slice(0, 6), ['docker', 'exec', 'forgeai-narrative', 'timeout', '900', 'python3']);
  assert.match(calls[0].at(-1), /^\/forgeai\/output\/agent-jobs\/voice-lab\/cand-\d{8}-\d{6}-woman-forties-calm\/request\.json$/);
  assert.ok(lab.audioFile('candidate', c.id, 'reference') && lab.audioFile('candidate', c.id, 'test'));

  const kept = lab.keep(c.id);
  assert.equal(kept.id, 'woman-forties-calm');
  const json = JSON.parse(fs.readFileSync(path.join(voicesDir, kept.id, 'voice.json'), 'utf8'));
  assert.equal(json.who, 'Woman, forties, calm'); assert.equal(json.voice_description, DESC); assert.ok(json.reference_text); assert.match(json.licence, /Apache-2\.0/);
  assert.equal(fs.readFileSync(path.join(voicesDir, kept.id, 'reference.wav'), 'utf8'), `REF ${DESC}`);
  assert.equal(lab.list().candidates.length, 0);
  assert.equal(kept.test.state, 'ready'); // the test sentence came along

  const again = await lab.createDesigned({ name: 'woman', description: DESC });
  await until(() => lab.list().candidates[0].state === 'ready');
  assert.throws(() => lab.keep(again.id), (e) => e instanceof VoiceLabError && e.status === 409);
  assert.equal(fs.readFileSync(path.join(voicesDir, 'woman/reference.wav'), 'utf8'), 'WOMAN');
});

test('deleting a voice moves it aside and "put back" restores it byte for byte', () => {
  const { lab, voicesDir, jobsDir } = setup();
  const out = lab.removeVoice('woman');
  assert.ok(!fs.existsSync(path.join(voicesDir, 'woman')));
  assert.equal(fs.readFileSync(path.join(jobsDir, 'voice-lab/removed', out.removedTo, 'reference.wav'), 'utf8'), 'WOMAN');
  assert.deepEqual(lab.list().voices, []);
  assert.equal(lab.list().removed[0].id, 'woman');
  assert.equal(lab.restore(out.removedTo).id, 'woman');
  assert.equal(fs.readFileSync(path.join(voicesDir, 'woman/reference.wav'), 'utf8'), 'WOMAN');
});

test('a voice a job may be using is not deleted; ids from the page cannot leave the voices folder', () => {
  const { lab, voicesDir, base } = setup({ voiceInUse: (id) => id === 'woman' });
  assert.throws(() => lab.removeVoice('woman'), (e) => e.status === 409);
  assert.ok(fs.existsSync(path.join(voicesDir, 'woman/reference.wav')));
  fs.mkdirSync(path.join(base, 'precious')); fs.writeFileSync(path.join(base, 'precious/file.txt'), 'x');
  for (const bad of ['..', '../../../precious', '..\\..\\..\\precious', 'woman/..', '', 'Woman', '.']) {
    assert.throws(() => lab.removeVoice(bad), (e) => e.status === 404, bad);
    assert.throws(() => lab.removeCandidate(bad), (e) => e.status === 404, bad);
    assert.throws(() => lab.restore(bad), (e) => e.status === 404, bad);
    assert.equal(lab.audioFile('voice', bad, 'reference'), null);
    assert.equal(lab.audioFile('candidate', bad, 'reference'), null);
  }
  assert.ok(fs.existsSync(path.join(base, 'precious/file.txt')));
});

test('nothing starts while the card or the voice service is busy; our own work queues one at a time', async () => {
  const busy = setup({ busyCheck: async () => 'The voice service is busy with a video right now.' });
  await assert.rejects(busy.lab.createDesigned({ name: 'man', description: DESC }), (e) => e.status === 409);
  await assert.rejects(busy.lab.test({ kind: 'voice', id: 'woman', text: 'Hi.' }), (e) => e.status === 409);
  assert.equal(busy.calls.length, 0); assert.equal(busy.lab.list().candidates.length, 0);

  const { lab, calls } = setup();
  const a = await lab.createDesigned({ name: 'one', description: DESC });
  const b = await lab.createDesigned({ name: 'two', description: DESC });
  assert.equal(a.state, 'running'); assert.equal(b.state, 'queued'); assert.equal(calls.length, 1);
  await until(() => lab.list().candidates.every((c) => c.state === 'ready'));
  assert.equal(calls.length, 2);
  const t = await lab.test({ kind: 'voice', id: 'woman', text: 'Hello again.' });
  assert.equal(t.test.state, 'running');
  await until(() => lab.list().voices[0].test.state === 'ready');
  assert.equal(fs.readFileSync(lab.audioFile('voice', 'woman', 'test'), 'utf8'), 'TEST Hello again.');
});

test('my own voice needs the tick, a recording and its words', async () => {
  const { lab } = setup();
  const audio = Buffer.alloc(5000, 1);
  await assert.rejects(lab.createOwn({ name: 'me', referenceText: 'These are my words.', mine: 'no' }, audio), (e) => e.status === 400);
  await assert.rejects(lab.createOwn({ name: 'me', referenceText: '', mine: 'yes' }, audio), (e) => e.status === 400);
  await assert.rejects(lab.createOwn({ name: 'me', referenceText: 'These are my words.', mine: 'yes' }, null), (e) => e.status === 400);
  const c = await lab.createOwn({ name: 'me', referenceText: 'These are my words.', mine: 'yes' }, audio);
  await until(() => lab.list().candidates[0].state === 'ready');
  const kept = lab.keep(c.id);
  assert.equal(kept.kind, 'own');
});

test('a deleted running candidate keeps its turn until its worker is really gone; "auto" cannot become a voice', async () => {
  let gone = false; let closeFirst = null; const spawned = [];
  const base = setup();
  const spawnImpl = (bin, args) => {
    spawned.push(args.at(-1));
    const child = new EventEmitter();
    const dir = path.join(base.base, args.at(-1).replace('/forgeai/', '').replace(/\/request\.json$/, ''));
    const finish = () => { if (fs.existsSync(dir)) { fs.writeFileSync(path.join(dir, 'reference.wav'), 'REF'); fs.writeFileSync(path.join(dir, 'result.json'), '{}'); } child.emit('close', 0); };
    if (spawned.length === 1) { closeFirst = () => child.emit('close', 1); child.kill = () => closeFirst(); } else { child.kill = () => {}; setTimeout(finish, 5); }
    return child;
  };
  const lab = createVoiceLab({ root: base.base, jobsDir: base.jobsDir, spawnImpl, busyCheck: async () => null, workerGone: async () => gone, drainPollMs: 10 });
  const a = await lab.createDesigned({ name: 'one', description: DESC });
  const b = await lab.createDesigned({ name: 'auto', description: DESC });
  lab.removeCandidate(a.id); // kills the docker client; the Python inside may live on
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(spawned.length, 1); assert.equal(lab.list().candidates[0].state, 'queued');
  gone = true;
  await until(() => lab.list().candidates[0].state === 'ready');
  assert.equal(spawned.length, 2);
  assert.throws(() => lab.keep(b.id), (e) => e.status === 400);
  assert.equal(lab.keep(b.id, { name: 'calm man' }).id, 'calm-man');
});

// A person's name for a kept voice (owner, 2026-12-02): only the shown name changes, never the folder id that jobs and drafts point at.
test('a kept voice can be given a name and renamed; the id stays; bad and double names are refused', async () => {
  const base = fs.mkdtempSync(path.join(SCRATCH, 'name-'));
  const dir = path.join(base, '.claude/skills/forge-short/voices');
  for (const id of ['man-young', 'woman-calm']) { fs.mkdirSync(path.join(dir, id), { recursive: true }); fs.writeFileSync(path.join(dir, id, 'reference.wav'), 'x'); fs.writeFileSync(path.join(dir, id, 'voice.json'), JSON.stringify({ who: `${id} who`, reference_text: 'hello there' })); }
  const lab = createVoiceLab({ root: base, jobsDir: path.join(base, 'jobs'), busyCheck: async () => null });
  assert.equal(lab.rename('man-young', { name: ' Leo ' }).name, 'Leo');
  const stored = JSON.parse(fs.readFileSync(path.join(dir, 'man-young/voice.json'), 'utf8'));
  assert.equal(stored.name, 'Leo'); assert.equal(stored.who, 'man-young who'); assert.equal(stored.reference_text, 'hello there');
  assert.deepEqual(lab.list().voices.map((v) => [v.id, v.name]), [['man-young', 'Leo'], ['woman-calm', '']]);
  assert.throws(() => lab.rename('woman-calm', { name: 'leo' }), (e) => e.status === 409);
  assert.throws(() => lab.rename('woman-calm', { name: '<b>x' }), (e) => e.status === 400);
  assert.throws(() => lab.rename('../x', { name: 'Maya' }), (e) => e.status === 404);
  assert.equal(lab.rename('man-young', { name: '' }).name, '');
  assert.equal('name' in JSON.parse(fs.readFileSync(path.join(dir, 'man-young/voice.json'), 'utf8')), false);
});
