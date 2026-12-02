// "Redo the voice" (owner, 2026-12-02): after tools/revoice.py has put a new narrator on a finished short inside its job folder, the draft in the
// library gets the new video, the new sound and the voice's name. The files go in through the draft adapter's own door (reviseCodebuiltDraft), which
// checks each file's kind, seals the draft again, and refuses a draft that is already on YouTube. Nothing here uploads. claude-pro · claude-fable-5-2.
import fs from 'node:fs';
import path from 'node:path';
import { reviseCodebuiltDraft } from '../episode/codebuilt/draftAdapter.js';

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const FILES = { video: 'video.mp4', audio: 'audio.wav', report: 'report.json' };
// Windows refuses to replace a file that is open, and the draft's video is open while the page plays it (this happened on the first evening: EPERM).
// The page lets go of the video when the voice job starts; these are the errors a replace gives until the file is free. Nothing else is tried again.
const heldCode = (error) => { const c = String(error?.cause?.code ?? error?.code ?? ''); return /^(EPERM|EBUSY|EACCES)$/.test(c) ? c : null; };
export const OPEN_MESSAGE = 'the video file is open in a player. Close the video and press the button again';
export const LIVE_MESSAGE = 'the video went to YouTube meanwhile (uploaded, scheduled or being uploaded), so the draft was left as it is';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** All three files or none: everything is read before the first write, and if a write fails the files already touched are put back.
 * A file that is still open is tried again for up to `waitMs`, without holding the server, so the player's connection can end meanwhile.
 * metadata.json is read from disk again before every write: a draft that was published while this waited is never changed.
 * `stopped()` is asked between tries (Cancel, the kill switch). */
export async function applyRevoiceToDraft({ draftsDir, draftId, source, voice, result = {}, revise = reviseCodebuiltDraft, waitMs = 20000, stepMs = 500, stopped = () => false }) {
  const folder = path.join(draftsDir, `cb-${draftId}`);
  const metaFile = path.join(folder, 'metadata.json');
  const video = fs.readFileSync(path.join(source, 'final.mp4'));
  const audio = fs.readFileSync(path.join(source, 'audio', 'mix.wav'));
  const report = readJson(path.join(folder, 'report.json'));
  report.narrator_voice = voice;
  report.voice_redone = { restored_first_voice: result.restored === true, sentence_speed: Array.isArray(result.factors) ? result.factors.slice(0, 60).map(Number).filter(Number.isFinite) : [] };
  const before = {};
  for (const name of ['metadata.json', ...Object.values(FILES)]) before[name] = fs.readFileSync(path.join(folder, name));
  const live = (meta) => Boolean(meta?.youtube || meta?.upload_attempt);
  const touched = [];
  let meta = null;
  const put = async (role, bytes) => {
    for (const until = Date.now() + waitMs; ;) {
      if (stopped()) throw new Error('cancelled');
      meta = readJson(metaFile);
      if (live(meta)) throw new Error(LIVE_MESSAGE);
      if (!touched.includes(role)) touched.push(role); // from here the file may have been replaced even when the call throws (the seal comes after it)
      try { meta = revise({ folder, meta }, role, bytes).meta; return; } catch (error) {
        if (!heldCode(error) || Date.now() >= until) throw error;
        await sleep(stepMs);
      }
    }
  };
  try {
    await put('video', video); await put('audio', audio); await put('report', Buffer.from(`${JSON.stringify(report, null, 2)}\n`));
  } catch (error) {
    // A draft that went to YouTube meanwhile is left exactly as it is now (also when its metadata cannot be read). Otherwise put back what was
    // touched (a held file is tried for a few seconds), then the seal, only when every file is back. The first error is the one reported.
    // Asked again before every single write of the put-back: the waits in it are long enough for a Publish to land.
    const nowLive = () => { try { return live(readJson(metaFile)); } catch { return true; /* unreadable: leave everything */ } };
    if (!nowLive()) {
      let allBack = true;
      for (const name of touched.map((role) => FILES[role])) {
        const tmp = path.join(folder, `.${name}.back.tmp`);
        let back = false;
        for (let n = 0; n < 10 && !back && !nowLive(); n += 1) {
          try { fs.writeFileSync(tmp, before[name]); fs.renameSync(tmp, path.join(folder, name)); back = true; } catch { await sleep(stepMs); }
        }
        if (!back) { allBack = false; try { fs.unlinkSync(tmp); } catch { /* not made */ } }
      }
      if (allBack && !nowLive()) {
        const tmp = path.join(folder, '.metadata.json.back.tmp');
        try { fs.writeFileSync(tmp, before['metadata.json']); fs.renameSync(tmp, metaFile); } catch { try { fs.unlinkSync(tmp); } catch { /* not made */ } }
      }
    }
    throw heldCode(error) ? new Error(OPEN_MESSAGE) : error;
  }
  return meta;
}
