// The graphics card's line (two at once, owner 2026-12-10). claude-max · claude-opus-5-5 · 2026-12-11.
// The fence (guard.js) wraps every command that puts work on the card (Blender, a voice take, a script that starts Blender) as
//   node card.js <queueDir> <jobId> <the command, base64url>   (run with bash -c)
// This program stands in the line, runs the command when its turn comes and leaves the line when the command ends. The turn is held by a
// live process (this one), not guessed from the process list, so it lasts exactly as long as the command, in the background too.
//
// The line is one small file per waiter in <queueDir>/_card/: <at>-<pid>.json. The holder is the oldest entry whose process is alive.
// A waiter writes its entry first and looks second, after a short pause, so of two that come in the same moment each sees the other and the
// older goes first. An entry whose process is gone (killed with its session) is ignored and removed by whoever sees it.
// The fence refuses a card command with a lone & in it, since that work would outlive its turn. ponytail: a job script that starts Blender with
// Popen and does not wait for it still gives the card back early; if that ever bites, wait here for the command's whole process tree.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const CARD_WAIT_MS = 100_000; // under the Bash tool's own 2-minute default, so the author reads the "busy" words instead of a timeout
const LOOK_MS = 300; // the pause between writing an entry and reading the line
const POLL_MS = 3000;
export const MAX_HOLD_MS = 4 * 60 * 60 * 1000; // an entry older than a whole session is dead, whatever its process number now belongs to

const dirOf = (queueDir) => path.join(queueDir, '_card');
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** The live entries, oldest first. Dead ones are removed on the way. */
export function line(queueDir, { isAlive = alive, now = Date.now } = {}) {
  const dir = dirOf(queueDir);
  let names = []; try { names = fs.readdirSync(dir); } catch { return []; }
  const out = [];
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    let e = null; try { e = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); } catch { continue; } // being written: seen next time
    if (!Number.isInteger(e?.pid) || !isAlive(e.pid) || now() - e.made > MAX_HOLD_MS) { try { fs.unlinkSync(path.join(dir, name)); } catch { /* gone */ } continue; }
    out.push({ ...e, name });
  }
  return out.sort((a, b) => a.at - b.at || a.pid - b.pid);
}

/** Stand in the line. Returns the entry's file name. `at` 0 goes to the front (the dashboard holding the card while it stops a voice take). */
export function join(queueDir, owner, { pid = process.pid, at = Date.now(), made = Date.now() } = {}) {
  fs.mkdirSync(dirOf(queueDir), { recursive: true });
  const name = `${String(at).padStart(13, '0')}-${pid}-${owner}.json`;
  const tmp = path.join(dirOf(queueDir), `${name}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify({ owner, pid, at, made }));
  fs.renameSync(tmp, path.join(dirOf(queueDir), name));
  return name;
}
export const leave = (queueDir, name) => { try { fs.unlinkSync(path.join(dirOf(queueDir), name)); } catch { /* gone */ } };
/** Every entry of one job (the dashboard, when that job has ended). */
export function leaveAll(queueDir, owner) {
  let names = []; try { names = fs.readdirSync(dirOf(queueDir)); } catch { return; }
  for (const n of names) if (n.endsWith(`-${owner}.json`)) leave(queueDir, n);
}

/** Wait for the turn. Resolves null when the card is ours, or the owner that held it the whole time. The entry stays only when it is ours. */
export async function waitTurn(queueDir, owner, { waitMs = CARD_WAIT_MS, pid = process.pid, wait = sleep, now = Date.now } = {}) {
  const name = join(queueDir, owner, { pid, at: now(), made: now() });
  const until = now() + waitMs;
  await wait(LOOK_MS);
  for (;;) {
    // The card is a video's, not a command's: this video's own commands (parallel render workers) share its turn, as long as no other video
    // waits in between, so a video that keeps sending commands never shuts the other one out.
    const all = line(queueDir, { now }); const at = all.findIndex((e) => e.name === name);
    const ahead = at < 0 ? all : all.slice(0, at);
    const other = ahead.find((e) => e.owner !== owner);
    if (!other) return { name, busy: null };
    if (now() >= until) { leave(queueDir, name); return { name: null, busy: other.owner }; }
    await wait(POLL_MS);
  }
}

// The command travels as base64url: Git Bash rewrites arguments that look like paths (/c/..., /forgeai/...) on their way to node, and this
// alphabet has no slash in it. The bash that runs it is the one the session's own Bash tool uses (Git Bash comes first on its PATH).
export const encodeCommand = (command) => Buffer.from(String(command), 'utf8').toString('base64url');

// ---- `node card.js <queueDir> <jobId> <command as base64url>` ---------------------------------------------------------------------------
async function main() {
  const [queueDir, owner, encoded] = process.argv.slice(2);
  const prog = 'bash'; const args = ['-c', Buffer.from(encoded, 'base64url').toString('utf8')];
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
