// "Redo the voice" (owner, 2026-12-02): after tools/revoice.py has put a new narrator on a finished short inside its job folder, the draft in the
// library gets the new video, the new sound and the voice's name. The files go in through the draft adapter's own door (reviseCodebuiltDraft), which
// checks each file's kind, seals the draft again, and refuses a draft that is already on YouTube. Nothing here uploads. claude-pro · claude-fable-5-2.
import fs from 'node:fs';
import path from 'node:path';
import { reviseCodebuiltDraft } from '../episode/codebuilt/draftAdapter.js';

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

export function applyRevoiceToDraft({ draftsDir, draftId, source, voice, result = {} }) {
  const folder = path.join(draftsDir, `cb-${draftId}`);
  let draft = { folder, meta: readJson(path.join(folder, 'metadata.json')) };
  const put = (role, bytes) => { draft = { folder, meta: reviseCodebuiltDraft(draft, role, bytes).meta }; };
  put('video', fs.readFileSync(path.join(source, 'final.mp4')));
  put('audio', fs.readFileSync(path.join(source, 'audio', 'mix.wav')));
  const report = readJson(path.join(folder, 'report.json'));
  report.narrator_voice = voice;
  report.voice_redone = { restored_first_voice: result.restored === true, sentence_speed: Array.isArray(result.factors) ? result.factors.slice(0, 60).map(Number).filter(Number.isFinite) : [] };
  put('report', Buffer.from(`${JSON.stringify(report, null, 2)}\n`));
  return draft.meta;
}
