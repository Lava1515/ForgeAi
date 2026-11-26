// "Make a short": how one headless Claude CLI session is started, and how its output is read. claude-pro · claude-sonnet-5-5 · 2026-11-21.
// Reuses, does not copy: binPath/claudeEnv (the logged-in account, API-key variables removed), LIMIT_TEXT (the one list of usage-limit wording)
// and usageFrom from routes/claudeCli.js; shellArgs (the Windows .cmd shim rule) and killTree (stops ONE process id and its children,
// never by program name) from episode/codebuilt/lookCall.js.
import path from 'node:path';
import { binPath, claudeEnv, LIMIT_TEXT } from '../routes/claudeCli.js';
import { shellArgs } from '../episode/codebuilt/lookCall.js';

export const MODELS = Object.freeze({ sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5', fable: 'claude-fable-5-2' });
export const ROUTES = Object.freeze(['auto', 'unreal', 'what-if', 'teardown', 'journey', 'history', 'maps']);
export const LENGTHS = Object.freeze([30, 60]);
// The tools the session is offered. No Task/Agent (no subagents), no Monitor/Cron/ScheduleWakeup/SendMessage, no worktree tools.
export const TOOLS = Object.freeze(['Skill', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash', 'WebFetch', 'WebSearch']);

/** The settings file given to the CLI with --settings: the hook that runs the guard before every tool call, plus a second layer of CLI permission rules. */
export function buildSettings({ guardFile, policyFile, node = 'node' }) {
  const abs = (p) => String(p).replace(/\\/g, '/');
  return {
    permissions: {
      // Nobody can answer a prompt in an unattended run (--permission-prompts none), so what is not allowed here is refused. Write and Edit are not
      // listed: in acceptEdits mode the CLI itself allows them only inside the working directory (the job folder) and refuses them everywhere else.
      allow: ['Skill', 'Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'Bash'],
      deny: ['Bash(*taskkill*)', 'Bash(*Stop-Process*)', 'Bash(*pkill*)', 'Bash(*killall*)', 'Bash(*uploader*)', 'Bash(git commit*)', 'Bash(git push*)', 'Bash(curl*)', 'Bash(wget*)', 'Bash(*Invoke-WebRequest*)'],
    },
    hooks: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: `${node} ${abs(guardFile)} ${abs(policyFile)}`, timeout: 60 }] }] },
  };
}

/** argv after the program name. The model is one of the three names; the settings file is the only other variable. */
export function forgeShortArgv({ model, sessionId, resume = false, settingsFile }) {
  if (!Object.hasOwn(MODELS, model)) throw new TypeError('Invalid model');
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(sessionId)) throw new TypeError('Invalid session id');
  return ['-p', '--output-format', 'stream-json', '--verbose', '--model', model, resume ? '--resume' : '--session-id', sessionId,
    '--tools', TOOLS.join(','), '--permission-mode', 'acceptEdits', '--permission-prompts', 'none', '--setting-sources', 'user,project',
    '--settings', String(settingsFile).replace(/\\/g, '/'), '--strict-mcp-config', '--no-chrome'];
}

/** The program and arguments to start. On Windows the CLI is a .cmd shim that has to go through the shell: shellArgs refuses anything unsafe. */
export function cliCommand(argv, { platform = process.platform } = {}) {
  const bin = binPath();
  const win = platform === 'win32';
  // shellArgs refuses a comma (the --tools list has commas); a plain list of letters and commas is safe once quoted, as authorSession does.
  const one = (a) => (a.includes(',') ? (/^[A-Za-z0-9._:=/,-]+$/.test(a) ? `"${a}"` : shellArgs([a], platform)[0]) : shellArgs([a], platform)[0]);
  const args = win ? argv.map(one) : [...argv];
  return { bin: win && /\s/.test(bin) ? `"${bin}"` : bin, args, shell: win };
}

/** The session's environment: the logged-in account (no API key), and every temporary folder inside the job folder. */
export function cliEnv({ jobDir, jobId, root, sessionId }) {
  const tmp = path.join(jobDir, 'tmp');
  return { ...claudeEnv(), TEMP: tmp, TMP: tmp, TMPDIR: tmp, FORGE_SHORT_JOB: jobId, FORGE_SHORT_ROOT: root, FORGE_SHORT_SESSION: sessionId };
}

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);
const word = (v) => (v && v !== 'auto' ? String(v) : null);

/** The fixed prompt. The sentence is the only free text, quoted and cut to 300 characters. */
export function buildPrompt({ job, root, resume = false, continued = false, craftSkills = [], channel = null }) {
  const o = job.options;
  const R = root.replace(/\\/g, '/');
  const dir = `${R}/output/agent-jobs/${job.id}`;
  const by = MODELS[o.model];
  // The craft skills are not offered to the Skill tool in this session (see craftSkills.js): the author reads each SKILL.md. Absent ones are left out.
  const craft = craftSkills.length
    ? `
Craft skills. The skill forge-short tells you to load some Blender craft skills by name and not to look for their files. In THIS session the Skill tool cannot load them, so read them with the Read tool (read-only folder; you cannot write there). This overrides that sentence of the skill. Read the ones that fit your scene before you build it, and say in the making-of which you read:
${craftSkills.map((c) => `- ${c.name}: ${c.file}`).join('\n')}
`
    : '';
  const sentence = clean(job.sentence, 300);
  // What the channel is about, from the channel's own public text fields (name, description, profile). Each is quoted and cut; nothing else of the channel is passed.
  const about = channel && (channel.name || channel.description || channel.niche)
    ? `
- Channel name: ${JSON.stringify(clean(channel.name, 100))}${channel.description ? `
- What the channel is about: ${JSON.stringify(clean(channel.description, 400))}` : ''}${channel.niche ? `
- Channel niche: ${JSON.stringify(clean(channel.niche, 200))}` : ''}${channel.avoid?.length ? `
- Channel avoid list: ${JSON.stringify(channel.avoid.slice(0, 10).map((a) => clean(a, 80)))}` : ''}
- Pick a topic that fits this channel.`
    : '';
  const base = `You are running unattended inside the ForgeAi dashboard's "Make a short" box. Nobody can answer questions: decide for yourself.

First load the skill "forge-short" with the Skill tool, then follow it exactly, step by step, to its last message.

Request
- Sentence: ${sentence ? JSON.stringify(sentence) : 'none. Pick the topic yourself, as the skill says.'}
- Route: ${word(o.route) ?? 'Auto: choose as the skill says'}${o.route === 'unreal' ? ` (first read ${R}/.claude/skills/forge-short/unreal.md, as the skill says; it overrides parts of the skill)` : ''}
- Length: ${o.length} seconds
- Voice: ${word(o.voice) ?? 'Auto: choose as the skill says'}
- Channel: ${o.channel}${about}

Where things are. The skill writes its paths relative to the repository root, but your working directory is NOT the repository root. Use absolute paths.
- Repository root R = ${R} (the skill's tools are R/.claude/skills/forge-short/tools/..., the Blender library R/blender_worker/codebuilt/, trends R/data/trends/, drafts R/output/drafts/, licences R/licenses/register.json)
- Your job id: ${job.id}
- Your job folder and working directory: ${dir}  (inside the voice container it is /forgeai/output/agent-jobs/${job.id})
- TEMP and TMP point to ${dir}/tmp
- Your draft id: ${job.draftId}  (the library shows it as cb-${job.draftId}). Last step: python ${R}/.claude/skills/forge-short/tools/to_draft.py ${dir} --id ${job.draftId} --by ${by} --channel ${o.channel}

${craft}
Rules
- Write full, literal absolute paths in every command and tool call: no shell variables or ~ in a path ($HOME, $TEMP, %TEMP%), no \`cd\` out of your job folder, and do not start a nested shell (no \`sh\`, \`bash -c\`, \`cmd /c\`). A path the check cannot read is refused.
- Write only inside your job folder. The one exception is to_draft.py, which stages the draft. Every path you give a tool is absolute.
- Work alone: no subagents, no other sessions, no scheduled tasks.
- Never upload, never publish, never send anything to the uploader, never start, stop or restart a service, never touch another job's folder.
- Stop only a process id that you started yourself; never stop a program by its name.
- Download and install nothing. Do not commit or push anything.
- Some tool calls are checked before they run and refused when they break these rules: if one is refused, read the reason and do it another way inside your folder.
- Your last message is the skill's last message: draft id, video path, length, title, scores, the three weakest things, and anything you did against the rules.`;
  if (!resume && !continued) return base;
  const again = `The Claude usage limit stopped this job earlier and has reset (or the session ended before it was finished). Continue exactly where you stopped. First look in your job folder at what already exists (files, rendered frames, the making-of) and do not redo finished work; finish the skill's remaining steps.`;
  return continued ? `${base}\n\n${again}` : again;
}

// ---- reading the session's output (stream-json, one event per line) ---------------------------------------------------------------------------
/** One readable line for the log tail, or null for events that say nothing (init, thinking, tool results). */
export function lineOf(event) {
  if (!event || typeof event !== 'object') return null;
  if (event.type === 'assistant') {
    const out = [];
    for (const block of event.message?.content ?? []) {
      if (block.type === 'text' && block.text?.trim()) out.push(clean(block.text, 400));
      else if (block.type === 'tool_use') {
        const i = block.input ?? {};
        out.push(`[${block.name}] ${clean(i.command ?? i.file_path ?? i.skill ?? i.pattern ?? i.url ?? i.query ?? '', 220)}`);
      }
    }
    return out.length ? out.join('\n') : null;
  }
  if (event.type === 'user') {
    for (const block of event.message?.content ?? []) {
      if (block.type === 'tool_result' && block.is_error) return `  refused or failed: ${clean(typeof block.content === 'string' ? block.content : JSON.stringify(block.content), 300)}`;
    }
    return null;
  }
  if (event.type === 'result') return `[done] ${event.is_error ? 'ERROR: ' : ''}${clean(event.result, 400)}`;
  return null;
}

/** Usage-limit text -> { reached, resetText }. resetText is the CLI's own words ("resets 9pm"), or null when it gave no time. */
export function limitFrom(text) {
  const t = String(text ?? '');
  if (!LIMIT_TEXT.test(t)) return { reached: false, resetText: null };
  const m = /resets?\s+((?:at|in|on)\s+)?([^.\n]{2,40})/i.exec(t);
  return { reached: true, resetText: m ? `resets ${(m[1] ?? '') + m[2]}`.replace(/\s+/g, ' ').trim() : null };
}
