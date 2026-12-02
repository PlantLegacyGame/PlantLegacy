/** Vite dev-server and production-build configuration for the browser client. */

import process from 'node:process';
import { defineConfig } from 'vite';

// The game server's port, not the dev server's. `pnpm dev` passes it through,
// so a stack started with PORT=8090 proxies to 8090 instead of a hardcoded 8080
// that belongs to a different (or no) server.
const SERVER_PORT =
  process.env.PL_SERVER_PORT && process.env.PL_SERVER_PORT !== '0'
    ? Number(process.env.PL_SERVER_PORT)
    : 8080;
const serverOrigin = `http://127.0.0.1:${SERVER_PORT}`;

// Where the built client calls its API from.
//
// A Patch release is served from Patch's own host, which has no server of its
// own, so the API origin is baked into the bundle here instead of being read
// from a meta tag at runtime. A local build leaves it empty and the Vite proxy
// answers on the page's origin.
const patchServerOrigin = process.env.PL_PATCH_SERVER_ORIGIN?.trim() ?? '';

// `./` is what a release needs: Patch serves the files at the top of the
// release (or under the folder a recipe names), never at a site root prefix.
// The GitHub Pages workflow passes PL_CLIENT_BASE=/PlantLegacy/ for the old
// static preview, which still lives at a sub-path. Dev keeps `/`, which is the
// only base a dev server serves coherently.
const baseOverride = process.env.PL_CLIENT_BASE?.trim();

export default defineConfig(({ command }) => ({
  root: '.',
  base: baseOverride || (command === 'build' ? './' : '/'),
  publicDir: 'public',
  define: {
    __PL_SERVER_ORIGIN__: JSON.stringify(patchServerOrigin),
    // Tells `config/configSource.ts` to answer from the baked map. Set only for
    // a build, so dev and the tests keep reading config/*.json from the server.
    __PL_BAKED_CONFIG__: 'true',
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    modulePreload: {
      polyfill: false,
    },
    // Vite strips the licence notices of everything it bundles. Most of those
    // licences ask for them to be kept, and a Patch release carries the file.
    license: { fileName: 'THIRD-PARTY-NOTICES.md' },
  },
  plugins: [
    {
      name: 'shader-reload',
      handleHotUpdate({ file, server }) {
        if (file.endsWith('.wgsl')) {
          server.ws.send({ type: 'full-reload' });
        }
      },
    },
  ],
  server: {
    host: '0.0.0.0',
    port: 4173,
    strictPort: true,
    proxy: {
      '/health': serverOrigin,
      '/ready': serverOrigin,
      // The HUD reads the server's own metrics snapshot for its online count.
      '/metrics': serverOrigin,
      // The title screen reads the world clock before any socket exists.
      '/world': serverOrigin,
      '/config': serverOrigin,
      // The seed scene's archetypes, areas, bounds and balance.
      '/spawn': serverOrigin,
      // Dev-tool probes and actions (/dev/config). Without this the browser asked
      // Vite, got a 404, and the dev panel refused to open in the very
      // environment it is allowed in.
      '/dev': serverOrigin,
      '/auth': serverOrigin,
      '/ws': {
        target: `ws://127.0.0.1:${SERVER_PORT}`,
        ws: true,
      },
    },
  },
}));
