// Turn one staged hand-built short into a library draft with the pipeline's own adapter, add the internal
// "made by hand" record, and run the library check. Called by to_draft.py. Uploads nothing.
// Author: claude-pro · claude-fable-5-2, 2026-11-21.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const { codebuiltToDraft, verifyCodebuiltDraft, draftsRoot } = await import(pathToFileURL(path.join(ROOT, 'dashboard/server/drafts/draftAdapter.js')).href);
const v = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let res;
try {
  res = codebuiltToDraft({ jobId: v.id, channelId: v.channel || 'default', title: v.title, tags: v.tags, now: new Date() });
} catch (e) { console.log('FAILED', v.id, e.code, e.message); process.exit(1); }
const folder = path.join(draftsRoot(), res.draftId);
const file = path.join(folder, 'metadata.json');
const meta = JSON.parse(fs.readFileSync(file, 'utf8'));
// Internal only: not part of the title, description, tags or caption, which are what a publish sends out.
// The author's description (with its sources) replaces the adapter's default, which is the narration text.
if (typeof v.description === 'string' && v.description.trim()) meta.listing_copy.description = v.description.trim();
// The question the channel posts as its own first comment once the video is public (routes/firstComment.js).
if (typeof v.first_comment === 'string' && v.first_comment.trim()) meta.listing_copy.first_comment = v.first_comment.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
meta.generation_details.handmade = { made_by_hand: true, author_model: v.by, made_on: v.made, outside_pipeline: true, skill: 'forge-short', licence_cautions: [], record: 'report.json' };
// The kind of video (the skill's route), so results can later be compared by kind. Internal only.
if (typeof v.route === 'string' && /^[a-z][a-z-]{1,19}$/.test(v.route.trim().toLowerCase())) meta.generation_details.handmade.route = v.route.trim().toLowerCase();
// This video was built for small children: the draft says so, and the Publish box then starts with "Made for kids" ticked
// (the owner still sees the box and decides). The note stays for older readers of the record.
if (v.made_for_kids === true) { meta.made_for_kids = true; meta.generation_details.handmade.made_for_kids_note = true; }
fs.writeFileSync(file, `${JSON.stringify(meta, null, 2)}\n`);
const check = verifyCodebuiltDraft({ meta, folder });
console.log(res.created ? 'CREATED' : 'EXISTS', res.draftId, '|', meta.listing_copy.title, '|', meta.social.duration_seconds, 's | check', JSON.stringify(check));
process.exit(check.ok ? 0 : 1);
