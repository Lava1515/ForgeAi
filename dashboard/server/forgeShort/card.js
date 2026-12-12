// The graphics card's line (two at once, owner 2026-12-10). claude-max · claude-opus-5-5 · 2026-12-11.
// The fence (guard.js) wraps every command that puts work on the card (Blender, a voice take, a script that starts Blender) as
//   node card.js <queueDir> <jobId> <the command, base64url>   (run with Git Bash: bash -c)
// This program stands in the line, runs the command when its turn comes and leaves the line when the command ends. The turn is held by a
// live process (this one), not guessed from the process list, so it lasts exactly as long as the command, in the background too.
//
// The line is one small file per waiter in <queueDir>/_card/, named by its place: 000000000007.json. A place is taken by creating that file
// exclusively (one creator wins, the other takes the next number), so the order is the order of arrival even when a waiter stalls. The
// dashboard's own entries (0-<pid>-<job>.json) stand in front of all. The card belongs to the video of the first live entry; that video's
// other commands share its turn while no other video waits in between. An entry whose process is gone is removed by whoever sees it.
// ponytail, known limits (Codex review 2026-12-11, accepted by the supervisor): the turn ends when the wrapper ends, so (a) a voice take that
// goes on inside the container after the Bash tool killed its wrapper on a timeout, (b) a script that starts Blender detached and exits, and
// (c) a process number Windows gave again to another program, all count wrongly. Worst case: two renders share the card for a while and run
// slower, or a waiter is refused and asks again. If that bites, track the workload itself (container process list, the command's process tree).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const CARD_WAIT_MS = 100_000; // under the Bash tool's own 2-minute default, so the author reads the "busy" words instead of a timeout
const POLL_MS = 3000;
export const MAX_HOLD_MS = 4 * 60 * 60 * 1000; // an entry older than a whole session is dead, whatever its process number now belongs to

const dirOf = (queueDir) => path.join(queueDir, '_card');
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** The live entries, oldest first. Dead ones are removed on the way. */
const placeOf = (name) => parseInt(name, 10);
export function line(queueDir, { isAlive = alive, now = Date.now } = {}) {
  const dir = dirOf(queueDir);
  const names = fs.readdirSync(dir).filter((n) => n.endsWith('.json') && Number.isFinite(placeOf(n))); // a folder that cannot be read throws: not "free"
  const out = [];
  for (const name of names) {
    const file = path.join(dir, name);
    let e = null; try { e = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* just created, not written yet */ }
    if (!e) {
      let young = false; try { young = now() - fs.statSync(file).mtimeMs < 10_000; } catch { continue; }
      if (young) { out.push({ owner: '?', pid: null, name }); continue; } // holds its place: someone owns it
      try { fs.unlinkSync(file); } catch { /* gone */ } continue;
    }
    if (!Number.isInteger(e.pid) || !isAlive(e.pid) || now() - e.made > MAX_HOLD_MS) { try { fs.unlinkSync(file); } catch { /* gone */ } continue; }
    out.push({ ...e, name });
  }
  return out.sort((a, b) => placeOf(a.name) - placeOf(b.name));
}

/** Stand in the line: take the next free place. Returns the entry's file name. `front`: the dashboard holding the card for a job it stops. */
export function join(queueDir, owner, { pid = process.pid, front = false, made = Date.now() } = {}) {
  const dir = dirOf(queueDir);
  fs.mkdirSync(dir, { recursive: true });
  const body = JSON.stringify({ owner, pid, made });
  if (front) { const name = `0-${pid}-${owner}.json`; fs.writeFileSync(path.join(dir, name), body); return name; }
  for (let tries = 0; tries < 200; tries += 1) {
    const top = Math.max(0, ...fs.readdirSync(dir).map(placeOf).filter(Number.isFinite));
    const name = `${String(top + 1).padStart(12, '0')}.json`;
    try { fs.writeFileSync(path.join(dir, name), body, { flag: 'wx' }); return name; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  throw new Error('could not take a place in the card line');
}
export const leave = (queueDir, name) => { try { fs.unlinkSync(path.join(dirOf(queueDir), name)); } catch { /* gone */ } };
/** Every entry of one job (the dashboard, when that job has ended). */
export function leaveAll(queueDir, owner) {
  let names = []; try { names = fs.readdirSync(dirOf(queueDir)); } catch { return; }
  for (const n of names) { try { if (JSON.parse(fs.readFileSync(path.join(dirOf(queueDir), n), 'utf8')).owner === owner) leave(queueDir, n); } catch { /* not ours to judge */ } }
}

/** Wait for the turn. Resolves null when the card is ours, or the owner that held it the whole time. The entry stays only when it is ours. */
export async function waitTurn(queueDir, owner, { waitMs = CARD_WAIT_MS, pid = process.pid, wait = sleep, now = Date.now } = {}) {
  const name = join(queueDir, owner, { pid, made: now() });
  const until = now() + waitMs;
  for (;;) {
    // The card is a video's, not a command's: this video's own commands (parallel render workers) share its turn, as long as no other video
    // waits in between, so a video that keeps sending commands never shuts the other one out.
    let all = null; try { all = line(queueDir, { now }); } catch { /* unreadable: count it as busy */ }
    const at = all ? all.findIndex((e) => e.name === name) : -1;
    const ahead = !all ? [{ owner: 'unknown' }] : at < 0 ? all : all.slice(0, at);
    const other = ahead.find((e) => e.owner !== owner);
    if (!other) return { name, busy: null };
    if (now() >= until) { leave(queueDir, name); return { name: null, busy: other.owner }; }
    await wait(POLL_MS);
  }
}

// The command travels as base64url: Git Bash rewrites arguments that look like paths (/c/..., /forgeai/...) on their way to node, and this
// alphabet has no slash in it. The bash that runs it is the one the session's own Bash tool uses (Git Bash comes first on its PATH).
export const encodeCommand = (command) => Buffer.from(String(command), 'utf8').toString('base64url');

// The bash that runs a command: Git Bash, always. A bare "bash" depends on PATH, and on a default Windows PATH it is WSL's bash, where the
// command fails with 127 (codex review 2026-12-12). Claude Code's own setting for its Git Bash comes first, then the usual install folders.
export function gitBash(env = process.env, { platform = process.platform, exists = fs.existsSync } = {}) {
  if (platform !== 'win32') return 'bash';
  const roots = [env.ProgramFiles, env.ProgramW6432, env['ProgramFiles(x86)'], 'C:/Program Files'].filter(Boolean);
  return [env.CLAUDE_CODE_GIT_BASH_PATH, ...roots.map((r) => path.join(r, 'Git', 'bin', 'bash.exe'))].find((p) => p && exists(p)) ?? null;
}

// ---- `node card.js <queueDir> <jobId> <command as base64url>` ---------------------------------------------------------------------------
async function main() {
  const [queueDir, owner, encoded] = process.argv.slice(2);
  const prog = gitBash(); const args = ['-c', Buffer.from(encoded, 'base64url').toString('utf8')];
  if (!prog) { process.stderr.write('Git Bash was not found (set CLAUDE_CODE_GIT_BASH_PATH to its bash.exe, or install Git for Windows in Program Files).\n'); process.exit(127); }
  const { name, busy } = await waitTurn(queueDir, owner);
  if (!name) {
    process.stderr.write(`The graphics card is busy with another video (${busy}). Two videos are made at once and take turns on the card: this is normal and clears by itself, usually within a few minutes. Wait about a minute, or do work that needs no card, then give exactly this command again. Do not change the command to get around it, do not render on the processor instead, and do not stop any process.\n`);
    process.exit(75);
  }
  const child = spawn(prog, args, { stdio: 'inherit', windowsHide: true });
  const done = (code) => { leave(queueDir, name); process.exit(code ?? 1); };
  child.on('error', (e) => { process.stderr.write(`${e.message}\n`); done(127); });
  child.on('close', (code) => done(code));
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) await main();
