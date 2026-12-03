import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// What is left of the old themes scan: the readers other code still uses. growth/ideas.js reads the cached themes file
// (data/trends/themes.json), and routes/channel.js parses YouTube durations. The scan itself (YouTube search plus an AI grouping call)
// had no caller once the automatic pipeline was removed, so it is gone.
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = process.env.FORGEAI_ROOT || path.resolve(__dirname, '../../../');
const TRENDS_DIR = path.join(REPO_ROOT, 'data/trends');

export function parseIsoDuration(iso) {
  const m = String(iso || '').match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return 0;
  return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
}

export const THEMES_FILE = path.join(TRENDS_DIR, 'themes.json');

export function validateContentMode(contentMode) {
  if (contentMode === undefined) return 'factual';
  if (contentMode === 'factual' || contentMode === 'whatif') return contentMode;
  throw new TypeError('Invalid content mode. Use "factual" or "whatif".');
}

export const getThemesFilePath = (contentMode) => {
  contentMode = validateContentMode(contentMode);
  if (process.env.FORGEAI_THEMES_FILE) return process.env.FORGEAI_THEMES_FILE;
  if (contentMode === 'whatif') {
    return path.join(TRENDS_DIR, `themes_${contentMode}.json`);
  }
  return THEMES_FILE;
};

export function readThemes(filePath = getThemesFilePath()) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}
