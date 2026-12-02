/**
 * Ambient Vite client types plus the build-time server-origin and baked-config flags.
 */
/// <reference types="vite/client" />

/**
 * The game server's origin, baked into the bundle by `apps/client/vite.config.ts`
 * from `PL_PATCH_SERVER_ORIGIN` at build time. Empty in a local build, where the
 * Vite proxy answers for the server on the page's own origin.
 */
declare const __PL_SERVER_ORIGIN__: string;

/**
 * Defined as `true` by a build (`vite.config.ts`). The config loaders answer
 * from `config/generated/bakedConfig.ts` when it is set, and fetch `/config/*`
 * when it is not — `vite` dev and `node --test` never define it.
 */
declare const __PL_BAKED_CONFIG__: boolean;
