// The shell (lane U2): one storage key for the active channel (the old one is read once), the hash aliases,
// and the sidebar, mobile menu and section switch render from the shared context.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const clientRoot = fileURLToPath(new URL('..', import.meta.url));
const startVite = () => createServer({ root: clientRoot, server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });

function fakeStorage(initial) {
  const map = new Map(Object.entries(initial));
  return { map, getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => { map.set(k, String(v)); }, removeItem: (k) => { map.delete(k); } };
}

async function loadApi(initial) {
  const storage = fakeStorage(initial);
  globalThis.localStorage = storage;
  const vite = await startVite();
  try {
    const api = await vite.ssrLoadModule('/src/services/api.js');
    return { api, storage };
  } finally {
    await vite.close();
    delete globalThis.localStorage;
  }
}

test('the active channel has one storage key: the old key is copied over once and never written again', async () => {
  let { api, storage } = await loadApi({ 'forgeai.channel.activeId': 'ch-old' });
  assert.equal(api.getActiveChannelId(), 'ch-old');
  assert.equal(storage.getItem('forgeai_active_channel_id'), 'ch-old', 'copied to the one key');

  ({ api, storage } = await loadApi({ 'forgeai_active_channel_id': 'ch-new', 'forgeai.channel.activeId': 'ch-old' }));
  assert.equal(api.getActiveChannelId(), 'ch-new', 'the one key wins when both exist');

  ({ api, storage } = await loadApi({}));
  assert.equal(api.getActiveChannelId(), 'default');
  globalThis.localStorage = storage;
  api.setActiveChannelId('ch-2');
  delete globalThis.localStorage;
  assert.equal(storage.getItem('forgeai_active_channel_id'), 'ch-2');
  assert.equal(storage.getItem('forgeai.channel.activeId'), null, 'the old key is not written');
});

test('hash aliases and ids keep resolving; Sidebar, MobileNav and SectionHost render from the context', async () => {
  const vite = await startVite();
  try {
    const nav = await vite.ssrLoadModule('/src/nav.js');
    assert.equal(nav.resolveNavHash('#/library'), 'products');
    assert.equal(nav.resolveNavHash('#/channels'), 'channel');
    assert.equal(nav.resolveNavHash('#/qwen'), 'speakers');
    assert.equal(nav.resolveNavHash(''), 'newvideo');
    assert.equal(nav.resolveNavHash('#/nonsense'), 'newvideo');

    const h = React.createElement;
    const { AppProvider } = await vite.ssrLoadModule('/src/app/AppContext.jsx');
    const Sidebar = (await vite.ssrLoadModule('/src/components/Sidebar.jsx')).default;
    const MobileNav = (await vite.ssrLoadModule('/src/components/MobileNav.jsx')).default;
    const SectionHost = (await vite.ssrLoadModule('/src/app/SectionHost.jsx')).default;
    const noop = () => {};
    const value = {
      activeTab: 'scheduled', setActiveTab: noop, status: null, isRunning: false, onControlAction: noop,
      channels: [], activeChannel: null, onSwitchChannel: noop, onOpenChannelModal: noop,
      isLoggerOpen: false, onToggleLogger: noop, onOpenLogger: noop, logCount: 3, onRefresh: noop,
    };
    const side = renderToStaticMarkup(h(AppProvider, { value }, h(Sidebar)));
    assert.match(side, /aria-label="Library"[^>]*aria-current="page"|aria-current="page"[^>]*aria-label="Library"/, 'Library is current while Scheduled is open');
    assert.match(side, /aria-label="Logs 3"/);
    assert.match(side, /aria-label="Refresh dashboard data"/);
    const mobile = renderToStaticMarkup(h(AppProvider, { value }, h(MobileNav)));
    assert.match(mobile, /aria-label="Open navigation"/);
    assert.match(mobile, /aria-label="Logs 3"/);

    const host = renderToStaticMarkup(h(SectionHost, {
      label: 'Library section', idPrefix: 'library', active: 'scheduled', onSelect: noop,
      sections: nav.navSectionsOf('products'), panels: { products: h('p', null, 'P'), scheduled: h('p', null, 'S') },
    }));
    assert.match(host, /role="tablist"[^>]*aria-label="Library section"/);
    assert.match(host, /<button[^>]*aria-selected="true"[^>]*>Scheduled/);
    assert.match(host, /role="tabpanel"[^>]*>(<[^>]*>)?<p>S/);
    assert.doesNotMatch(host, /<p>P<\/p>/, 'only the active section is mounted');
  } finally {
    await vite.close();
  }
});
