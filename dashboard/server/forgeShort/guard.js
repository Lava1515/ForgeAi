// "Make a short" fence: the policy a forge-short author session is held to, run by the Claude CLI itself before EVERY tool call
// (settings.hooks.PreToolUse -> `node guard.js <policy.json>`). claude-pro · claude-sonnet-5-5 · 2026-11-21.
//
// Why a hook and not a container fence (the old pipeline used one, now removed): a fence runs one offline container with a read-only
// root, no network, no host tools. The forge-short skill needs Blender 5.2 on the Windows host, `docker exec` into forgeai-narrative and the
// graphics card, so it cannot run in that fence. Claude Code has no OS sandbox on Windows. What is left is a policy that looks at each tool
// call before it runs. It stops the accidents of 2026-11-20 (files written to C:\, programs killed by name, the uploader started). It is a
// text check on the command, NOT a sandbox: a program that someone deliberately obfuscates can get past it. docs/forge-short-fence.md
// (and the report that came with this change) lists what is enforced by the machine and what is only said in the prompt.
//
// Fail closed: an error in here, an unreadable policy, a tool it does not know -> the call is refused (exit code 2).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const slash = (p) => String(p).replace(/\\/g, '/');
const low = (p) => slash(p).toLowerCase();
const inside = (base, p) => p === base || p.startsWith(`${base}/`);
const strictlyInside = (base, p) => p.startsWith(`${base}/`);

/** The machine-readable policy file the server writes next to the job record. */
export function buildPolicy({ jobId, draftId, jobDir, repoRoot, sessionId, rootPid = null, channel = 'default', home = '', skillZones = [] }) {
  const root = low(repoRoot);
  return {
    jobId, draftId, sessionId, rootPid, channel,
    jobDir: low(jobDir), repoRoot: root,
    // Folders any command may name (reads, and tool arguments such as an input folder). Everything else in the repo is read-only for
    // `ls`/`cat`-type commands and refused for programs that could write there.
    inputZones: ['blender_worker/codebuilt', '.claude/skills', 'licenses', 'data/trends', 'output/drafts', 'output/agent-jobs'].map((z) => `${root}/${z}`),
    // The owner's craft skills (forgeShort/craftSkills.js): outside the repository, READ-ONLY. They can be read and listed; nothing can be written there
    // (Write and Edit are refused outside the job folder, and a shell command that changes a path is refused unless it is inside the job folder).
    skillZones: skillZones.map(low),
    // Never readable by the author: logins, tokens, the hand-over key, the uploader.
    secretZones: ['.env', 'data/claude', 'data/agy', 'data/tokens', 'data/uploader', 'data/youtube_token.json', 'uploader', 'output/uploader-share'].map((z) => `${root}/${z}`),
    systemZones: ['c:/program files', 'c:/program files (x86)', 'c:/windows', 'c:/programdata',
      ...(home ? [`${low(home)}/appdata/local/microsoft/winget`, `${low(home)}/appdata/local/programs/python`] : [])],
    containerWrite: `/forgeai/output/agent-jobs/${jobId.toLowerCase()}`,
    containerRead: ['/forgeai/.claude/skills/forge-short', '/forgeai/.claude/skills', '/forgeai/blender_worker/codebuilt', '/forgeai/output/drafts', '/forgeai/data/trends', '/forgeai/licenses'],
  };
}

// ---- paths ------------------------------------------------------------------------------------------------------------------
/** A path as written by the model (Windows, Git Bash /c/..., relative to the job folder) in one lower-case slash form, or null when it cannot be known. */
export function resolvePath(raw, policy) {
  let p = slash(raw).replace(/^["']|["']$/g, '');
  if (!p || /[$%`]/.test(p) || p.startsWith('~')) return null; // variables cannot be checked here
  if (/^\/\/[A-Za-z]\//.test(p)) p = `${p[2]}:/${p.slice(4)}`;
  else if (/^\/[A-Za-z]\//.test(p) || /^\/[A-Za-z]$/.test(p)) p = `${p[1]}:/${p.slice(3)}`;
  else if (p.startsWith('/') && !/^\/\/[^/]/.test(p)) return `unix:${p}`; // a Unix-rooted path is not on a Windows disk we allow
  if (!/^[A-Za-z]:\//.test(p) && !p.startsWith('//')) p = `${policy.jobDir}/${p}`; // relative to the session's working directory
  const out = [];
  for (const part of p.split('/')) { if (part === '..') out.pop(); else if (part && part !== '.') out.push(part); }
  const joined = out.join('/');
  return low(/^[A-Za-z]:/.test(p) ? joined : `//${joined}`).replace(/^([a-z]):$/, '$1:/');
}
const zone = (list, p) => list.some((z) => inside(z, p));
export const inJob = (p, policy) => !!p && inside(policy.jobDir, p);
const secret = (p, policy) => !p || zone(policy.secretZones, p) || /\/\.env(?:\.|$)/.test(p);
/** May the author READ here (Read/Glob/Grep, read-only commands)? */
function readable(p, policy) {
  if (!p || p.startsWith('unix:') || p.startsWith('//')) return false;
  if (secret(p, policy)) return false;
  return inside(policy.repoRoot, p) || zone(policy.systemZones, p) || zone(policy.skillZones ?? [], p);
}
/** May a program be handed this path as an argument (it might write there)? Job folder, the read-only inputs, and the system programs. */
function usable(p, policy) {
  if (!p || p.startsWith('unix:') || p.startsWith('//')) return false;
  if (secret(p, policy)) return false;
  return inJob(p, policy) || zone(policy.inputZones, p) || zone(policy.systemZones, p);
}
const reasonPath = (p) => (p ? p.replace(/^unix:/, '') : 'a path that uses a variable');

// ---- Bash --------------------------------------------------------------------------------------------------------------------
const PATH_RE = /(?<![\w.:/-])((?:[A-Za-z]:\/|\/\/[A-Za-z]\/|\/[A-Za-z]\/|~\/|(?:\.\.?\/)+)[^\s"'`;|&<>()]*)/g;
const NET = /\b(curl|wget|invoke-webrequest|iwr|invoke-restmethod|irm|start-bitstransfer|bitsadmin|certutil|scp|sftp|ssh|ftp|telnet|nc|ncat|gh|winget|choco|scoop|npm|npx|pnpm|yarn|pip3?|pipx|conda|apt|apt-get|brew)\b/i;
const RUNNERS = /\b(wsl|start-process|invoke-expression|iex|eval|reg|regedit|schtasks|sc|net|netsh|runas|mklink|icacls|takeown|shutdown|restart-computer|stop-computer|format-volume|diskpart|set-executionpolicy)\b/i;
const KILLERS = /\b(taskkill|stop-process|pkill|killall|kill|wmic|spps)\b/i;
const WRITE_VERBS = new Set(['cp', 'copy', 'copy-item', 'xcopy', 'robocopy', 'mv', 'move', 'move-item', 'tee', 'touch', 'mkdir', 'md', 'new-item', 'ni', 'set-content', 'add-content', 'out-file', 'sed', 'truncate', 'ln', 'install', 'rm', 'del', 'erase', 'rmdir', 'rd', 'remove-item', 'ri', 'cd', 'pushd', 'set-location', 'sl', 'dd', 'rename-item', 'ren']);
const DELETE_VERBS = new Set(['rm', 'del', 'erase', 'rmdir', 'rd', 'remove-item', 'ri']);
const MOVE_VERBS = new Set(['mv', 'move', 'move-item', 'rename-item', 'ren']);
const COPY_VERBS = new Set(['cp', 'copy', 'copy-item', 'xcopy', 'robocopy', 'ln', 'install']);
const READ_ONLY_VERBS = new Set(['ls', 'dir', 'cat', 'head', 'tail', 'wc', 'grep', 'rg', 'sort', 'uniq', 'cut', 'tr', 'diff', 'cmp', 'file', 'stat', 'du', 'df', 'echo', 'printf', 'pwd', 'date', 'sleep', 'which', 'where', 'type', 'basename', 'dirname', 'realpath', 'jq', 'tasklist', 'get-content', 'get-childitem', 'gci', 'get-item', 'test-path', 'select-string', 'get-date', 'start-sleep', 'write-output', 'ffprobe', 'nvidia-smi', 'git', 'find', 'test', '[', 'true', 'false', 'ps', 'whoami', 'hostname', 'uname', 'nproc', 'free', 'wait']);
const GIT_READ = new Set(['status', 'log', 'diff', 'show', 'ls-files', 'rev-parse', 'blame', 'describe', 'rev-list']);
const SYSTEM_ALLOWED_PREFIX = ['c:/program files (x86)/', 'c:/program files/', 'c:/windows/'];

/** Remove quoted/unquoted system-program prefixes that contain spaces, so the path scan does not stop at the space. */
function withoutSystemPrefixes(text, policy) {
  let out = slash(text);
  for (const pre of [...SYSTEM_ALLOWED_PREFIX, ...policy.systemZones.map((z) => `${z}/`)]) {
    const re = new RegExp(pre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    out = out.replace(re, 'SYSPATH/');
  }
  return out;
}

const verbOf = (segment) => {
  const toks = segment.trim().match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
  let i = 0;
  while (i < toks.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(toks[i]) || /^(?:time|command|builtin|exec)$/.test(toks[i]))) i += 1;
  const first = (toks[i] ?? '').replace(/^["'&]+|["']+$/g, '').replace(/^&\s*/, '');
  const verb = slash(first).split('/').pop().toLowerCase().replace(/\.(exe|cmd|bat|ps1)$/, '');
  return { verb, args: toks.slice(i + 1).map((t) => t.replace(/^["']|["']$/g, '')) };
};

/** The pids a kill command names, or null when it names something else (a program name, a variable...). [] means only the shell's own background job. */
function killTargets(verb, args) {
  const joined = args.join(' ');
  if (verb === 'taskkill') {
    if (/\/(?:im|fi)\b/i.test(joined)) return null;
    const pids = [...joined.matchAll(/\/pid\s+(\d+)/gi)].map((m) => Number(m[1]));
    return pids.length ? pids : null;
  }
  if (verb === 'stop-process' || verb === 'spps') {
    if (/-(?:name|processname|inputobject)\b/i.test(joined)) return null;
    const pids = [...joined.matchAll(/-(?:id|pid)\s+(\d+(?:\s*,\s*\d+)*)/gi)].flatMap((m) => m[1].split(',').map((n) => Number(n.trim())));
    return pids.length ? pids : null;
  }
  if (verb === 'kill') {
    if (args.some((a) => !/^(?:-\w+|\d+|%\d+|\$!)$/.test(a))) return null;
    return args.some((a) => /^(?:\d+|%\d+|\$!)$/.test(a)) ? args.filter((a) => /^\d+$/.test(a)).map(Number) : null;
  }
  return null;
}

const CONTAINER = 'forgeai-narrative';
function checkDocker(tokens, policy) {
  const args = tokens.filter((t) => t !== '');
  const sub = args[0];
  if (['ps', 'inspect', 'images', 'version', 'info'].includes(sub)) return null;
  if (sub === 'logs') return args.includes(CONTAINER) ? null : `docker logs only for ${CONTAINER}`;
  if (sub !== 'exec') return `docker ${sub ?? ''} is not allowed; only "docker exec ${CONTAINER} ..." (and ps, logs, inspect) are`;
  let i = 1;
  while (i < args.length && args[i].startsWith('-')) {
    const flag = args[i];
    if (/^-(?:i|t|it|ti)$/.test(flag)) i += 1;
    else if (/^(?:-e|--env)$/.test(flag)) i += 2;
    else if (/^(?:-w|--workdir)$/.test(flag)) {
      const wd = slash(args[i + 1] ?? '').replace(/\/+/g, '/').replace(/\/$/, '').toLowerCase();
      if (wd.split('/').includes('..') || !inside(policy.containerWrite, wd)) return `docker exec -w must be inside your job folder (${policy.containerWrite})`;
      i += 2;
    }
    else return `docker exec option ${flag} is not allowed`;
  }
  if (args[i] !== CONTAINER) return `docker exec only into ${CONTAINER}`;
  const [prog, ...rest] = args.slice(i + 1);
  const name = String(prog ?? '').split('/').pop();
  if (!['python3', 'python', 'ffmpeg', 'ffprobe', 'nvidia-smi', 'ls', 'cat', 'tail', 'head'].includes(name)) return `inside ${CONTAINER} only python3, ffmpeg, ffprobe, nvidia-smi, ls, cat, head and tail may run (not ${name || 'nothing'})`;
  if (['python3', 'python'].includes(name) && rest.some((a) => a === '-c' || a === '-m')) return 'python3 -c and -m are not allowed inside the container; run a script file';
  const fileReader = ['ls', 'cat', 'tail', 'head'].includes(name);
  for (const a of rest.map(slash)) {
    if (!a.startsWith('/forgeai')) {
      // Review fix (agy, 2026-11-21): /proc/1/environ or a relative name in the working directory slipped through.
      // Inside the container every file is named by its full /forgeai path.
      if (a.startsWith('-')) continue;
      if (fileReader) return `inside ${CONTAINER}, ${name} may only be given full /forgeai/... paths (not ${a})`;
      if (a.startsWith('/') || a.split('/').includes('..') || /\.[A-Za-z0-9]{2,5}$/.test(a)) return `inside ${CONTAINER} name every file by its full /forgeai/... path (not ${a})`;
      continue;
    }
    const p = a.replace(/\/+/g, '/').replace(/\/$/, '');
    if (p.split('/').includes('..')) return `container path with .. is not allowed: ${p}`;
    const lowp = p.toLowerCase();
    const ok = inside(policy.containerWrite, lowp) || policy.containerRead.some((r) => inside(r.toLowerCase(), lowp));
    if (!ok) return `container path ${p} is outside your job folder (${policy.containerWrite}) and the read-only folders`;
  }
  const script = name.startsWith('python') ? rest.map(slash).find((a) => a.endsWith('.py')) : null;
  if (script && !script.toLowerCase().startsWith('/forgeai/.claude/skills/forge-short/tools/') && !inside(policy.containerWrite, script.toLowerCase())) return `container script ${script} must be a forge-short tool or a file in your job folder`;
  return null;
}

/** Things a script file or an inline program must not contain (the 2026-11-20 accidents plus network and install). */
export function scanScriptText(text, policy) {
  const t = String(text);
  if (/uploader|:3100\b|\/api\/uploader|\/api\/youtube|youtube_token|handover\.key/i.test(t)) return 'it mentions the uploader or YouTube';
  if (/\b(taskkill|Stop-Process|pkill|killall)\b|os\.kill\b|os\.killpg\b|psutil/.test(t)) return 'it can stop processes';
  if (/\b(?:import|from)\s+(?:requests|urllib\.request|http\.client|httpx|aiohttp|socket|ftplib|smtplib|paramiko|webbrowser)\b|\burlopen\s*\(/.test(t)) return 'it opens network connections';
  if (/\b(?:pip|ensurepip)\b.*\binstall\b|subprocess[^\n]*\b(?:curl|wget|git\s+(?:commit|push))\b/.test(t)) return 'it installs or downloads';
  for (const m of withoutSystemPrefixes(t, policy).matchAll(PATH_RE)) {
    const p = resolvePath(m[1].replace(/[,)\]}]+$/, ''), policy);
    if (p && p !== policy.repoRoot && !usable(p, policy)) return `it names the path ${reasonPath(p)}, which is outside your job folder`;
  }
  return null;
}

function scriptFilesOf(segments, policy, readFile) {
  const files = [];
  for (const seg of segments) {
    const { verb, args } = verbOf(seg);
    if (verb === 'docker') {
      for (const a of args.map(slash)) {
        if (!/^\/forgeai\/.+\.py$/i.test(a)) continue;
        const p = resolvePath(`${policy.repoRoot}${a.slice('/forgeai'.length)}`, policy);
        if (p && inJob(p, policy)) files.push(p);
      }
      continue;
    }
    if (!/^(python3?|py|blender)$/.test(verb)) continue;
    for (let i = 0; i < args.length; i += 1) {
      const a = args[i];
      const target = (/^python3?$|^py$/.test(verb) && /\.py$/i.test(a)) ? a : (verb === 'blender' && /^(?:-P|--python)$/.test(a) ? args[i + 1] : null);
      if (!target) continue;
      const p = resolvePath(target, policy);
      if (p && inJob(p, policy)) files.push(p);
    }
  }
  return files.map((p) => { try { return { p, text: readFile(p).slice(0, 1_000_000) }; } catch { return null; } }).filter(Boolean);
}

const KILL_VERBS = new Set(['taskkill', 'stop-process', 'spps', 'kill']);
const NO_SHELL_WRAPPERS = /^(?:bash|sh|zsh|cmd|node|deno|bun|nodejs)$/;

function writeTargets(verb, args) {
  const plain = args.filter((a) => !a.startsWith('-') && !/^\/[A-Za-z]$/.test(a));
  if (verb === 'sed') return args.some((a) => /^-[a-z]*i/.test(a) || a === '--in-place') ? plain.filter((a) => /[\\/.]/.test(a)) : [];
  if (verb === 'dd') return args.filter((a) => a.startsWith('of=')).map((a) => a.slice(3));
  if (COPY_VERBS.has(verb)) return plain.slice(-1);
  return plain;
}

/** One command segment (no &&, ;, | inside). Returns a reason or null. */
function checkSegment(seg, policy, deps) {
  const { verb, args } = verbOf(seg);
  if (KILL_VERBS.has(verb)) {
    const pids = killTargets(verb, args);
    if (!pids) return 'never stop a process by its program name; stop only a process id you started';
    const own = deps.ownDescendants(policy);
    for (const pid of pids) if (!own.has(pid)) return `process ${pid} was not started by this session (or cannot be verified); stop only a process id you started`;
    return null;
  }
  if (/\b(?:taskkill|stop-process|pkill|killall|wmic|spps)\b/i.test(seg) || /^(?:pkill|killall|wmic)$/.test(verb)) return 'never stop a process by its program name; stop only a process id you started';
  if (NET.test(verb)) return `${verb}: nothing is downloaded, installed or uploaded in this session`;
  if (RUNNERS.test(verb) || NO_SHELL_WRAPPERS.test(verb)) return `${verb} is not available in this session`;
  if (verb === 'git' && !GIT_READ.has(args[0] ?? '')) return 'git is read-only here (status, log, diff, show, ls-files); no commit, push, add, checkout, reset, clean';
  if (verb === 'find' && args.some((a) => /^-(?:delete|exec|execdir|ok|fprint|fls)$/.test(a))) return 'find may not delete or run commands';
  if (verb === 'xargs') return 'xargs is not available';
  if (verb === 'docker') return checkDocker(args, policy);
  if (/^(?:python3?|py)$/.test(verb)) {
    if (/(?:^|\s)-m\s+(?:pip|ensurepip|venv|http\.server|smtpd)\b/.test(seg)) return 'python -m pip, venv and http.server are not allowed';
    const at = args.findIndex((a) => /\.py$/i.test(a));
    if (at >= 0) {
      const sp = resolvePath(args[at], policy);
      if (!sp || !(inJob(sp, policy) || inside(`${policy.repoRoot}/.claude/skills/forge-short/tools`, sp))) return `python may run only a file in your job folder or a forge-short tool, not ${reasonPath(sp)}`;
      if (/to_draft\.py$/i.test(args[at])) {
        const rest = args.slice(at + 1);
        const value = (flag) => { const i = rest.indexOf(flag); return i < 0 ? undefined : rest[i + 1]; };
        if (value('--id') !== policy.draftId) return `to_draft.py must use --id ${policy.draftId}`;
        if (value('--channel') !== undefined && value('--channel') !== policy.channel) return `to_draft.py must use --channel ${policy.channel}`;
        const folder = rest.find((a, i) => !a.startsWith('-') && !['--id', '--by', '--channel'].includes(rest[i - 1]));
        if (!folder || resolvePath(folder, policy) !== policy.jobDir) return `to_draft.py must be given your own job folder (${policy.jobDir})`;
      }
    }
  }
  // Paths: read-only commands may read the repository (not logins); every other program may be handed only the job folder, the read-only inputs and system programs.
  const segText = withoutSystemPrefixes(seg, policy);
  const readOnly = READ_ONLY_VERBS.has(verb);
  for (const m of segText.matchAll(/(?:^|[\s\d])>>?\s*("[^"]+"|'[^']+'|[^\s;|&<>]+)/g)) {
    const target = m[1].replace(/["']/g, '');
    if (/^(?:\/dev\/null|&\d|nul)$/i.test(target)) continue;
    const p = resolvePath(target, policy);
    if (!inJob(p, policy)) return `a redirect may only write inside your job folder, not to ${reasonPath(p ?? target)}`;
  }
  for (const m of segText.matchAll(PATH_RE)) {
    const p = resolvePath(m[1].replace(/[,)\]}]+$/, ''), policy);
    if (readOnly) { if (!readable(p, policy)) return `${reasonPath(p)} is not readable (outside the repository, or a login/uploader folder)`; }
    else if (!usable(p, policy)) return `${reasonPath(p)} is outside your job folder and the read-only inputs; keep files inside ${policy.jobDir}`;
  }
  if (WRITE_VERBS.has(verb)) {
    for (const a of writeTargets(verb, args)) {
      const p = resolvePath(a, policy);
      if (p === null) { if (/[$%`]/.test(a)) return `${verb}: a path with a variable cannot be checked; write the full path`; continue; }
      if (!inJob(p, policy)) return `${verb} may only change things inside your job folder, not ${reasonPath(p)}`;
      if (DELETE_VERBS.has(verb) && !strictlyInside(policy.jobDir, p)) return `${verb} may only remove things inside your job folder, not the folder itself`;
    }
  }
  return null;
}

/** Split a command on &&, &, ||, ;, | and newlines that are outside quotes (a multi-line quoted program is one segment). */
export function splitSegments(text) {
  const out = []; let cur = ''; let quote = null;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quote) { cur += c; if (c === quote && text[i - 1] !== '\\') quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; cur += c; continue; }
    const amp = c === '&' && text[i - 1] !== '>' && text[i - 1] !== '<' && text[i + 1] !== '>';
    if (c === '\n' || c === ';' || c === '|' || amp) {
      if ((c === '&' && text[i + 1] === '&') || (c === '|' && text[i + 1] === '|')) i += 1;
      out.push(cur); cur = ''; continue;
    }
    cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

/** Heredoc bodies (<<'EOF' ... EOF) are program text, not commands: they are taken out and returned to be scanned like a script file. */
export function takeHeredocs(text) {
  const bodies = [];
  const re = /<<-?[ \t]*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1[^\n]*\n([\s\S]*?)\n[ \t]*\2[ \t]*(?=\n|$)/g;
  const rest = text.replace(re, (m, q, tag, body) => { bodies.push(body); return `<<${tag}`; });
  return { rest, bodies };
}

function checkBash(command, policy, deps) {
  const whole = String(command ?? '').replace(/\r\n?/g, '\n');
  const { rest: text, bodies } = takeHeredocs(whole);
  if (text.length > 20000) return 'the command is too long to check';
  if (/uploader|:3100\b|\/api\/uploader|\/api\/youtube|youtube_token|handover\.key/i.test(text)) return 'anything about the uploader or YouTube is not yours to touch: your job ends at the draft';
  if (/-encodedcommand|\bfrombase64string\b|\bbase64\b\s+(?:-d|--decode)/i.test(text)) return 'encoded commands are not allowed';
  const flat = slash(text);
  if (/https?:\/\/(?:localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|\[::1\])/i.test(flat)) return 'local network addresses are not for you';
  const segments = splitSegments(text);
  for (const seg of segments) { const why = checkSegment(seg, policy, deps); if (why) return why; }
  for (const body of bodies) { const why = scanScriptText(body, policy); if (why) return `a program written in the command: ${why}`; }
  const scripts = scriptFilesOf(segments, policy, deps.readFile);
  for (const f of scripts) {
    const why = scanScriptText(f.text, policy);
    if (why) return `${f.p.replace(policy.jobDir, '.')}: ${why}`;
  }
  if (/\b(?:python3?|py)\b\s+(?:-[A-Za-z]*c\b)/.test(text)) { const why = scanScriptText(text, policy); if (why) return `inline python: ${why}`; }
  // Last, and only for a command that is allowed: its turn on the graphics card (see cardGate).
  if (heavyCommand(segments, [...bodies, ...scripts.map((f) => f.text)])) return deps.card?.(policy) ?? null;
  return null;
}

// ---- the graphics card: two videos take turns ---------------------------------------------------------------------------------------
// With two videos in the making at once (TWO_AT_ONCE in jobs.js) the queue no longer keeps them off the one graphics card, so the fence does:
// a command that puts work on the card (Blender in the background, a voice take, a job script that starts Blender) is let through only while
// no other video's work is on it. It waits a while for the card, then refuses with words that tell the author to give the same command again.
// While only one video is in the making it looks at nothing and changes nothing. claude-max · claude-fable-5-2 · 2026-12-10.
// ponytail: the turn is taken per command, by looking at the process list. Not seen: a job script that starts Blender minutes after it was let
// through, and a voice take that goes on inside the container after its session ended. If that ever bites, give the card a real lock that the
// commands themselves hold (a wrapper around Blender and voice.py).
const CARD_WAIT_MS = 150_000; // well under the hook's own limit (cli.js buildSettings): a hook that runs out of time lets the call through
const CARD_POLL_MS = 4000;
const CLAIM_MS = 15_000; // from "let through" until the command's own process can be seen in the process list
const HEAVY_PROCESS = /blender(?:\.exe)?[\\"']*\s(?:[^|;&\n]*\s)?(?:-b|--background)(?![\w-])|docker(?:\.exe)?[\\"']*\s+exec\s[^|;&\n]*voice\.py/;
/** A running process that is on the card, told from its command line: Blender in the background (never the owner's open Blender window) or a voice take. */
export const heavyProcess = (commandLine) => HEAVY_PROCESS.test(low(commandLine ?? ''));
const startsBlender = (text) => /blender/i.test(text) && /\bsubprocess\b|\bPopen\b|os\.(?:system|spawn|exec|popen)/.test(text);
/** Does this command put work on the card? Blender, a voice take, or a program (a job script, a heredoc) that starts Blender itself. */
export function heavyCommand(segments, texts = []) {
  return segments.some((seg) => { const { verb, args } = verbOf(seg); return verb === 'blender' || (verb === 'docker' && args.some((a) => /voice\.py$/i.test(a))); })
    || texts.some(startsBlender);
}
const sleepSync = (ms) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };

/** The card's gate for one heavy command of this job. Returns null when the card is this job's now, or the reason it is not (after waiting). */
export function cardGate(policy, queueDir, { list = listProcesses, now = Date.now, sleep = sleepSync, waitMs = CARD_WAIT_MS } = {}) {
  const claim = (id) => path.join(queueDir, `${id}.card`);
  const drop = () => { try { fs.unlinkSync(claim(policy.jobId)); } catch { /* none */ } };
  const tag = `/agent-jobs/${policy.jobId.toLowerCase()}/`;
  // Another video in the making: a job record beside the policy file that says "running" and is not a voice job (the queue runs those alone).
  // A record that cannot be read counts: closed, not open.
  const others = () => fs.readdirSync(queueDir).filter((f) => /^[^.]+\.json$/.test(f) && f !== `${policy.jobId}.json`)
    .filter((f) => { try { const j = JSON.parse(fs.readFileSync(path.join(queueDir, f), 'utf8')); return j.state === 'running' && j.kind !== 'revoice'; } catch { return true; } })
    .map((f) => f.slice(0, -5));
  // Who has the card: a job that was let through a moment ago, or whoever owns a heavy process that is not this session's own.
  const holder = (ids) => {
    const claimed = ids.find((id) => { try { return now() - fs.statSync(claim(id)).mtimeMs < CLAIM_MS; } catch { return false; } });
    if (claimed) return claimed;
    const rows = list(); const own = descendantsOf(policy.rootPid, rows);
    const busy = rows.find(([pid, , cmd]) => heavyProcess(cmd) && !own.has(pid) && !low(cmd).includes(tag));
    return busy ? (low(busy[2]).match(/\/agent-jobs\/([^/\s"']+)\//)?.[1] ?? `process ${busy[0]}`) : null;
  };
  const until = now() + waitMs;
  try {
    for (;;) {
      const ids = others();
      if (!ids.length) return null;
      fs.writeFileSync(claim(policy.jobId), ''); // said first, looked second: of two that ask in the same moment at least one sees the other
      let who = holder(ids);
      if (!who) { sleep(1500); who = holder(ids); } // free on two looks: the gap between two Blender runs of one command is not "free"
      if (!who) return null; // the claim stays for the moment until this command's own process can be seen
      drop();
      if (now() >= until) return `the graphics card is busy with another video (${who}). Two videos are made at once and take turns on the card: this is normal and clears by itself, usually within a few minutes. Wait about a minute, or do work that needs no card, then give exactly this command again. Do not change the command to get around it, do not render on the processor instead, and do not stop any process`;
      sleep(CARD_POLL_MS + Math.random() * 2000);
    }
  } catch (error) {
    drop();
    return `the graphics card could not be checked (${String(error?.message ?? error).slice(0, 160)}). Wait a minute and give exactly this command again`;
  }
}

// ---- the other tools -----------------------------------------------------------------------------------------------------------
const PRIVATE_HOST = /^(?:localhost|.*\.local|.*\.internal|.*\.lan|host\.docker\.internal|0\.0\.0\.0|127\.[\d.]+|10\.[\d.]+|192\.168\.[\d.]+|172\.(?:1[6-9]|2\d|3[01])\.[\d.]+|169\.254\.[\d.]+|\[?::1?\]?|[^.]+)$/i;
export function checkUrl(url) {
  let u; try { u = new URL(String(url)); } catch { return 'not a web address'; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return 'only web pages';
  if (PRIVATE_HOST.test(u.hostname) || u.port === '3000' || u.port === '3100') return 'local and private addresses are not for you';
  if (u.username || u.password) return 'no credentials in addresses';
  return null;
}

function globBase(pattern) { const s = slash(pattern); const i = s.search(/[*?[{]/); return i < 0 ? s : s.slice(0, i).replace(/[^/]*$/, ''); }

/** The decision for one tool call. Returns null to allow, or the reason (shown to the model) to refuse. */
export function decide(input, policy, deps = defaultDeps()) {
  const tool = input?.tool_name; const arg = input?.tool_input ?? {};
  switch (tool) {
    case 'Write': case 'Edit': case 'NotebookEdit': {
      const p = resolvePath(arg.file_path ?? arg.notebook_path ?? '', policy);
      if (!inJob(p, policy)) return `You may write only inside your job folder (${policy.jobDir}); ${reasonPath(p)} is outside it.`;
      if (deps.escapesByLink(p, policy)) return 'That path leaves your job folder through a link.';
      return null;
    }
    case 'Read': {
      const p = resolvePath(arg.file_path ?? '', policy);
      return readable(p, policy) || (p && usable(p, policy)) ? null : `Reading ${reasonPath(p)} is not allowed (outside the repository, or a login/uploader folder).`;
    }
    case 'Glob': case 'Grep': {
      for (const raw of [arg.path ?? '.', ...(tool === 'Glob' && /^(?:[A-Za-z]:|\/)/.test(String(arg.pattern ?? '')) ? [globBase(arg.pattern)] : [])]) {
        const p = resolvePath(raw, policy);
        if (!readable(p, policy) && !(p && usable(p, policy))) return `Searching ${reasonPath(p)} is not allowed.`;
      }
      return null;
    }
    case 'WebFetch': { const why = checkUrl(arg.url); return why ? `WebFetch refused: ${why}.` : null; }
    case 'WebSearch': case 'Skill': return null;
    case 'Bash': { const why = checkBash(arg.command, policy, deps); return why ? `Refused by the forge-short fence: ${why}.` : null; }
    default: return `The tool ${tool} is not available in this session.`;
  }
}

// ---- the real environment ---------------------------------------------------------------------------------------------------------
function listProcesses() {
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Compress'], { encoding: 'utf8', windowsHide: true, timeout: 20000, maxBuffer: 16 * 1024 * 1024 });
  const rows = JSON.parse(out);
  return (Array.isArray(rows) ? rows : [rows]).map((r) => [r.ProcessId, r.ParentProcessId, r.CommandLine ?? '']);
}
/** Process ids below the session's own root process (the CLI the server started), or an empty set when that cannot be told. */
export function descendantsOf(rootPid, rows) {
  if (!Number.isInteger(rootPid)) return new Set();
  const kids = new Map();
  for (const [pid, parent] of rows) { if (!kids.has(parent)) kids.set(parent, []); kids.get(parent).push(pid); }
  const found = new Set(); const todo = [rootPid];
  while (todo.length) { for (const k of kids.get(todo.pop()) ?? []) if (!found.has(k) && k !== rootPid) { found.add(k); todo.push(k); } }
  return found;
}
/** `queueDir`: the folder of the job records and policy files (the hook is given a policy file in it); without it the card is not gated. */
export function defaultDeps(queueDir = null) {
  let cache = null;
  return {
    card: (policy) => (queueDir ? cardGate(policy, queueDir) : null),
    readFile: (p) => fs.readFileSync(p, 'utf8'),
    ownDescendants: (policy) => { if (!cache) { try { cache = descendantsOf(policy.rootPid, listProcesses()); } catch { cache = new Set(); } } return cache; },
    escapesByLink: (p, policy) => {
      try { let cur = p; while (!fs.existsSync(cur)) cur = path.dirname(cur); const real = low(fs.realpathSync.native(cur)); return !inside(low(fs.realpathSync.native(policy.jobDir)), real); } catch { return true; }
    },
  };
}

// ---- hook entry: `node guard.js <policy.json>`; the tool call arrives as JSON on stdin ---------------------------------------------------
async function main() {
  const refuse = (why) => { process.stderr.write(`${why}\n`); process.exit(2); };
  try {
    const policy = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
    let raw = ''; for await (const chunk of process.stdin) raw += chunk;
    const input = JSON.parse(raw);
    const why = decide(input, policy, defaultDeps(path.dirname(path.resolve(process.argv[2]))));
    if (why) refuse(why);
    process.exit(0);
  } catch (error) { refuse(`The forge-short fence could not check this call (${error?.message ?? error}); refusing.`); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) await main();
