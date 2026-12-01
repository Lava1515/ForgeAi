// The "Make a short" box: the request it sends, the words it shows for each state, and that nothing on it sends or publishes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const clientRoot = fileURLToPath(new URL('..', import.meta.url));

test('start body, state words and tones; the page renders its form; no way to the uploader from this page', async () => {
  const vite = await createServer({ root: clientRoot, server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const m = await vite.ssrLoadModule('/src/components/episode/MakeShort.jsx');
    assert.deepEqual(m.buildStartBody({ sentence: '  What if bees vanished?  ', route: 'what-if', length: '60', voice: 'woman', model: 'opus', channel: 'default' }),
      { sentence: 'What if bees vanished?', route: 'what-if', length: 60, voice: 'woman', model: 'opus', channel: 'default', thinker: 'none' });
    assert.equal(m.buildStartBody({ sentence: undefined, route: 'auto', length: 30, voice: 'auto', model: 'sonnet', channel: 'default' }).sentence, '');
    // count goes only with an empty sentence; a channel's defaults fill the form, a voice that is gone stays Auto
    assert.equal(m.buildStartBody({ sentence: '', count: '3', route: 'auto', length: 30, voice: 'auto', model: 'sonnet', channel: 'default' }).count, 3);
    assert.equal('count' in m.buildStartBody({ sentence: 'x', count: 3, route: 'auto', length: 30, voice: 'auto', model: 'sonnet', channel: 'default' }), false);
    const opts = { routes: ['auto', 'unreal'], voices: [{ id: 'auto' }, { id: 'man-young' }], channelDefaults: { c1: { route: 'unreal', length: 30, voice: 'gone' }, c2: { voice: 'man-young' } } };
    assert.deepEqual(m.channelFormDefaults(opts, 'c1'), { route: 'unreal', length: 30 }); assert.deepEqual(m.channelFormDefaults(opts, 'c2'), { voice: 'man-young' }); assert.deepEqual(m.channelFormDefaults(opts, 'none'), {});
    assert.equal(m.stateLabel({ state: 'queued', queuePosition: 2 }), 'Waiting, number 2 in line');
    assert.equal(m.stateLabel({ state: 'running', stage: { label: 'rendering frames (40 of 900)' } }), 'Running: rendering frames (40 of 900)');
    assert.equal(m.stateLabel({ state: 'stopped', stopped: { resetText: 'resets 9pm' } }), 'Stopped: Claude limit reached (resets 9pm)');
    assert.equal(m.STATE_TONE.failed, 'error'); assert.equal(m.STATE_TONE.done, 'success');
    assert.equal(m.isActive({ state: 'queued' }), true); assert.equal(m.isActive({ state: 'done' }), false);

    const html = renderToStaticMarkup(React.createElement(m.default));
    // Owner, 2026-11-26: one button; the sentence and the other choices are behind Advanced.
    for (const must of ['Make a short', 'Route', 'Channel', 'Advanced']) assert.ok(html.includes(must), must);
    assert.ok(!html.includes('One sentence'), 'the sentence box is hidden until Advanced is opened');
    assert.deepEqual(m.buildStartBody({ sentence: '', route: 'unreal', length: 'auto', voice: 'auto', model: 'sonnet', channel: 'c', thinker: 'opus' }),
      { sentence: '', route: 'unreal', length: 'auto', voice: 'auto', model: 'sonnet', channel: 'c', thinker: 'opus' });
    assert.equal(m.buildStartBody({ sentence: '', route: 'auto', length: 'auto', voice: 'auto', model: 'sonnet', channel: 'c', thinker: 'none' }).length, 30);

    // The page never calls a way out: no import of an uploader or publish call in the box or in its api calls.
    const source = fs.readFileSync(`${clientRoot}/src/components/episode/MakeShort.jsx`, 'utf8');
    assert.doesNotMatch(source, /sendToUploader|getUploaderStatus|publishToYoutube|\/api\/uploader|\/api\/youtube/);
    const api = fs.readFileSync(`${clientRoot}/src/services/api.js`, 'utf8');
    const forgeShortCalls = api.slice(api.indexOf('"Make a short"'));
    assert.doesNotMatch(forgeShortCalls, /\/api\/uploader|\/api\/youtube/);
  } finally { await vite.close(); }
});
