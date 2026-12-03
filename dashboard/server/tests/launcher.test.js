import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEnv, startHostDashboard } from '../../../scripts/start_dashboard.mjs';

test('launcher sets only the production paths under the root and never reads .env', async () => {
  const root = 'C:/code/launcher-fixture';
  let applied;
  await startHostDashboard({
    root,
    env: { TTS_TOKEN: 'in-the-process-env', OTHER_KEY: 'not-copied' },
    readFile: () => { throw new Error('must not read .env'); },
    exists: () => true,
    log: () => {},
    autoRelease: false,
    apply: (vars) => { applied = vars; },
    importApp: async () => ({
      createApp: () => ({
        listen: (_port, _host, onListen) => {
          const server = { on() { return this; } };
          queueMicrotask(onListen);
          return server;
        },
      }),
    }),
  });
  assert.deepEqual(applied, buildEnv(root));
  assert.equal(applied.FORGEAI_ROOT, root);
  assert.equal(applied.AGY_HOME, `${root}/data/agy`);
  for (const key of ['TTS_TOKEN', 'TTS_URL', 'NARRATIVE_FACTORY_URL', 'OTHER_KEY']) assert.equal(Object.hasOwn(applied, key), false, key);
});
