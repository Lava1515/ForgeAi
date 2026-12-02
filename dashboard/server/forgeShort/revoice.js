// "Redo the voice" (owner, 2026-12-02): after tools/revoice.py has put a new narrator on a finished short inside its job folder, the draft in the
// library gets the new video, the new sound and the voice's name. The files go in through the draft adapter's own door (reviseCodebuiltDraft), which
// checks each file's kind, seals the draft again, and refuses a draft that is already on YouTube. Nothing here uploads. claude-pro · claude-fable-5-2.
import fs from 'node:fs';
import path from 'node:path';
import { reviseCodebuiltDraft } from '../episode/codebuilt/draftAdapter.js';

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/** All three files or none: everything is read before the first write, and if a later write fails the draft's files are put back as they were. */
export function applyRevoiceToDraft({ draftsDir, draftId, source, voice, result = {}, revise = reviseCodebuiltDraft }) {
  const folder = path.join(draftsDir, `cb-${draftId}`);
  const video = fs.readFileSync(path.join(source, 'final.mp4'));
  const audio = fs.readFileSync(path.join(source, 'audio', 'mix.wav'));
  const report = readJson(path.join(folder, 'report.json'));
  report.narrator_voice = voice;
  report.voice_redone = { restored_first_voice: result.restored === true, sentence_speed: Array.isArray(result.factors) ? result.factors.slice(0, 60).map(Number).filter(Number.isFinite) : [] };
  const before = {};
  for (const name of ['metadata.json', 'video.mp4', 'audio.wav', 'report.json']) before[name] = fs.readFileSync(path.join(folder, name));
  let draft = { folder, meta: JSON.parse(before['metadata.json'].toString('utf8')) };
  try {
    for (const [role, bytes] of [['video', video], ['audio', audio], ['report', Buffer.from(`${JSON.stringify(report, null, 2)}\n`)]]) draft = { folder, meta: revise(draft, role, bytes).meta };
  } catch (error) {
    for (const [name, bytes] of Object.entries(before)) {
      const tmp = path.join(folder, `.${name}.back.tmp`);
      fs.writeFileSync(tmp, bytes); fs.renameSync(tmp, path.join(folder, name));
    }
    throw error;
  }
  return draft.meta;
}
