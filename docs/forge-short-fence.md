# "Make a short": what fences the session

Written by claude-pro · claude-sonnet-5-5, 2026-11-21. Code: `dashboard/server/forgeShort/`, `dashboard/server/routes/forgeShort.js`.

The "Make a short" box starts one headless Claude CLI session per job (the logged-in account, no API key) that follows the skill
`forge-short`. The container fence (`dockerFence.js`) cannot host it: that fence is one offline container with a read-only root, no network and no host
tools, and this skill needs Blender 5.2 on the Windows host, `docker exec` into `forgeai-narrative` and the graphics card. Claude Code has no OS sandbox on
Windows. So the session is held by (1) things the CLI itself enforces, (2) a guard that the CLI runs before every tool call, and (3) text in the prompt.

## What is enforced by the machine

| Limit | How | Checked |
|---|---|---|
| Only these tools exist: Skill, Read, Write, Edit, Glob, Grep, Bash, WebFetch, WebSearch (no subagents, no scheduling, no worktrees) | `--tools` | CLI start-up event listed exactly these |
| Nobody answers a permission question; what is not allowed is refused | `--permission-mode acceptEdits --permission-prompts none` | probe with a cheap model |
| Write and Edit only inside the working directory (the job folder) | the CLI itself, in `acceptEdits` mode with no one to approve | probe: file in the folder written, file outside refused |
| `taskkill`, `Stop-Process`, `pkill`, `killall`, `uploader`, `git commit`, `git push`, `curl`, `wget`, `Invoke-WebRequest` | CLI deny rules in the settings file | probe: taskkill, git commit, uploader and curl refused; the others use the same rule form |
| Working directory and `TEMP`/`TMP`/`TMPDIR` are the job folder | process start options | stub test |
| No API key reaches the session (`ANTHROPIC_API_KEY` and the other auth variables are removed) | `claudeEnv()` | stub test |
| Cancel stops only the process id the job started and its children (`taskkill /PID n /T`), never by program name | `killTree` | test: a bystander `node` process survives |
| One job at a time | the queue | test |
| Every tool call goes through `forgeShort/guard.js` first (a `PreToolUse` hook; exit code 2 refuses). Inside it: | | |
| - Write/Edit refused outside the job folder (also through links) | guard | unit tests + probe |
| - Read/Glob/Grep refused outside the repository and in `.env`, `data/claude`, `data/agy`, `data/tokens`, `data/uploader`, `uploader/`, `output/uploader-share` | guard | unit tests |
| - Bash: process kill allowed only for a numeric process id that is below this session's own process (the process list is read at that moment); never by name | guard | unit tests |
| - Bash: any mention of the uploader, `:3100`, `/api/uploader`, `/api/youtube`, tokens, the hand-over key is refused | guard | unit tests |
| - Bash: git is read-only (status, log, diff, show, ls-files); no `npm`, `pip`, `winget`, `curl`, `wget`, `node`, `bash -c`, `cmd`, `wsl`, encoded commands | guard | unit tests |
| - Bash: absolute paths must be the job folder, the read-only inputs (`blender_worker/codebuilt`, `.claude/skills`, `licenses`, `data/trends`, `output/drafts`, `output/agent-jobs`) or system programs; redirects, `cp`, `mv`, `rm`, `mkdir`, `touch`, `tee`, `sed -i` may only change things inside the job folder; `C:\` and the rest of the repository are refused | guard | unit tests |
| - Bash: `docker` only as `docker exec forgeai-narrative <python3 / ffmpeg / ffprobe / nvidia-smi / ls / cat / head / tail>` (and `ps`, `logs`, `inspect`); container paths only under the job folder and the read-only skill folders; no `restart`, `stop`, `rm`, `run`, `compose`, `cp` | guard | unit tests |
| - `to_draft.py` only with this job's folder, this job's draft id and this job's channel | guard | unit tests |
| - A Python or Blender script the session wrote is read before it runs; refused when it names the uploader, can stop processes, opens network connections, or names a path outside the job folder | guard | unit tests |
| - WebFetch refused for localhost, private addresses and the dashboard/uploader ports | guard | unit tests + probe |
| - Fails closed: an error inside the guard, an unreadable policy or an unknown tool refuses the call | guard | process test |
| A change in the uploader's inbox while a job ran is shown on the job as a warning | server tripwire | test |
| No code in the box or its routes calls the uploader or publish routes | source | test |

## What is only said in the prompt, or cannot be enforced

- **The guard is a check of the command text, not a sandbox.** A program written to get around it (a script that builds a path or a command at run time, or
  that a command line does not show) can write anywhere the Windows account can. It stops the accidents of 2026-11-20, not an adversary.
- A Blender or Python script's own writes cannot be seen; only the paths written in it are checked, before it runs.
- Inside `forgeai-narrative`, `/forgeai/output` and `/forgeai/data` are writable by whatever runs there. The guard only allows the voice tool and
  ffmpeg with job-folder paths; a script file in the job folder that runs inside the container is scanned like any other script, no more.
- Cancel does not stop a voice run already going inside the container (the host `docker exec` client ends; the container process finishes by itself).
- If the dashboard restarts while a job runs, the old session may keep running without being watched; the job shows "failed: dashboard restarted" with the
  process id when it is still alive. Nothing kills it automatically (a stored process id can be reused by another program).
- `WebFetch` follows redirects; a public page that redirects to a local address is not seen by the guard.
- Settings sources are `user,project` (the project's own `.claude/settings.json` if one is ever added applies too; the deny rules still win). The craft skills the
  skill names (`blender-materials` and others) are user-level skills and need the user source.
- Said only in the prompt: no subagents, no starting/stopping/restarting services, never touching another job's folder, no uploading in other ways,
  suitable-for-everyone content, the skill's own rules.
