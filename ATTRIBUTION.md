# Attribution

**Status:** current. No third-party **asset files** are in the repository; bundled npm dependencies are listed in the notes below.

Every asset added to the project must be recorded here **before** it is used.
C01's asset loader will fail the build when a file has no entry in this manifest
(DESIGN.md Part 19, D-19).

## Rules

- Free licenses only: CC0, public domain, MIT, Apache-2.0, BSD, OFL.
- **No NonCommercial licenses.** Spores are sold for real money, which makes the
  project commercial.
- Self-host every file. No hotlinking and no CDN dependency.
- Record the exact source URL, author, license, and the files it covers.
- Modified assets state what changed.

## Manifest

| Asset | Files | Author | License | Source | Modified |
|---|---|---|---|---|---|
| _none yet_ | — | — | — | — | — |

## Audio

| Asset | Files | Author | License | Source | Modified |
|---|---|---|---|---|---|
| _none yet_ | — | — | — | — | — |

## Fonts

| Asset | Files | Author | License | Source | Modified |
|---|---|---|---|---|---|
| _none yet_ | — | — | — | — | — |

## Notes

The client bundles third-party **code** dependencies through pnpm (Three.js,
Rapier, Vite, `@vitejs/plugin-legacy`, `ws`, `pg`, `bcryptjs`, `jsonwebtoken`,
`@node-rs/argon2`); their licenses travel with the packages in `node_modules`,
and none are committed as asset files. `pnpm docs:check` fails when a declared
dependency has no row below, so a new package cannot arrive unattributed. The UI
still uses system fonts and hand-written CSS. No image, model, texture, sound or
font file is committed, so the asset manifest stays empty.

### Server runtime dependencies

| Package | Version | License | Purpose |
|---|---|---|---|
| `@dimforge/rapier3d-compat` | 0.21.0 | Apache-2.0 | Rapier physics: plant capsule colliders and the ground trimesh the crawl and damage pipeline test against. Collision geometry only, never a determinism authority (ADR-083) |
| `@node-rs/argon2` | 2.2.2 | MIT | Argon2id password hashing (`argon2_*` in `config/accounts.json`) |
| `bcryptjs` | 2.4.3 | MIT | Legacy bcrypt password-hash verification only (`bcrypt_cost` in `config/accounts.json`) |
| `jsonwebtoken` | 9.0.2 | MIT | JWT access/refresh tokens |
| `pg` | 8.13.0 | MIT | PostgreSQL client |
| `ws` | 8.22.1 | MIT | WebSocket server |

### Client runtime dependencies

| Package | Version | License | Purpose |
|---|---|---|---|
| `@dimforge/rapier3d-compat` | 0.21.0 | Apache-2.0 | Rapier physics: plant colliders, the ground trimesh and the Rapier world the client steps for collision (ADR-083) |
| `three` | 0.187.0 | MIT | 3D rendering |
| `ws` | 8.22.1 | MIT | WebSocket client |

### Dev dependencies (not bundled)

| Package | Version | License | Purpose |
|---|---|---|---|
| `@biomejs/biome` | 2.6.4 | MIT | Lint + format |
| `@types/bcryptjs` | 2.4.6 | MIT | bcryptjs types |
| `@types/node` | 24.19.2 | MIT | Node types |
| `@types/pg` | 8.11.0 | MIT | pg types |
| `@types/ws` | 8.18.2 | MIT | ws types |
| `@types/three` | 0.187.0 | MIT | three types |
| `@types/jsonwebtoken` | 9.0.7 | MIT | jwt types |
| `@vitejs/plugin-legacy` | 8.2.3 | MIT | Legacy browser support |
| `@webgpu/types` | 0.1.74 | Apache-2.0 | WebGPU types |
| `glslang-wasm` | 1.1.1 | MIT (wrapper), BSD-3-Clause (glslang), Apache-2.0 (SPIRV-Cross) | Khronos glslang in WebAssembly: compiles the orbital fragment shader in `node --test`, with no GPU and no browser |
| `happy-dom` | 21.0.4 | MIT | Real DOM implementation for the HUD and Inspect wiring tests in `node --test` |
| `tsx` | 4.23.15 | MIT | TypeScript execution |
| `typescript` | 5.9.3 | Apache-2.0 | TypeScript compiler |
| `vite` | 8.3.5 | MIT | Build tool |
| `vite-plugin-string` | 1.2.3 | MIT | String import plugin |
