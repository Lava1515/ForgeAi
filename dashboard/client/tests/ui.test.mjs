// The shared parts in src/ui: a Field wires its label to the control, and a loading Button is disabled.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const clientRoot = fileURLToPath(new URL('..', import.meta.url));

test('Field wires label, help and error to its Input; a loading Button is disabled; Tabs and Toggle carry their roles', async () => {
  const vite = await createServer({ root: clientRoot, server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const load = async (name) => (await vite.ssrLoadModule(`/src/ui/${name}.jsx`)).default;
    const [Field, Input, Button, Tabs, Toggle] = await Promise.all(['Field', 'Input', 'Button', 'Tabs', 'Toggle'].map(load));
    const h = React.createElement;

    const html = renderToStaticMarkup(h(Field, { label: 'Channel name', help: 'Shown in the sidebar', error: 'Too short', required: true }, h(Input, { defaultValue: 'x' })));
    const id = /<label[^>]* for="([^"]+)"/.exec(html)?.[1];
    assert.ok(id, 'label has a for=');
    // A Toggle inside a Field is named by the Field's label and its own, and gets no stray attribute.
    const tg = renderToStaticMarkup(h(Field, { label: 'Auto release' }, h(Toggle, { label: 'Enabled', checked: true, invalid: true })));
    const fieldLabel = /<label id="([^"]+)"/.exec(tg)?.[1];
    const by = /aria-labelledby="([^"]+)"/.exec(tg)?.[1].split(' ') || [];
    assert.ok(fieldLabel && by[0] === fieldLabel && by.length === 2, 'the switch is named by both labels');
    assert.doesNotMatch(tg, / invalid=/, 'no invalid attribute reaches the button');
    assert.match(html, new RegExp(`<input[^>]* id="${id}"`), 'the input has the id the label points at');
    assert.match(html, /aria-invalid="true"/);
    assert.match(html, /aria-required="true"/);
    const described = /aria-describedby="([^"]+)"/.exec(html)?.[1].split(' ') || [];
    assert.equal(described.length, 2, 'error and help are both linked');
    for (const d of described) assert.match(html, new RegExp(`id="${d}"`), `${d} exists`);

    const busy = renderToStaticMarkup(h(Button, { loading: true }, 'Save'));
    assert.match(busy, /<button[^>]* disabled=""/);
    assert.match(busy, /aria-busy="true"/);
    assert.match(busy, /type="button"/);
    assert.doesNotMatch(renderToStaticMarkup(h(Button, null, 'Save')), /disabled/);

    const tabs = renderToStaticMarkup(h(Tabs, { label: 'Section', tabs: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], value: 'b', idPrefix: 't' }));
    assert.match(tabs, /role="tablist"/);
    assert.match(tabs, /id="t-tab-b"[^>]*aria-selected="true"/);
    assert.match(renderToStaticMarkup(h(Toggle, { checked: true, label: 'Auto' })), /role="switch"[^>]*aria-checked="true"/);
  } finally { await vite.close(); }
});
