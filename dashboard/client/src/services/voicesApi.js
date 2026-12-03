// The Voices pages' server calls: the built-in speakers (Voices) and the voice builder (VoiceLab).
// Every call goes through `request` (channel header, errors with the server's message). Same URLs, methods and bodies as the pages used before.
import { request } from './api.js';

/** GET /api/voices: the built-in Qwen speakers, their samples and the standard test passage. */
export async function getVoices() {
  try {
    return await request('/api/voices');
  } catch (e) {
    // the page has always said "Failed to load voices (HTTP n)" for a failed answer
    throw new Error(e?.status ? `Failed to load voices (HTTP ${e.status})` : (e?.message || 'Failed to load voices'));
  }
}

const post = (url, body) => request(url, { method: 'POST', body: JSON.stringify(body ?? {}) });

export const audioUrl = (kind, id, which, at) => `/api/voice-lab/audio/${kind}/${encodeURIComponent(id)}/${which}?t=${at ?? 0}`;

/** GET /api/voice-lab: kept voices, candidates, deleted voices that can be put back, limits and defaults. */
export const getVoiceLab = () => request('/api/voice-lab');
export const createCandidate = (fields) => post('/api/voice-lab/candidates', fields);
/** The owner's own recording: raw file body, the rest in the query string. */
export function uploadOwnVoice({ name, referenceText, mine, file }) {
  const q = new URLSearchParams({ name, referenceText, mine: mine ? 'yes' : 'no' });
  return request(`/api/voice-lab/own?${q}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
}
export const testVoiceSentence = (kind, id, text) => post('/api/voice-lab/test', { kind, id, text });
export const renameVoice = (id, name) => post(`/api/voice-lab/voices/${id}/name`, { name });
export const deleteVoice = (id) => request(`/api/voice-lab/voices/${id}`, { method: 'DELETE' });
export const keepCandidate = (id) => post(`/api/voice-lab/candidates/${id}/keep`);
export const deleteCandidate = (id) => request(`/api/voice-lab/candidates/${id}`, { method: 'DELETE' });
export const restoreVoice = (name) => post(`/api/voice-lab/removed/${name}/restore`);
