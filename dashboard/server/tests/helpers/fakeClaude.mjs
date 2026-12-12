// Stands in for the Claude CLI in the "Make a short" tests. It never calls a model. It reads the prompt from stdin, and writes the files a real
// session would write into its working directory (the job folder), with short delays. Its behaviour comes from words in the sentence:
//   (none)     a normal run to a finished draft          limit   stops on the account limit ("resets 9pm"), finishes when resumed
//   crash      exits 1 with a plain error line           nodraft exits 0 without making the draft
//   slow       writes a little, then waits (and starts a child process) until it is killed
//   quota      the PLANNER stops on the account limit, and plans when resumed
//   bust       with "limit": the limit first; when resumed, exits 1 at once with a plain error line and no result
// FAKE_HOLD_DIR: while the file <dir>/plan-<sentence> (or build-<sentence>) exists, the planner (or the builder) waits there.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const cwd = process.cwd();
const jobId = path.basename(cwd);
const draftId = `hm-${jobId.slice(3)}`;
const argv = process.argv.slice(2);
const sid = argv[argv.indexOf('--session-id') + 1] || argv[argv.indexOf('--resume') + 1];
const resuming = argv.includes('--resume');
const step = Number(process.env.FAKE_STEP_MS || 40);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const emit = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const write = (rel, data = 'x') => { fs.mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true }); fs.writeFileSync(path.join(cwd, rel), data); };

let prompt = '';
for await (const chunk of process.stdin) prompt += chunk;
const sentence = /Sentence: "([^"]*)"/.exec(prompt)?.[1] ?? '';
fs.appendFileSync(path.join(cwd, 'stub-calls.jsonl'), `${JSON.stringify({ argv, cwd, temp: process.env.TEMP, key: process.env.ANTHROPIC_API_KEY ?? null, home: process.env.HOME, pid: process.pid, prompt })}\n`);

emit({ type: 'system', subtype: 'init', session_id: sid, tools: ['Skill', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash', 'WebFetch', 'WebSearch'] });
const hold = async (what) => { const f = process.env.FAKE_HOLD_DIR && path.join(process.env.FAKE_HOLD_DIR, `${what}-${sentence}`); while (f && fs.existsSync(f)) await sleep(20); };
const say = (text) => emit({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
const done = (text) => { emit({ type: 'result', subtype: 'success', is_error: false, result: text, session_id: sid }); process.exit(0); };
const stop = (text, code = 1) => { emit({ type: 'result', subtype: 'error', is_error: true, result: text, session_id: sid }); process.exit(code); };

// The planner session (its prompt says so): it writes only the plan, then ends.
if (/as the PLANNER/.test(prompt)) {
  await hold('plan'); await sleep(step);
  if (/quota/.test(sentence) && !resuming) stop("You've hit your session limit · resets 9pm (Asia/Tokyo)"); // the account limit, met by the planner
  write('plan/PLAN.md', '# Plan');
  if (!/noplan/.test(sentence)) write('plan/plan.json', JSON.stringify({ topic: 'bees', route: 'unreal', length: 60, title: 'T', tags: [], narration: [] }));
  done('Plan: bees, unreal, 60 s.');
}
// The reviewer session: it writes only its verdict. "fixme" in the builder's sentence (kept in the job folder) asks for one fix; "noverdict" leaves none.
if (/as the REVIEWER/.test(prompt)) {
  const asked = fs.existsSync(path.join(cwd, 'sentence.txt')) ? fs.readFileSync(path.join(cwd, 'sentence.txt'), 'utf8') : '';
  await sleep(step);
  // "fixme" asks for its fix in round 1 only; the re-check in round 2 passes it. Each round has its own file. It describes every strip the
  // gates listed, except "blindpass" (passes without looking) and "stale" (round 2 writes nothing: round 1's pass must not be read again).
  const round = Number(/review round (\d+)/.exec(prompt)?.[1] ?? 1);
  let gates = null; try { gates = JSON.parse(fs.readFileSync(path.join(cwd, `gates/r${round}/gates.json`), 'utf8')); } catch { /* no gates */ }
  // "namesonly" names the strips, "judgeonly" only judges them (matches_words): neither is a description of the picture
  const strips = /blindpass/.test(asked) ? [] : (gates?.strips ?? []).map((x) => (/namesonly/.test(asked) ? { strip: x.name }
    : /judgeonly/.test(asked) ? { strip: x.name, matches_words: 'yes it matches' }
      : { strip: x.name, hands: 'both hands on the door', body: 'leans in to push', face: 'teeth set, eyes narrow', matches_words: 'yes' }));
  // "fixnone": a fix verdict whose fixes name no change, so there is nothing to do: not a verdict
  if (/fixnone/.test(asked)) { write(`review/review-r${round}.json`, JSON.stringify({ verdict: 'fix', strips, fixes: [{ second: '3', problem: 'something' }] })); done('Verdict written.'); }
  // "rcap": the first attempt writes a fix, then meets the account limit; resumed, it ends without writing again (its old file must not count)
  if (/rcap/.test(asked)) {
    if (fs.existsSync(path.join(cwd, 'rcap.flag'))) done('Nothing more to say.');
    write(`review/review-r${round}.json`, JSON.stringify({ verdict: 'fix', strips, fixes: [{ second: '3', problem: 'old', change: 'A fix from before the limit.' }] }));
    write('rcap.flag'); stop("You've hit your session limit · resets 9pm (Asia/Tokyo)");
  }
  if (!/noverdict/.test(asked) && !(/stale/.test(asked) && round > 1)) write(`review/review-r${round}.json`, JSON.stringify(/(fixme|stale)/.test(asked) && round === 1 ? { verdict: 'fix', first_second: 'a far figure', weakest_second: '9 s', strips, fixes: [{ second: '0 to 1', problem: 'The figure is small.', change: 'Move the camera closer in shot 1.' }, { second: '9', problem: 'x' }] } : { verdict: 'pass', opening_strange: 'an eye in a palm', first_second: 'an eye in a palm', weakest_second: '14 s', strips, fixes: [] }));
  done('Verdict written.');
}
// The builder reopened after the review: it makes the draft (and nothing is built again).
if (/The reviewer \(|could not be done: the pipeline/.test(prompt)) {
  await sleep(step); write('fixed.txt', /Verdict: fix/.test(prompt) ? 'fixed' : 'passed');
  if (/STOP before to_draft\.py/.test(prompt)) done('Fixed; ready for another look.'); // another review round follows
  fs.mkdirSync(path.join(process.env.FORGEAI_DRAFTS_DIR, `cb-${draftId}`), { recursive: true }); fs.writeFileSync(path.join(process.env.FORGEAI_DRAFTS_DIR, `cb-${draftId}`, 'metadata.json'), '{}');
  done(`Draft cb-${draftId}. Reviewed.`);
}
if (resuming && fs.existsSync(path.join(cwd, 'bust.flag'))) { process.stdout.write('boom: bust at the start\n'); process.exit(1); } // the resume prompt has no sentence: the first attempt left this mark
if (/crash/.test(sentence)) { await sleep(step); process.stdout.write('boom: something broke\n'); process.exit(1); }
if (/slow/.test(sentence)) {
  const kid = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' });
  write('child.pid', String(kid.pid)); write('self.pid', String(process.pid));
  say('waiting for a long time');
  await sleep(120000); process.exit(0);
}

say('Loading the skill forge-short');
await hold('build');
await sleep(step); write('MAKING-OF.md', '# Making of\n## Fact table\n- a fact\n');
await sleep(step); write('voice/timing.json', '{}');
if (/limit/.test(sentence) && !resuming) { await sleep(step); write('test1/sheet_a.jpg'); if (/bust/.test(sentence)) write('bust.flag'); stop("You've hit your session limit · resets 9pm (Asia/Tokyo)"); }
await sleep(step); write('test1/sheet_a.jpg');
await sleep(step); for (let i = 0; i < 100; i += 1) write(`frames/f_${String(i).padStart(4, '0')}.jpg`, '');
await sleep(step); write('final.mp4', 'not really a video'); write('final_sheet.jpg', 'not really a picture');
write('publish.json', JSON.stringify({ title: 'If bees vanished', description: 'First sentence. Second sentence.', tags: ['bees', 'what if'] }));
write('sentence.txt', sentence);
if (/gatesfile/.test(sentence)) write('gates', 'a file where the gates folder should be'); // the gate's own setup then fails
if (/Do NOT run to_draft\.py yet/.test(prompt) && !/eager/.test(sentence)) done('Video ready for review.');
if (!/nodraft/.test(sentence)) { await sleep(step); fs.mkdirSync(path.join(process.env.FORGEAI_DRAFTS_DIR, `cb-${draftId}`), { recursive: true }); fs.writeFileSync(path.join(process.env.FORGEAI_DRAFTS_DIR, `cb-${draftId}`, 'metadata.json'), '{}'); }
done(`Draft cb-${draftId}. Weakest: the ending is flat.`);
