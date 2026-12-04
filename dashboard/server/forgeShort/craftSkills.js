// The Blender craft skills the forge-short skill names. claude-pro · claude-sonnet-5-5 · 2026-11-21.
//
// Why the session cannot load them: the session runs with HOME and CLAUDE_CONFIG_DIR pointed at the dashboard's own CLI folder (data/claude),
// so its "user" skills are that folder's (nothing but `synced/`). The craft skills are installed for the owner at
// C:/Users/<owner>/.claude/skills/<name>/SKILL.md (and the same under .claude-second). The CLI's start-up event of the first real run lists
// only the repository's skills (codebuilt-*, forge-short, forge-topics) and none of these. They are not copied into the repository (their
// licences are not in licenses/register.json). Instead the guard treats their folder as a read-only input and the prompt names each file,
// so the author reads them with Read.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const CRAFT_SKILLS = Object.freeze(['blender-materials', 'blender-lighting', 'cinematic-camera', '3d-animation-director', 'lookdev',
  'set-dressing', 'hard-surface', 'prop-artist', 'blender-cameras', 'shorts-video-director',
  // 2026-12-04, for the teardown and history routes: how to build walls, openings and mechanism parts in code, drivers and easing, real building sizes.
  'blender-modeling', 'blender-animation', 'environment-artist',
  // 2026-12-04, owner asked: six more from github.com/arjun988/blender-skills (MIT, licenses/register.json), each for one kind of scene:
  // real sizes and surface values, scatter numbers, rocks/roads/pipes in code, vehicles, things that fall or break, smoke/fire/sparks/dust.
  'realistic-style', 'geometry-nodes', 'procedural-modeling', 'vehicle-artist', 'physics-sim', 'vfx-fx']);

const slash = (p) => String(p).replace(/[\\]/g, '/');

/** The user skill folders that may hold them: the dashboard process's own home, `.claude` first. */
export const defaultSkillRoots = (home = os.homedir()) => [path.join(home, '.claude', 'skills'), path.join(home, '.claude-second', 'skills')];

/** -> [{ name, file }] with the full SKILL.md path (forward slashes) of every craft skill found, the first folder that has it winning. */
export function craftSkillFiles({ roots = defaultSkillRoots(), exists = (f) => fs.existsSync(f) } = {}) {
  const found = [];
  for (const name of CRAFT_SKILLS) {
    for (const root of roots) {
      const file = slash(path.join(root, name, 'SKILL.md'));
      if (exists(file)) { found.push({ name, file }); break; }
    }
  }
  return found;
}

/** The folders those files sit in, as the guard's read-only skill zones. */
export const skillZonesOf = (files) => [...new Set(files.map(({ file }) => path.posix.dirname(path.posix.dirname(slash(file)))))];
