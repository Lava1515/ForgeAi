// "Redo the voice" (owner, 2026-12-02): after tools/revoice.py has put a new narrator on a finished short inside its job folder, the draft in the
// library gets the new video, the new sound and the voice's name. The files go in through the draft adapter's own door (reviseCodebuiltDraft), which
// checks each file's kind, seals the draft again, and refuses a draft that is already on YouTube. Nothing here uploads. claude-pro · claude-fable-5-2.
import fs from 'node:fs';
import path from 'node:path';
import { reviseCodebuiltDraft } from '../episode/codebuilt/draftAdapter.js';

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const FILES = { video: 'video.mp4', audio: 'audio.wav', report: 'report.json' };
// Windows refuses to replace a file that is open, and the draft's video is open while the page plays it (this happened on the first evening: EPERM).
// The page lets go of the video when the voice job starts; these are the error names a replace gives until the file is free.
const HELD = /^(EPERM|EBUSY|EACCES|internal)$/;
export const OPEN_MESSAGE = 'the video file is open in a player. Close the video and press the button again';

/** All three files or none: everything is read before the first write, and if a later write fails the files already replaced are put back.
 * A file that is still open is tried again for up to `waitMs`, without holding the server, so the player's connection can end meanwhile. */
export async function applyRevoiceToDraft({ draftsDir, draftId, source, voice, result = {}, revise = reviseCodebuiltDraft, waitMs = 20000, stepMs = 500 }) {
  const folder = path.join(draftsDir, `cb-${draftId}`);
  const video = fs.readFileSync(path.join(source, 'final.mp4'));
  const audio = fs.readFileSync(path.join(source, 'audio', 'mix.wav'));
  const report = readJson(path.join(folder, 'report.json'));
  report.narrator_voice = voice;
  report.voice_redone = { restored_first_voice: result.restored === true, sentence_speed: Array.isArray(result.factors) ? result.factors.slice(0, 60).map(Number).filter(Number.isFinite) : [] };
  const before = {};
  for (const name of ['metadata.json', ...Object.values(FILES)]) before[name] = fs.readFileSync(path.join(folder, name));
  let draft = { folder, meta: JSON.parse(before['metadata.json'].toString('utf8')) };
  const done = [];
  const put = async (role, bytes) => {
    for (const until = Date.now() + waitMs; ;) {
      try { draft = { folder, meta: revise(draft, role, bytes).meta }; done.push(role); return; } catch (error) {
        if (!HELD.test(String(error?.code ?? '')) || Date.now() >= until) throw error;
        await new Promise((r) => setTimeout(r, stepMs));
      }
    }
  };
  try {
    await put('video', video); await put('audio', audio); await put('report', Buffer.from(`${JSON.stringify(report, null, 2)}\n`));
  } catch (error) {
    // Put back only what was replaced, then the seal. A file that cannot be put back is left; the first error is the one that is reported.
    for (const name of [...done.map((role) => FILES[role]), 'metadata.json']) {
      const tmp = path.join(folder, `.${name}.back.tmp`);
      try { fs.writeFileSync(tmp, before[name]); fs.renameSync(tmp, path.join(folder, name)); } catch { try { fs.unlinkSync(tmp); } catch { /* not made */ } }
    }
    throw HELD.test(String(error?.code ?? '')) ? new Error(OPEN_MESSAGE) : error;
  }
  return draft.meta;
}
