// The Voices page's builder routes (claude-pro · claude-fable-5-2 · 2026-11-21). See voiceLab/lab.js.
//   GET    /api/voice-lab                                  kept voices, candidates, deleted voices that can be put back
//   POST   /api/voice-lab/candidates                       { name, description, referenceText?, testText? }  a new voice from a description
//   POST   /api/voice-lab/own?name=&referenceText=&mine=yes   body: the owner's own recording (any sound file)
//   POST   /api/voice-lab/test                             { kind: voice|candidate, id, text }  speak a sentence in that voice
//   POST   /api/voice-lab/candidates/:id/keep              { name? }  the candidate becomes a voice Make a short can use
//   DELETE /api/voice-lab/candidates/:id
//   DELETE /api/voice-lab/voices/:id                       moved to voice-lab/removed/, not erased
//   POST   /api/voice-lab/removed/:name/restore
//   GET    /api/voice-lab/audio/:kind/:id/:which           kind: voice|candidate, which: reference|test
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createVoiceLab, VoiceLabError, MAX_UPLOAD_BYTES } from '../voiceLab/lab.js';
import { defaultForgeShort } from './forgeShort.js';
import { onKillSwitch } from './control.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let shared = null;

export function defaultVoiceLab() {
  if (shared) return shared;
  const root = process.env.FORGEAI_ROOT || path.resolve(HERE, '../../..');
  shared = createVoiceLab({
    root,
    jobsDir: process.env.FORGEAI_AGENT_JOBS_DIR || path.join(root, 'output', 'agent-jobs'),
    // A session copies the voice's sample when it reaches its voice step, so a voice is not deleted under a job that named it or that chooses by itself.
    voiceInUse: (id) => {
      try {
        const job = defaultForgeShort().list().find((j) => ['queued', 'running'].includes(j.state) && [id, 'auto'].includes(j.options?.voice));
        return job ? 'A Make a short job is waiting or running and may use this voice. Delete it when the job is finished.' : false;
      } catch { return false; }
    },
  });
  return shared;
}

const wrap = (fn) => async (req, res, next) => {
  try { await fn(req, res); } catch (error) {
    if (error instanceof VoiceLabError) return res.status(error.status).json({ error: error.message });
    next(error);
  }
};

const hooked = new WeakSet();

export function mountVoiceLab(app, lab = defaultVoiceLab()) {
  if (!hooked.has(lab)) { hooked.add(lab); onKillSwitch(() => lab.stopAll()); }
  app.get('/api/voice-lab', wrap((req, res) => res.json(lab.list())));
  app.post('/api/voice-lab/candidates', wrap(async (req, res) => res.status(201).json({ candidate: await lab.createDesigned(req.body ?? {}) })));
  app.post('/api/voice-lab/own', express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES }), wrap(async (req, res) => {
    res.status(201).json({ candidate: await lab.createOwn(req.query ?? {}, Buffer.isBuffer(req.body) ? req.body : null) });
  }));
  app.post('/api/voice-lab/test', wrap(async (req, res) => res.json({ item: await lab.test(req.body ?? {}) })));
  app.post('/api/voice-lab/candidates/:id/keep', wrap((req, res) => res.json({ voice: lab.keep(String(req.params.id), req.body ?? {}) })));
  app.delete('/api/voice-lab/candidates/:id', wrap((req, res) => res.json(lab.removeCandidate(String(req.params.id)))));
  app.post('/api/voice-lab/voices/:id/name', wrap((req, res) => res.json({ voice: lab.rename(String(req.params.id), req.body ?? {}) })));
  app.delete('/api/voice-lab/voices/:id', wrap((req, res) => res.json(lab.removeVoice(String(req.params.id)))));
  app.post('/api/voice-lab/removed/:name/restore', wrap((req, res) => res.json({ voice: lab.restore(String(req.params.name)) })));
  app.get('/api/voice-lab/audio/:kind/:id/:which', wrap((req, res) => {
    const file = lab.audioFile(String(req.params.kind), String(req.params.id), String(req.params.which));
    if (!file) throw new VoiceLabError(404, 'Not there yet');
    res.sendFile(file, { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' } });
  }));
  return lab;
}
