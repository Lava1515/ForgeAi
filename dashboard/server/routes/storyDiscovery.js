import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// What is left of the old story discovery: the ledger of stories already made, which growth/ideas.js reads so it never
// suggests a topic that was covered. Finding stories with an AI search call had no caller once the automatic pipeline
// was removed, so it is gone.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = process.env.FORGEAI_ROOT || path.resolve(__dirname, '../../../');
// Every real story an auto video was made about. Its own file, not the drafts: deleting a draft must not free its story.
const storiesFile = () => process.env.FORGEAI_STORIES_FILE || path.join(REPO_ROOT, 'data/covered_stories.json');

// The English Wikipedia title is a story's identity: "The Dyatlov Mystery" and "Dyatlov Pass incident" are one story.
export const storyKey = (story) => {
  const entity = String(story?.wiki_title || story?.name || '').toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (story?.contentMode !== 'whatif') return entity;
  const premise = String(story.premise || story.name || '').toLowerCase()
    .replace(/^what if\b\s*/, '').trim().replace(/[?.]+$/, '').replace(/\s+/g, ' ').trim();
  return `whatif:${entity}:${premise}`;
};

export function coveredStories() {
  try {
    return JSON.parse(fs.readFileSync(storiesFile(), 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err; // unreadable: never start over from [] and overwrite the history
  }
}
