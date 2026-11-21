// "Make a short": the stage of a job, read from what is on disk in its folder (never guessed from the model's words). claude-pro · claude-sonnet-5-5 · 2026-11-21.
import fs from 'node:fs';
import path from 'node:path';

const FRAME = /^[fo]_\d{4,5}\.(?:jpg|png)$/i;
const SHEET = /sheet.*\.jpe?g$/i;
const MAX_ENTRIES = 20000;

const isFile = (p) => { try { const st = fs.lstatSync(p); return st.isFile() && !st.isSymbolicLink(); } catch { return false; } };
const isDir = (p) => { try { const st = fs.lstatSync(p); return st.isDirectory() && !st.isSymbolicLink(); } catch { return false; } };
const size = (p) => { try { return fs.statSync(p).size; } catch { return 0; } };

/** Frame images and test sheets in the job folder and its folders one and two levels down (names only; the agent chooses the folder names). */
function scanFolder(jobDir) {
  let frames = 0; let sheets = 0; let seen = 0;
  const walk = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    let here = 0;
    for (const e of entries) {
      if (++seen > MAX_ENTRIES) return;
      if (e.isFile()) {
        if (FRAME.test(e.name)) here += 1;
        else if (SHEET.test(e.name) && !/^final_sheet/i.test(e.name)) sheets += 1;
      } else if (e.isDirectory() && !e.isSymbolicLink() && depth < 2 && !['tmp', 'node_modules'].includes(e.name)) walk(path.join(dir, e.name), depth + 1);
    }
    frames = Math.max(frames, here);
  };
  walk(jobDir, 0);
  return { frames, sheets };
}

/**
 * { key, label, frames, total } for a job folder. The keys are in the order the skill works through them, so a later one always wins:
 * starting, facts, voice, test_sheets, rendering, encoded, title, draft.
 */
export function deriveStage({ jobDir, draftsDir, draftId, length = 30 }) {
  const total = length * 30;
  if (draftId && isDir(path.join(draftsDir, `cb-${draftId}`))) return { key: 'draft', label: 'draft created', frames: null, total };
  if (isFile(path.join(jobDir, 'publish.json')) && size(path.join(jobDir, 'final.mp4')) > 0) return { key: 'title', label: 'title and tags written, drafting', frames: null, total };
  if (size(path.join(jobDir, 'final.mp4')) > 0) return { key: 'encoded', label: 'video encoded, checking the sheet', frames: null, total };
  const { frames, sheets } = scanFolder(jobDir);
  if (frames > 40) return { key: 'rendering', label: `rendering frames (${frames} of ${total})`, frames, total };
  if (sheets > 0 || frames > 0) return { key: 'test_sheets', label: `test frames and sheets (${sheets} sheet${sheets === 1 ? '' : 's'})`, frames, total };
  if (isFile(path.join(jobDir, 'voice', 'timing.json'))) return { key: 'voice', label: 'voice recorded, building the scene', frames: null, total };
  const making = path.join(jobDir, 'MAKING-OF.md');
  if (isFile(making) && /fact/i.test(readHead(making))) return { key: 'facts', label: 'facts written, writing the script and voice', frames: null, total };
  return { key: 'starting', label: 'starting: idea and facts', frames: null, total };
}

function readHead(file, n = 200000) {
  try { const fd = fs.openSync(file, 'r'); try { const b = Buffer.alloc(n); const read = fs.readSync(fd, b, 0, n, 0); return b.toString('utf8', 0, read); } finally { fs.closeSync(fd); } } catch { return ''; }
}

/** title, tags, description from publish.json, or null. Cut to sane sizes: it is shown in the page. */
export function readPublish(jobDir) {
  const file = path.join(jobDir, 'publish.json');
  if (!isFile(file) || size(file) > 200000) return null;
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      title: typeof j.title === 'string' ? j.title.slice(0, 200) : '',
      description: typeof j.description === 'string' ? j.description.slice(0, 4000) : '',
      tags: Array.isArray(j.tags) ? j.tags.filter((t) => typeof t === 'string').slice(0, 30).map((t) => t.slice(0, 60)) : [],
    };
  } catch { return null; }
}

/** The files the page can show, by fixed name. Returns the real file path or null: a regular, singly linked file inside the job folder. */
export function servedFile(jobDir, kind) {
  const name = kind === 'video' ? 'final.mp4' : kind === 'sheet' ? 'final_sheet.jpg' : null;
  if (!name) return null;
  const file = path.join(jobDir, name);
  try {
    const st = fs.lstatSync(file);
    if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1 || st.size < 1) return null;
    const real = fs.realpathSync(file);
    return real.toLowerCase() === path.join(fs.realpathSync(jobDir), name).toLowerCase() ? real : null;
  } catch { return null; }
}
