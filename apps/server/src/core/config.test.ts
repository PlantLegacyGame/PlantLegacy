import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadRuntimeConfig } from './config.ts';

/** Tests run from `apps/server`, so the repo config is two levels up. */
const base = { CONFIG_DIR: '../../config' };

describe('runtime config', () => {
  it('loads ops defaults and merges environment overrides', async () => {
    const { runtime, configFileCount } = await loadRuntimeConfig({
      ...base,
      PORT: '9001',
      NODE_ENV: 'staging',
      CORS_ORIGINS: 'https://a.example, https://b.example',
    });

    assert.equal(configFileCount, 85);
    assert.equal(runtime.nodeEnv, 'staging');
    assert.equal(runtime.port, 9001);
    assert.deepEqual(runtime.corsOrigins, ['https://a.example', 'https://b.example']);
    assert.equal(runtime.healthPath, '/health');
    assert.equal(runtime.readinessPath, '/ready');
    assert.equal(runtime.databaseUrl, null);
  });

  it('rejects an environment outside ops.environments', async () => {
    await assert.rejects(
      () => loadRuntimeConfig({ ...base, NODE_ENV: 'development' }),
      /NODE_ENV must be one of/,
    );
  });

  it('rejects a port outside the configured range', async () => {
    await assert.rejects(() => loadRuntimeConfig({ ...base, PORT: '80' }), /PORT must be between/);
  });

  it('rejects a production boot whose allowlist is only loopback', async () => {
    await assert.rejects(
      () =>
        loadRuntimeConfig({
          ...base,
          NODE_ENV: 'production',
          CORS_ORIGINS: 'http://localhost:4173,http://127.0.0.1:4173',
        }),
      /at least one non-loopback origin/,
    );
  });

  it('accepts the Patch release wildcard as a production origin', async () => {
    const { runtime } = await loadRuntimeConfig({
      ...base,
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://*-production.patchusercontent.com',
    });
    assert.deepEqual(runtime.corsOrigins, ['https://*-production.patchusercontent.com']);
  });

  it('reads TRUST_PROXY over ops.trust_proxy', async () => {
    const { runtime } = await loadRuntimeConfig({ ...base, TRUST_PROXY: 'true' });
    assert.equal(runtime.trustProxy, true);
    const fallback = await loadRuntimeConfig({ ...base, TRUST_PROXY: 'false' });
    assert.equal(fallback.runtime.trustProxy, false);
  });
});
