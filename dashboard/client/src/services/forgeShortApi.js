// "Make a short" server calls. The job calls live in api.js (one list of them); this file gives the page one import for them
// and adds the one call that was written with a raw fetch. Nothing here publishes or uploads.
import { request } from './api.js';

export {
  getForgeShortOptions, listForgeShortJobs, getForgeShortJob, startForgeShortJob,
  cancelForgeShortJob, resumeForgeShortJob, forgeShortFileUrl, updateChannel,
} from './api.js';

/** How many new voices are made but not kept yet (GET /api/voice-lab). 0 when the answer is not usable. */
export async function getWaitingVoiceCount() {
  const data = await request('/api/voice-lab');
  return Array.isArray(data?.candidates) ? data.candidates.length : 0;
}
