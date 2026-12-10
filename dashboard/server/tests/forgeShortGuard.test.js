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
  assert.equal(settings.hooks.PreToolUse[0].matcher, '*');
  assert.ok(settings.hooks.PreToolUse[0].hooks[0].timeout >= 250, 'a hook that runs out of time lets the call through: it must outlast the card wait (150 s)');
  assert.ok(!settings.permissions.allow.some((r) => /^(?:Write|Edit)/.test(r)));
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

// ---- the graphics card: two videos take turns (2026-12-10) ------------------------------------------------------------------------------
// The command lines below are the real ones of a session (fs-1210-auto-3) and of the processes Windows lists for them.
import { heavyProcess, cardGate } from '../forgeShort/guard.js';

const REAL_BLENDER = `${BLENDER} -b --factory-startup -P ${JOB}/src/build_and_render.py -- --out ${JOB}/test1 --frames 5,160`;
const REAL_VOICE = 'MSYS_NO_PATHCONV=1 docker exec forgeai-narrative python3 /forgeai/.claude/skills/forge-short/tools/voice.py /forgeai/output/agent-jobs/fs-1121-bee/voice/request.json 2>&1 | tail -15';

test('the card: which commands take a turn on it', () => {
  const runner = `${JOB}/src/render_all.py`;
  const files = { [runner.toLowerCase()]: `import subprocess\nBLENDER = r"C:/Program Files/Blender Foundation/Blender 5.2/blender.exe"\nsubprocess.run([BLENDER, "-b", "-P", "src/build_and_render.py"])\n`,
    [`${JOB}/src/timeline.py`.toLowerCase()]: 'import json\nprint(json.dumps({"a": 1}))\n' };
  const asked = (cmd) => { let n = 0; const why = bash(cmd, { ...deps(files), card: () => { n += 1; return 'BUSY'; } }); return [why?.includes('BUSY') ? 'BUSY' : why, n]; };
  for (const cmd of [REAL_BLENDER, 'blender -b --factory-startup -P src/build_and_render.py', REAL_VOICE, `python ${runner}`]) assert.deepEqual(asked(cmd), ['BUSY', 1], cmd);
  for (const cmd of [`python ${JOB}/src/timeline.py`, 'ffmpeg -y -i final_frames/o_%04d.jpg final.mp4', 'nvidia-smi --query-gpu=memory.used --format=csv,noheader', 'ls frames | wc -l']) assert.deepEqual(asked(cmd), [null, 0], cmd);
  assert.match(asked('rm -rf C:/x && blender -b x.blend')[0], /./); // a refused command is refused for itself, not sent to the card
  // A running process on the card, from the command line Windows lists for it.
  for (const cmd of ['"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b --factory-startup -P C:/code/ForgeAi/output/agent-jobs/fs-1210-auto-3/src/build_and_render.py -- --out C:/code/ForgeAi/output/agent-jobs/fs-1210-auto-3/test1',
    '"C:\Program Files\Docker\Docker\resources\bin\docker.exe" exec forgeai-narrative python3 /forgeai/.claude/skills/forge-short/tools/voice.py /forgeai/output/agent-jobs/fs-1210-auto-3/voice/request.json',
    'C:\Program Files\Blender Foundation\Blender 5.2\blender.exe --background scene.blend --python x.py']) assert.equal(heavyProcess(cmd), true, cmd);
  for (const cmd of ['"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"', '"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" C:\Users\Lava\Desktop\scene.blend',
    '"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --factory-startup', 'ffmpeg -y -i a.mp4 -b:v 5M b.mp4', '"C:\Program Files\Docker\Docker\resources\bin\docker.exe" exec forgeai-narrative ffmpeg -y -i x.wav y.wav', '', null]) {
    assert.equal(heavyProcess(cmd), false, String(cmd));
  }
});

test('the card gate: free at once, waits for another video, then refuses; own processes, stale claims and voice jobs do not count', () => {
  const q = fs.mkdtempSync(path.join(scratch, 'card-'));
  const me = { ...policy, jobId: 'fs-1210-me', rootPid: 100 };
  const record = (id, body) => fs.writeFileSync(path.join(q, `${id}.json`), typeof body === 'string' ? body : JSON.stringify({ id, ...body }));
  const OTHER_BLENDER = '"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b --factory-startup -P C:/code/ForgeAi/output/agent-jobs/fs-1210-other/src/build_and_render.py';
  const run = (rows, waitMs) => {
    let t = Date.now(); let slept = 0; let looked = 0;
    const why = cardGate(me, q, { list: () => { looked += 1; return rows; }, now: () => t, sleep: (ms) => { slept += ms; t += ms; }, ...(waitMs === undefined ? {} : { waitMs }) });
    return { why, slept, looked, claim: fs.existsSync(path.join(q, 'fs-1210-me.card')) };
  };
  record('fs-1210-me', { state: 'running' }); record('fs-1210-done', { state: 'done' });
  let r = run([[500, 1, OTHER_BLENDER]]);
  assert.deepEqual([r.why, r.looked, r.slept], [null, 0, 0], 'no other video running: at once, without even listing processes');
  record('fs-1210-other', { state: 'running' });
  r = run([[500, 1, OTHER_BLENDER]]);
  assert.match(r.why, /the graphics card is busy with another video \(fs-1210-other\).*give exactly this command again/);
  assert.ok(r.slept >= 150_000, 'it waited first'); assert.equal(r.claim, false, 'a refused command leaves no claim');
  // Its own processes (below its root, or of its own job folder) are not another video.
  r = run([[100, 1, 'claude'], [101, 100, '"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b -P C:/x/y.py'], [600, 1, OTHER_BLENDER.replace(/fs-1210-other/g, 'fs-1210-me')]]);
  assert.equal(r.why, null); assert.equal(r.claim, true, 'let through: the claim stays until its own process shows');
  fs.rmSync(path.join(q, 'fs-1210-me.card'));
  // A fresh claim of the other video holds the card; a stale one does not.
  fs.writeFileSync(path.join(q, 'fs-1210-other.card'), '');
  assert.match(run([], 5000).why, /busy with another video \(fs-1210-other\)/);
  const old = (Date.now() - 60_000) / 1000; fs.utimesSync(path.join(q, 'fs-1210-other.card'), old, old);
  assert.equal(run([]).why, null); fs.rmSync(path.join(q, 'fs-1210-me.card'));
  // An unreadable record counts as a running video; a voice job's record does not (the queue never runs one beside a video).
  record('fs-1210-other', { state: 'done' }); record('fs-1210-broken', '{ not json');
  assert.match(run([[700, 1, REAL_VOICE]], 5000).why, /busy with another video \(fs-1121-bee\)/);
  record('fs-1210-broken', { state: 'running', kind: 'revoice' });
  r = run([[700, 1, REAL_VOICE]]);
  assert.deepEqual([r.why, r.looked], [null, 0]);
  fs.rmSync(q, { recursive: true, force: true });
});
