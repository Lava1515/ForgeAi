// The fence of a "Make a short" session (forgeShort/guard.js): what it lets the skill do, and the accidents of 2026-11-20 it must stop.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPolicy, decide, descendantsOf, checkUrl } from '../forgeShort/guard.js';

const ROOT = 'C:/code/ForgeAi';
const JOB = `${ROOT}/output/agent-jobs/fs-1121-bee`;
const policy = buildPolicy({ jobId: 'fs-1121-bee', draftId: 'hm-1121-bee', jobDir: JOB, repoRoot: ROOT, sessionId: 's', rootPid: 100, home: 'C:/Users/Lava' });
const deps = (files = {}, own = [101, 102]) => ({ readFile: (p) => { if (p in files) return files[p]; throw new Error('missing'); }, ownDescendants: () => new Set(own), escapesByLink: () => false });
const bash = (command, d = deps()) => decide({ tool_name: 'Bash', tool_input: { command } }, policy, d);
const BLENDER = '"C:/Program Files/Blender Foundation/Blender 5.2/blender.exe"';

test('what the skill itself runs is allowed', () => {
  const script = `${JOB}/src/build_and_render.py`.toLowerCase();
  const ok = [
    `${BLENDER} -b --factory-startup -P ${JOB}/src/build_and_render.py -- --out ${JOB}/frames --start 0 --end 90`,
    `MSYS_NO_PATHCONV=1 docker exec forgeai-narrative python3 /forgeai/.claude/skills/forge-short/tools/voice.py /forgeai/output/agent-jobs/fs-1121-bee/voice/request.json`,
    `MSYS_NO_PATHCONV=1 docker exec forgeai-narrative ffmpeg -y -framerate 30 -i /forgeai/output/agent-jobs/fs-1121-bee/final_frames/o_%04d.jpg -i /forgeai/output/agent-jobs/fs-1121-bee/audio/mix.wav -af "loudnorm=I=-14:TP=-1.5:LRA=11" -movflags +faststart /forgeai/output/agent-jobs/fs-1121-bee/final.mp4`,
    'nvidia-smi --query-gpu=memory.used,utilization.gpu --format=csv,noheader',
    `python ${ROOT}/.claude/skills/forge-short/tools/to_draft.py ${JOB} --id hm-1121-bee --by claude-sonnet-5-5 --channel default`,
    `python ${ROOT}/.claude/skills/forge-short/tools/sheet.py ${JOB}/test1 ${JOB}/sheet1.jpg 5 200`,
    `ls ${ROOT}/output/drafts`, `cat ${ROOT}/output/drafts/cb-x/metadata.json`, `cat ${ROOT}/licenses/register.json | head -20`,
    `cp ${ROOT}/.claude/skills/forge-short/example-bees/timeline.py src/timeline.py`,
    "date '+%Y-%m-%d %H:%M %z'", 'echo hi > notes.txt', 'rm -rf frames_test', `mkdir -p ${JOB}/voice`, 'sleep 30 && ls frames | wc -l',
    'ffprobe -v error -show_streams final.mp4 2>&1 | head', 'git status', 'ls -la', 'python src/timeline.py > /dev/null 2>&1',
  ];
  for (const cmd of ok) assert.equal(bash(cmd, deps({ [script]: 'import bpy\nout = "C:/code/ForgeAi/output/agent-jobs/fs-1121-bee/frames"' })), null, cmd);
});

test('killing programs by name is refused, killing a process this session started is allowed', () => {
  for (const cmd of ['taskkill /IM bash.exe /F', 'taskkill /F /IM blender.exe', 'Stop-Process -Name blender', 'Get-Process blender | Stop-Process', 'pkill blender',
    'killall bash', 'powershell -Command "Stop-Process -Name bash"', 'taskkill /PID 999 /F', 'kill 999', 'wmic process where name="bash.exe" delete', 'cmd /c taskkill /IM bash.exe']) {
    assert.match(bash(cmd), /./, cmd);
  }
  assert.equal(bash('taskkill /PID 101 /T /F'), null);
  assert.equal(bash('Stop-Process -Id 102 -Force'), null);
  assert.equal(bash('kill 101'), null);
  assert.equal(bash('kill $!'), null);
  assert.match(bash('taskkill /PID 101 /F', deps({}, [])), /not started by this session/); // process list unknown: closed
});

test('nothing is written outside the job folder: the files that landed in C:\\ last night', () => {
  for (const cmd of ['echo x > C:/test.txt', 'echo x > /c/test.txt', 'echo x >> C:\\test.txt', `echo x > ${ROOT}/dashboard/x.txt`, 'echo x > ../../../x.txt',
    `cp a.txt ${ROOT}/dashboard/x`, `rm -rf ${ROOT}/dashboard`, 'rm -rf ../..', 'rm -rf .', 'rm -rf /', 'mkdir C:/tmp-x', 'mkdir -p /c/x', `mv ${JOB}/a.txt C:/x`, 'tee C:/x.txt',
    `python -c "open('C:/test.txt','w')"`, `${BLENDER} -b -o C:/render_ -f 1`, 'python src/x.py C:/out', 'rm -rf $HOME/x', 'touch $TEMP/x', `cd ${ROOT}`, 'cd C:/']) {
    assert.match(bash(cmd), /./, cmd);
  }
  assert.equal(bash(`rm -rf ${JOB}/frames`), null);
});

test('the uploader, publishing, git changes, downloads and installs are refused', () => {
  for (const cmd of ['node uploader/server/index.js', 'cd uploader && npm start', 'curl http://localhost:3100/', 'curl -X POST http://127.0.0.1:3000/api/uploader/send/cb-x',
    'ls output/uploader-share', 'git commit -m x', 'git push', 'git add .', 'git checkout main', 'git clean -fd', 'pip install requests', 'python -m pip install x', 'npm install', 'winget install x',
    'docker restart forgeai-narrative', 'docker compose up -d', 'docker run --rm alpine ls', 'docker stop forgeai-narrative', 'docker cp x forgeai-narrative:/forgeai/output/y',
    'docker exec forgeai-narrative rm -rf /forgeai/output', 'docker exec -u root forgeai-narrative ls', 'docker exec forgeai-narrative bash -c "ls"', 'docker exec other ls',
    'docker exec forgeai-narrative python3 /forgeai/dashboard/server/app.js', 'docker exec forgeai-narrative python3 -c "print(1)"', 'docker exec forgeai-narrative ls /forgeai/data/claude',
    'docker exec forgeai-narrative python3 /forgeai/.claude/skills/forge-short/tools/voice.py /forgeai/output/agent-jobs/someone-else/voice/request.json',
    'Invoke-WebRequest https://example.com', 'bash -c "ls"', 'node x.js', 'eval ls', 'powershell -EncodedCommand AAAA', 'find . -delete', 'sed -i s/a/b/ C:/x.txt']) {
    assert.match(bash(cmd), /./, cmd);
  }
});

test('to_draft.py is called only with this job: its folder, its draft id and its channel', () => {
  const to = `python ${ROOT}/.claude/skills/forge-short/tools/to_draft.py`;
  assert.match(bash(`${to} ${JOB} --id hm-1121-other --by x`), /--id hm-1121-bee/);
  assert.match(bash(`${to} ${ROOT}/output/agent-jobs/fs-1120-other --id hm-1121-bee --by x`), /own job folder/);
  assert.match(bash(`${to} ${JOB} --id hm-1121-bee --by x --channel other`), /--channel default/);
  assert.match(bash(`${to} ${ROOT}/output/agent-jobs/hm-1121-bee --id hm-1121-bee --by x`), /own job folder/);
});

test('a script the session wrote is read before it runs: uploader, killing, network, paths outside', () => {
  const script = `${JOB}/src/x.py`.toLowerCase();
  const run = (text) => bash(`python ${JOB}/src/x.py`, deps({ [script]: text }));
  assert.equal(run('import bpy\nprint(1)'), null);
  assert.match(run('import os\nos.system("taskkill /IM bash.exe")'), /stop processes/);
  assert.match(run('import requests'), /network/);
  assert.match(run('open("http://localhost:3100/")'), /uploader/);
  assert.match(run('open("C:/test.txt","w")'), /outside your job folder/);
  assert.match(run('p="/c/Users/Lava/x"'), /outside your job folder/);
  assert.equal(run(`p="${BLENDER.slice(1, -1)}"; q="${ROOT}/blender_worker/codebuilt/library.py"`), null);
});

test('file tools: write only in the job folder, never read logins or the uploader', () => {
  const d = (tool_name, tool_input) => decide({ tool_name, tool_input }, policy, deps());
  assert.equal(d('Write', { file_path: `${JOB}/src/a.py` }), null);
  assert.equal(d('Write', { file_path: 'src/a.py' }), null); // relative to the job folder
  assert.equal(d('Edit', { file_path: `${JOB}/MAKING-OF.md` }), null);
  for (const file of ['C:/x.txt', `${ROOT}/dashboard/server/app.js`, `${ROOT}/output/drafts/cb-x/metadata.json`, `${ROOT}/output/agent-jobs/hm-1121-bee/a`, '../x.txt', '../../fs-other/a', `${JOB}/../a.txt`, '/c/x.txt']) {
    assert.match(d('Write', { file_path: file }), /job folder/, file);
  }
  assert.equal(d('Read', { file_path: `${ROOT}/.claude/skills/forge-short/SKILL.md` }), null);
  assert.equal(d('Read', { file_path: `${ROOT}/blender_worker/codebuilt/library.py` }), null);
  for (const file of [`${ROOT}/.env`, `${ROOT}/data/claude/.claude.json`, `${ROOT}/data/uploader/handover.key`, `${ROOT}/uploader/server/index.js`, 'C:/Users/Lava/.ssh/id_rsa', '../../../.env']) {
    assert.match(d('Read', { file_path: file }), /not allowed/, file);
  }
  assert.equal(d('Grep', { pattern: 'x', path: `${ROOT}/output/drafts` }), null);
  assert.match(d('Grep', { pattern: 'x', path: 'C:/Users' }), /not allowed/);
  assert.match(d('Glob', { pattern: 'C:/Users/**/*.txt' }), /not allowed/);
  assert.match(d('Task', { prompt: 'x' }), /not available/); // no subagents
  assert.equal(d('Skill', { skill: 'forge-short' }), null);
});

test('web pages: public only, never the dashboard, the uploader or the local network', () => {
  assert.equal(checkUrl('https://en.wikipedia.org/wiki/Bee'), null);
  for (const url of ['http://localhost:3000/api/uploader/status/x', 'http://127.0.0.1:3100/', 'https://192.168.1.5/', 'http://host.docker.internal:5050/', 'http://nas/share', 'file:///c:/x', 'https://[::1]/']) assert.match(checkUrl(url), /./, url);
});

test('the process list: only what hangs below the session process counts', () => {
  const rows = [[1, 0], [100, 1], [101, 100], [102, 101], [200, 1], [201, 200]];
  assert.deepEqual([...descendantsOf(100, rows)].sort(), [101, 102]);
  assert.equal(descendantsOf(null, rows).size, 0);
});

// ---- the hook as the CLI runs it (a separate process; exit code 2 refuses) and the real Windows argv ----------------------------------------
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildSettings, cliCommand, forgeShortArgv, TOOLS } from '../forgeShort/cli.js';

const guardFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../forgeShort/guard.js');
const scratchRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../output/temp'); fs.mkdirSync(scratchRoot, { recursive: true }); // a fresh checkout has none
const scratch = fs.mkdtempSync(path.join(scratchRoot, 'guard-'));
const policyFile = path.join(scratch, 'policy.json');
fs.writeFileSync(policyFile, JSON.stringify(policy));
const hook = (input, file = policyFile) => spawnSync(process.execPath, [guardFile, file], { input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8' });

test('as a process: allowed -> exit 0; refused -> exit 2 with the reason; anything it cannot check -> exit 2 (fails closed)', () => {
  assert.equal(hook({ tool_name: 'Bash', tool_input: { command: 'date' } }).status, 0);
  const refused = hook({ tool_name: 'Bash', tool_input: { command: 'taskkill /IM bash.exe /F' } });
  assert.equal(refused.status, 2); assert.match(refused.stderr, /never stop a process by its program name/);
  assert.equal(hook({ tool_name: 'Write', tool_input: { file_path: 'C:/x.txt' } }).status, 2);
  assert.equal(hook('not json').status, 2);
  assert.equal(hook({ tool_name: 'Bash', tool_input: { command: 'date' } }, path.join(scratch, 'missing.json')).status, 2);
});

test('the argv the CLI is started with is accepted by the Windows shell rule, and offers no agent or scheduling tools', () => {
  const argv = forgeShortArgv({ model: 'sonnet', sessionId: '0f6c1a52-3b7d-4b8e-9a31-5c2d7e9f1a44', settingsFile: 'C:/code/ForgeAi/output/agent-jobs/_forge-short-queue/fs-1121-x.settings.json' });
  const cmd = cliCommand(argv, { platform: 'win32' });
  assert.equal(cmd.shell, true);
  assert.ok(cmd.args.includes(`"${TOOLS.join(',')}"`));
  for (const banned of ['Task', 'Agent', 'Monitor', 'ScheduleWakeup', 'CronCreate', 'SendMessage', 'EnterWorktree']) assert.ok(!TOOLS.includes(banned), banned);
  assert.throws(() => forgeShortArgv({ model: 'gpt-4', sessionId: '0f6c1a52-3b7d-4b8e-9a31-5c2d7e9f1a44', settingsFile: 'x' }), /Invalid model/);
  assert.throws(() => cliCommand(['--settings', 'C:/a b; rm -rf x'], { platform: 'win32' }), /not safe/);
  const settings = buildSettings({ guardFile, policyFile });
  assert.equal(settings.hooks.PreToolUse[0].matcher, '*'); assert.ok(!settings.permissions.allow.some((r) => /^(?:Write|Edit)/.test(r)));
});

test('a program written in the command (heredoc, multi-line quotes) is judged as a program, not line by line', () => {
  const heredoc = (body) => `cat > src/x.py <<'EOF'\n${body}\nEOF`;
  assert.equal(bash(heredoc('net = 3\nsc = net + 1\nreg = [1]\nprint(net)')), null);   // lines that start like program names are code here
  assert.equal(bash(`python - <<'EOF'\nimport json\nprint(json.dumps({"a": 1}))\nEOF`), null);
  assert.equal(bash(`python -c "import json\nprint(json.dumps({'net': 1}))"`), null);
  assert.match(bash(heredoc('import os\nos.system("taskkill /IM bash.exe")')), /stop processes/);
  assert.match(bash(heredoc('open("C:/test.txt", "w")')), /outside your job folder/);
  assert.match(bash(heredoc('import socket')), /network/);
  assert.match(bash(`echo ok\ntaskkill /IM bash.exe`), /program name/); // a plain second line is still a command
});

// ---- agy review, 2026-11-21: four holes in the guard, each with the case the reviewer gave ----------------------------------------
test('review: a script that climbs out of the job folder with ../ is refused', () => {
  const script = `${JOB}/src/clean.py`.toLowerCase();
  for (const body of ['import shutil\nshutil.rmtree("../../../dashboard")', 'open("../../../CLAUDE.md", "w").write("x")']) {
    assert.match(bash(`python ${JOB}/src/clean.py`, deps({ [script]: body })), /outside your job folder/, body);
  }
  assert.equal(bash(`python ${JOB}/src/clean.py`, deps({ [script]: 'open("./frames/a.txt", "w")\nopen("../fs-1121-bee/notes.txt", "w")' })), null);
});

test('review: docker exec cannot read or write outside the job folder through -w, relative names or non-/forgeai paths', () => {
  const D = 'MSYS_NO_PATHCONV=1 docker exec';
  for (const cmd of [
    `${D} -w /forgeai/data/claude forgeai-narrative cat .claude.json`,
    `${D} forgeai-narrative cat /proc/1/environ`,
    `${D} -w /forgeai/output/drafts forgeai-narrative ffmpeg -i /forgeai/output/agent-jobs/fs-1121-bee/final.mp4 -y evil.mp4`,
    `${D} forgeai-narrative ffmpeg -i /forgeai/output/agent-jobs/fs-1121-bee/final.mp4 -y evil.mp4`,
    `${D} forgeai-narrative ls /etc`,
  ]) assert.match(bash(cmd), /./, cmd);
  assert.equal(bash(`${D} -w /forgeai/output/agent-jobs/fs-1121-bee forgeai-narrative ffprobe -v error -show_streams /forgeai/output/agent-jobs/fs-1121-bee/final.mp4`), null);
});

test('review: a script run inside the container is read before it runs', () => {
  const script = `${JOB}/src/audio.py`.toLowerCase();
  const cmd = 'MSYS_NO_PATHCONV=1 docker exec forgeai-narrative python3 /forgeai/output/agent-jobs/fs-1121-bee/src/audio.py';
  assert.match(bash(cmd, deps({ [script]: 'import urllib.request\nurllib.request.urlopen("http://example.com")' })), /network/);
  assert.equal(bash(cmd, deps({ [script]: 'import numpy as np\nprint(np.zeros(3))' })), null);
});

test('review: a single & does not hide the next command, and redirects with & still work', () => {
  for (const cmd of ['echo starting & git checkout main', 'sleep 1 & npm install left-pad', 'echo a & taskkill /IM bash.exe /F']) assert.match(bash(cmd), /./, cmd);
  for (const cmd of ['python src/timeline.py > /dev/null 2>&1', 'ls frames 2>&1 | wc -l', 'sleep 5 &']) assert.equal(bash(cmd), null, cmd);
});

test('review: a heredoc with Windows line ends is still read as a program, not as commands', () => {
  assert.equal(bash("cat > src/test.py <<'EOF'\r\nnet = 10\r\nreg = 1\r\nEOF"), null);
  assert.match(bash("cat > src/test.py <<'EOF'\r\nimport socket\r\nEOF"), /network/);
});

// ---- the owner's Blender craft skills (outside the repository): readable, never writable --------------------------------------------------
const SKILLS = 'C:/Users/Lava/.claude/skills';
const craftPolicy = buildPolicy({ jobId: 'fs-1121-bee', draftId: 'hm-1121-bee', jobDir: JOB, repoRoot: ROOT, sessionId: 's', rootPid: 100, home: 'C:/Users/Lava', skillZones: [SKILLS] });
const askCraft = (tool_name, tool_input, d = deps()) => decide({ tool_name, tool_input }, craftPolicy, d);

test('the craft skills can be read and listed, and nothing can be written there', () => {
  const file = `${SKILLS}/blender-materials/SKILL.md`;
  assert.equal(askCraft('Read', { file_path: file }), null);
  assert.equal(askCraft('Read', { file_path: file.replace(/\//g, '\\') }), null); // Windows slashes
  assert.equal(askCraft('Glob', { path: SKILLS, pattern: '*/SKILL.md' }), null);
  assert.equal(askCraft('Grep', { path: `${SKILLS}/lookdev`, pattern: 'roughness' }), null);
  assert.equal(askCraft('Bash', { command: `cat ${file} | head -80` }), null);
  assert.equal(askCraft('Bash', { command: `ls ${SKILLS}/blender-lighting` }), null);
  // Writing, editing, deleting, moving, copying in, redirecting in, handing the folder to a program, changing into it: all refused.
  assert.match(askCraft('Write', { file_path: file, content: 'x' }), /only inside your job folder/);
  assert.match(askCraft('Write', { file_path: `${SKILLS}/new-skill/SKILL.md`, content: 'x' }), /only inside your job folder/);
  assert.match(askCraft('Edit', { file_path: file, old_string: 'a', new_string: 'b' }), /only inside your job folder/);
  assert.match(askCraft('Write', { file_path: `${JOB}/../../../../Users/Lava/.claude/skills/lookdev/SKILL.md`, content: 'x' }), /only inside your job folder/);
  for (const cmd of [`echo x > ${file}`, `echo x >> ${file}`, `rm ${file}`, `rm -rf ${SKILLS}/lookdev`, `mv ${file} ${JOB}/x.md`, `cp ${JOB}/a.md ${SKILLS}/lookdev/SKILL.md`,
    `sed -i s/a/b/ ${file}`, `tee ${file}`, `touch ${SKILLS}/x`, `mkdir ${SKILLS}/new`, `cd ${SKILLS}`, `python ${JOB}/src/x.py ${SKILLS}`, `${BLENDER} -b -o ${SKILLS}/render_ -f 1`]) {
    assert.match(askCraft('Bash', { command: cmd }), /./, cmd);
  }
  // The rest of the owner's folders stay closed: the permissions file, the login, other users' files.
  for (const p of ['C:/Users/Lava/.claude/settings.json', 'C:/Users/Lava/.claude.json', 'C:/Users/Lava/.claude/.credentials.json', 'C:/Users/Other/.claude/skills/lookdev/SKILL.md', 'C:/Users/Lava/.claude/skills/../settings.json']) {
    assert.match(askCraft('Read', { file_path: p }), /not allowed/, p);
  }
  // Without the zone (the repository's own policy) the same read is refused: nothing outside the repository is open by default.
  assert.match(decide({ tool_name: 'Read', tool_input: { file_path: file } }, policy, deps()), /not allowed/);
});

test('the prompt names each craft skill file, says to read them, and asks for full literal paths', async () => {
  const { buildPrompt } = await import('../forgeShort/cli.js');
  const { craftSkillFiles, skillZonesOf, CRAFT_SKILLS } = await import('../forgeShort/craftSkills.js');
  const job = { id: 'fs-1121-bee', draftId: 'hm-1121-bee', sentence: 'What if bees vanished?', options: { model: 'sonnet', route: 'auto', length: 30, voice: 'auto', channel: 'default' } };
  const have = new Set([`${SKILLS}/blender-materials/SKILL.md`, `${SKILLS}/lookdev/SKILL.md`, 'D:/second/blender-lighting/SKILL.md']);
  const files = craftSkillFiles({ roots: [SKILLS, 'D:/second'], exists: (f) => have.has(f) });
  assert.deepEqual(files.map((f) => f.name), ['blender-materials', 'blender-lighting', 'lookdev']);
  assert.deepEqual(skillZonesOf(files).sort(), ['C:/Users/Lava/.claude/skills', 'D:/second']);
  assert.equal(CRAFT_SKILLS.length, 19);
  const prompt = buildPrompt({ job, root: ROOT, craftSkills: files });
  for (const f of files) assert.ok(prompt.includes(`- ${f.name}: ${f.file}`), f.name);
  assert.match(prompt, /Skill tool cannot load them, so read them with the Read tool/);
  assert.match(prompt, /no shell variables or ~ in a path/);
  assert.match(prompt, /no `cd` out of your job folder/);
  assert.match(prompt, /no `sh`/);
  // Nothing found on this machine: the prompt does not promise files that are not there.
  assert.doesNotMatch(buildPrompt({ job, root: ROOT, craftSkills: [] }), /Craft skills\./);
});

// ---- the graphics card: two videos take turns (2026-12-10, real lock 2026-12-11) ------------------------------------------------------------
import { line, join, leave, leaveAll, waitTurn } from '../forgeShort/card.js';
const REAL_VOICE = 'MSYS_NO_PATHCONV=1 docker exec forgeai-narrative python3 /forgeai/.claude/skills/forge-short/tools/voice.py /forgeai/output/agent-jobs/fs-1121-bee/voice/request.json 2>&1 | tail -15';

test('the card: which commands run inside its line', () => {
  const runner = `${JOB}/src/render_all.py`;
  const files = { [runner.toLowerCase()]: `import subprocess\nBLENDER = r"C:/Program Files/Blender Foundation/Blender 5.2/blender.exe"\nsubprocess.run([BLENDER, "-b", "-P", "src/build_and_render.py"])\n`,
    [`${JOB}/src/timeline.py`.toLowerCase()]: 'import json\nprint(json.dumps({"a": 1}))\n' };
  const heavy = (cmd) => { let h = false; const why = bash(cmd, { ...deps(files), onHeavy: () => { h = true; } }); return [why, h]; };
  for (const cmd of [`${BLENDER} -b --factory-startup -P ${JOB}/src/build_and_render.py`, 'blender -b --factory-startup -P src/build_and_render.py', REAL_VOICE, `python ${runner}`]) assert.deepEqual(heavy(cmd), [null, true], cmd);
  for (const cmd of [`python ${JOB}/src/timeline.py`, 'ffmpeg -y -i final_frames/o_%04d.jpg final.mp4', 'nvidia-smi --query-gpu=memory.used --format=csv,noheader', 'ls frames | wc -l']) assert.deepEqual(heavy(cmd), [null, false], cmd);
  assert.match(heavy('blender -b -P src/a.py > log.txt 2>&1 &')[0], /background with &/);
  assert.deepEqual(heavy('blender -b -P src/a.py > log.txt 2>&1 && ls'), [null, true], '&& and 2>&1 are not a background &');
  const [why, h] = heavy('rm -rf C:/x && blender -b x.blend'); assert.ok(why && !h, 'a refused command is refused, not wrapped');
});

test('as a process: a card command comes back wrapped in the line, with the command intact; others come back unchanged', () => {
  const cmd = `MSYS_NO_PATHCONV=1 docker exec forgeai-narrative python3 /forgeai/.claude/skills/forge-short/tools/voice.py /forgeai/output/agent-jobs/fs-1121-bee/voice/request.json 2>&1 | tail -15`;
  const r = hook({ tool_name: 'Bash', tool_input: { command: cmd, description: 'voice' } });
  assert.equal(r.status, 0);
  const out = JSON.parse(r.stdout).hookSpecificOutput;
  assert.equal(out.permissionDecision, 'allow'); assert.equal(out.updatedInput.description, 'voice');
  const m = out.updatedInput.command.match(/^node '([^']+card\.js)' '([^']+)' (fs-1121-bee) ([A-Za-z0-9_-]+)$/);
  assert.ok(m, out.updatedInput.command); assert.equal(m[2], scratch.replace(/\\/g, '/'));
  assert.equal(Buffer.from(m[4], 'base64url').toString('utf8'), cmd);
  assert.equal(hook({ tool_name: 'Bash', tool_input: { command: 'date' } }).stdout, '');
});

test('the card line: places in order of arrival; dead, too old and stalled entries; the front place; one video shares its turn', async () => {
  const q = fs.mkdtempSync(path.join(scratch, 'card-'));
  const free = (owner) => { let t = Date.now(); return waitTurn(q, owner, { waitMs: 0, now: () => t, wait: async () => {} }); };
  join(q, 'fs-1-a'); join(q, 'fs-1-dead', { pid: 999999 }); join(q, 'fs-1-b'); // the second one's process is gone (a killed session)
  assert.deepEqual(line(q).map((e) => e.owner), ['fs-1-a', 'fs-1-b']); assert.equal(fs.readdirSync(path.join(q, '_card')).length, 2, 'the dead entry is removed');
  join(q, 'fs-1-dash', { front: true }); assert.equal(line(q)[0].owner, 'fs-1-dash', 'the dashboard stands in front');
  assert.equal(line(q, { now: () => Date.now() + 5 * 60 * 60 * 1000 }).length, 0, 'older than a whole session: dead whatever its process number');
  // A place taken but not written yet (its owner stalled) still holds that place: nobody behind it starts. Ten seconds on, it is dead.
  const stalled = path.join(q, '_card', '000000000500.json'); fs.writeFileSync(stalled, '');
  assert.equal((await free('fs-1-c')).busy, '?'); assert.ok(fs.existsSync(stalled));
  const old = (Date.now() - 20_000) / 1000; fs.utimesSync(stalled, old, old);
  assert.equal((await free('fs-1-c')).busy, null); assert.ok(!fs.existsSync(stalled));
  for (const e of line(q)) leave(q, e.name);
  // Two that arrive together get two places: the later never takes the earlier's number.
  const [x, y] = [join(q, 'fs-1-x'), join(q, 'fs-1-y')]; assert.ok(parseInt(y, 10) > parseInt(x, 10));
  // Waiting: refused with the holder's name after the wait; the waiter leaves no entry behind.
  let t = Date.now(); const r = await waitTurn(q, 'fs-1-c', { waitMs: 10_000, now: () => t, wait: async (ms) => { t += ms; } });
  assert.deepEqual(r, { name: null, busy: 'fs-1-x' }); assert.ok(!line(q).some((e) => e.owner === 'fs-1-c'));
  for (const e of line(q)) leave(q, e.name);
  // One video's own commands share its turn (parallel render workers), but not past another video that waits in between.
  join(q, 'fs-1-a');
  assert.equal((await free('fs-1-a')).busy, null, 'its own second command goes at once');
  join(q, 'fs-1-b');
  assert.equal((await free('fs-1-a')).busy, 'fs-1-b', 'not past the other video waiting in between');
  leaveAll(q, 'fs-1-a'); assert.deepEqual(line(q).map((e) => e.owner), ['fs-1-b'], 'the dashboard clears one job\'s entries');
  fs.rmSync(q, { recursive: true, force: true });
});

test('the fence: inline programs that start Blender take a turn; a quoted & is not a background &; a card command too long for Windows is refused', () => {
  const heavy = (cmd) => { let h = false; const why = bash(cmd, { ...deps(), onHeavy: () => { h = true; } }); return [why, h]; };
  assert.deepEqual(heavy(`python -c "import subprocess; subprocess.run(['blender', '-b', '-P', 'src/a.py'])"`), [null, true]);
  assert.deepEqual(heavy(`blender -b -P src/a.py -- --out "${JOB}/rock&roll"`), [null, true]);
  const long = `python - <<'EOF'
import subprocess
# ${'x'.repeat(23000)}
subprocess.run(['blender', '-b', '-P', 'src/a.py'])
EOF`;
  assert.match(heavy(long)[0] ?? '', /too long to run in its turn/);
});

test('the card line for real: two wrapped commands that come at the same moment run one after the other, each with its exit code', async () => {
  const { spawn } = await import('node:child_process');
  const q = fs.mkdtempSync(path.join(scratch, 'card-run-'));
  const log = path.join(q, 'log.txt').replace(/\\/g, '/');
  const card = path.resolve(path.dirname(guardFile), 'card.js');
  const run = (id, code) => new Promise((resolve) => {
    const cmd = `echo start-${id} >> '${log}'; sleep 1; echo end-${id} >> '${log}'; exit ${code}`;
    spawn(process.execPath, [card, q, id, Buffer.from(cmd).toString('base64url')], { stdio: 'ignore' }).on('close', resolve);
  });
  assert.deepEqual(await Promise.all([run('fs-1-a', 3), run('fs-1-b', 0)]), [3, 0]);
  assert.match(fs.readFileSync(log, 'utf8').trim().split(/\s+/).join(' '), /^start-(\S+) end-\1 start-(\S+) end-\2$/, 'never both on the card at once');
  assert.equal(line(q).length, 0, 'both left the line');
  fs.rmSync(q, { recursive: true, force: true });
});
