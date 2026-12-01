# Deploy and environments

**Status:** O01 shipped the pipeline. Staging is a GitHub Pages client plus the
local Docker compose stack, exposed at a stable HTTPS origin by a **Tailscale
Funnel** (`https://plantlegacy-api.tail5b64b6.ts.net`). A **named Cloudflare
Tunnel** with a domain you own stays the long-term path (ADR-079, ADR-080); a
quick tunnel is a throwaway test only. The pre-alpha release is a single-player
itch.io demo, not the staging multiplayer server.

This is the single operations document: environments, the command-by-command
first deploy, daily start/stop, troubleshooting, secrets and the security
checklist.

## Pre-alpha demo (itch.io)

The pre-alpha release is a **free single-player demo on itch.io**. Donations are
the only money path; they grant no Spores, items, advantage or account status.
There is no registration, no paid Spore purchase and no real-money switch in the
demo. The demo is desktop-first; mobile is post-alpha.

The packaging is settled (DESIGN Part 16 item 18): the first demo is a
**downloadable build that bundles the existing server**, so it reuses the
server's authority and does not depend on the staging tunnel. An HTML5 local
simulation in a worker is a later option if reach matters more than shipping
speed. The itch.io page needs the donation link and the honest "what works now"
list from [`what-works-now.md`](./what-works-now.md).

## Environments

| Environment | Client | Server | Postgres | `NODE_ENV` |
|---|---|---|---|---|
| Local | Vite dev server `http://localhost:4173` | `http://127.0.0.1:8080` | optional, compose on `127.0.0.1:5432` | `local` |
| Staging | GitHub Pages URL | Docker compose on this PC, exposed by a Tailscale Funnel | same compose stack, named volume | `staging` |
| Production | same static build, separate origin | VM or larger host | managed or same host | `production` |

Environment is selected **only** by `NODE_ENV`; it is never inferred from a
hostname. The same image and the same static build move between environments.

Staging is **not independent** right now: it needs this PC, the compose stack and
the Tailscale Funnel to stay running. If the PC sleeps or the stack stops,
staging goes down — but the URL no longer changes when it comes back.

**What you need:** a GitHub account, Node 24 and pnpm 10, Docker Desktop (WSL 2
backend on Windows), `cloudflared`, and the repository
`PlantLegacyGame/PlantLegacy`. Replace `<...>` placeholders with your own values.

## 1. First push (skip if the repo exists)

Create an **empty** repository on GitHub first: <https://github.com/new>. Do
**not** add a README, .gitignore or license.

```powershell
cd ~/PlantLegacy

git config --global user.name "Your Name"
git config --global user.email "you@example.com"

git add .
git commit -m "T00 + O01: foundation, config, CI, deploy skeleton"
git branch -M main

git remote add origin https://github.com/PlantLegacyGame/PlantLegacy.git
git push -u origin main
```

When Git asks for a password, use Git Credential Manager or a fine-grained
personal access token scoped to this repository (Contents = Read and write).
`ci` must be green on the Actions tab before continuing.

## 2. Enable Pages and the staging variable

1. **Settings → Pages → Build and deployment → Source = GitHub Actions.**
2. **Settings → Secrets and variables → Actions → Variables → New repository
   variable**: `STAGING_SERVER_ORIGIN` = the Funnel origin from step 4
   (`https://plantlegacy-api.tail5b64b6.ts.net`). No trailing slash, no path. It
   must be the **server** origin, never the Pages URL.
3. Run **Actions → deploy-staging → Re-run all jobs** (or push again).

The client URL is `https://plantlegacygame.github.io/PlantLegacy/`. The build
bakes `STAGING_SERVER_ORIGIN` into the bundle as the API origin (through
`PL_PATCH_SERVER_ORIGIN`); if the variable is empty the page still loads with
its configs baked into the bundle (`pnpm bake:config`, run by the client build),
but `/health`, `/world/time`, `/spawn/options` and `/ws` are called on the Pages
host and fail.

### A config change is a new build

The client's `/config/*` documents are baked into the bundle at build time
(`pnpm bake:config`, run by the client build) because a Patch release is served
from Patch's host, where there is no server to fetch them from. `config/*.json`
is therefore no longer live for a deployed client: editing a tunable changes the
server on the next restart and the dev client on the next page reload, but it
does not reach the browser of anyone playing a release.

- **Client-readable config means rebuild.** Any system under `apps/client/src`'s
  `/config/<system>` reads goes into the bundle. The list is generated rather
  than written down (`node tools/bake-config/build.mjs` prints it), so treat
  "does the client read this file?" as the question, not a memorised list.
- **`pnpm bake:check` is the alarm.** It fails when `bakedConfig.ts` no longer
  matches `config/*.json`, and it runs in `verify` and in CI before typecheck.
- **A release then goes through review again.** On Patch, config that changes
  play for players is a new build, a new version and a new review — plan a
  tuning change as a release, not a hotfix.
- **The server-only systems are unaffected.** `net_proto`, `ops`, `world` and
  the rest of the simulation's own tunables are read at boot by the server and
  were never in the bundle; changing those is still a restart.

## 3. Start the server and Postgres

Create `ops/.env` once (gitignored; never commit it):

```powershell
cd ~/PlantLegacy

@'
NODE_ENV=staging
CORS_ORIGINS=https://plantlegacygame.github.io,https://plantlegacy-api.tail5b64b6.ts.net,https://*-production.patchusercontent.com,https://*.createsummer.com,http://localhost:4173,http://127.0.0.1:4173,http://localhost:4174
JWT_SECRET=<paste a 48-byte base64url secret>
'@ | Set-Content ops/.env
```

`POSTGRES_PASSWORD` is intentionally unset on the current machine: the existing
`ops_pgdata` volume was initialised with the compose default, and changing it now
breaks authentication. Use `down -v` only if you accept losing the volume.

```powershell
docker compose -f ops/compose.yml up -d --build
docker compose -f ops/compose.yml ps
curl.exe http://127.0.0.1:8080/health
curl.exe http://127.0.0.1:8080/ready
```

Expected: both 200; `/health` shows `"database":"ok"` and `"config_files":80`
(the count is owned by `docs/tunables.md`); `/ready` shows `"ready":true`. Compose auto-loads `ops/.env`; the server itself
reads `process.env` directly and has no dotenv loader (ADR-011).

## 4. Expose the server with Tailscale Funnel

Install Tailscale and sign in once, then enable Funnel for the tailnet (the same
page also turns on HTTPS certificates). After that, in a second terminal:

```powershell
tailscale set --hostname plantlegacy-api   # overrides the OS hostname; do not rename Windows

tailscale funnel --bg 8080
```

It prints the origin, and unlike a quick tunnel this one is stable across
restarts: `https://plantlegacy-api.tail5b64b6.ts.net`. Funnel forwards only
`:8080` — Postgres stays bound to `127.0.0.1:5432` and is never exposed. Funnel is
a beta feature: traffic is bandwidth-capped and the origin is reachable by
anyone who has it, so the server's own origin policy and accounts are the gate.

```powershell
curl.exe https://plantlegacy-api.tail5b64b6.ts.net/health
curl.exe https://plantlegacy-api.tail5b64b6.ts.net/ready
curl.exe https://plantlegacy-api.tail5b64b6.ts.net/config/plant_renderer
```

## 5. Connect the two halves

1. Put the Funnel origin in `ops/.env` (`CORS_ORIGINS`), then restart the server:
   `docker compose -f ops/compose.yml up -d server`.
2. Set the `STAGING_SERVER_ORIGIN` repository variable to the same origin,
   `https://plantlegacy-api.tail5b64b6.ts.net` (a variable, not a secret).
3. Re-run `deploy-staging` (or push a commit).
4. Open <https://plantlegacygame.github.io/PlantLegacy/>.

Expected in the browser: the canvas renders; the hint card appears after
`WELCOME`; DevTools → Network shows `wss://plantlegacy-api.tail5b64b6.ts.net/ws`
with status **101**;
`/config/onboarding` and `/config/plant_renderer` return **200**; no
`THREE.WebGLProgram` or CORS errors. Two tabs show two plants.

## 6. Local development and daily commands

```powershell
pnpm dev        # client :4173 (localhost, not 127.0.0.1 — Vite binds IPv6), server :8080
pnpm verify     # lint + typecheck + config:validate + tests, before pushing
```

Vite proxies `/health`, `/ready`, `/config` and `/ws`, so no CORS work is needed
locally.

| Goal | Command |
|---|---|
| Start staging stack | `docker compose -f ops/compose.yml up -d --build` |
| Stop staging stack | `docker compose -f ops/compose.yml down` (add `-v` only to lose `ops_pgdata`) |
| Start Funnel | `tailscale funnel --bg 8080` |
| Trigger deploy | `git commit --allow-empty -m "deploy" && git push origin main` |
| Logs | `docker compose -f ops/compose.yml logs server` (or `postgres`) |

## 7. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| CORS policy error | `CORS_ORIGINS` lacks the exact Pages origin or the current tunnel origin. Update `ops/.env`, restart the server. |
| Mixed content | Pages is HTTPS and the API is HTTP. Use the HTTPS tunnel. |
| WebSocket closes with 4001 | The handshake `Origin` is not in `CORS_ORIGINS`. |
| `/config/plant_renderer` 404 | The image predates the route. Rebuild; locally check the Vite `/config` proxy. |
| `THREE.WebGLProgram` shader error | A shader redeclared `#version`, precision, or a built-in (ADR-016). |
| Pages 404 | Pages source must be **GitHub Actions**; check the `deploy-staging` run. |
| Page loads, nothing connects | `STAGING_SERVER_ORIGIN` empty or stale. Fix and re-run the deploy. |
| `permission denied ... docker.sock` | `sudo usermod -aG docker $USER`, then log out and back in. |
| `port is already allocated` | `Get-NetTCPConnection -State Listen -LocalPort 8080,5432`. |
| `password authentication failed` | The volume was created with another password. Restore it, or `down -v` (data loss). |
| `/ready` is 503 | Postgres unreachable. `docker compose ... logs postgres` and `... logs server`. |

## 8. Secrets and health

- Secrets are **only** environment variables. There is no secrets file in the
  repository; `.env` is gitignored and `ops/.env` is local-only.
- GitHub Actions **secrets** hold deploy credentials; repository **variables**
  hold non-secret values such as `STAGING_SERVER_ORIGIN`.
- Never paste a secret into a task record, a config file, a log line or an AI
  session. If one leaks, rotate it before continuing.
- The server needs **two** secrets, not one:
  - `DATABASE_URL` (its password) — the value Compose assembles from
    `POSTGRES_USER` / `POSTGRES_PASSWORD`.
  - `JWT_SECRET` (ADR-040) — signs account access and refresh tokens. It is
    **required when `NODE_ENV=production`**: the server throws
    `JWT_SECRET environment variable is required in production` at the first
    account call instead of starting with a guessable key. In `local` and
    `staging` an unset value falls back to the fixed string
    `dev-secret-change-in-production` and logs a warning on every start, which is
    fine on a laptop and not fine on the tunnel: anyone who has read
    `.env.example` can mint a token. Generate one with
    `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`
    and put it in `ops/.env` beside `NODE_ENV`.
- Rotating `JWT_SECRET` invalidates every issued access and refresh token, so
  every signed-in player is signed out. Do it deliberately, not as part of a
  routine deploy.

| Probe | Meaning | Failure action |
|---|---|---|
| `GET /health` | process alive; DB may be `degraded` | restart the container if it stops returning 200 |
| `GET /ready` | can serve players (DB required and reachable) | keep it out of the load balancer until 200 |

The Dockerfile declares a `/health` `HEALTHCHECK`. Compose restarts are manual
until O02 adds a supervisor and backup/restore drill.

**Security checklist**

- [ ] `ops/.env` is not committed (`git status` must not list it).
- [ ] `CORS_ORIGINS` contains only the Pages origin, the current tunnel origin,
      the store origins (`https://*-production.patchusercontent.com`,
      `https://*.createsummer.com`) and local dev origins.
- [ ] Postgres is bound to `127.0.0.1`, never tunnelled.
- [ ] The GitHub token is scoped to this repository.
- [ ] `curl https://plantlegacy-api.tail5b64b6.ts.net/health` works and no plain
      `http://` origin is exposed publicly.
- [ ] `ops/.env` and `STAGING_SERVER_ORIGIN` name the same Funnel origin. It no
      longer rotates; they only change if the Tailscale device is renamed.

## 9. Persistent host: the free options

A machine you own with a named Cloudflare tunnel or a Tailscale Funnel in front,
or a free VM, removes the dependency on the rotating quick-tunnel URL. None of
these costs money: a Tailscale Funnel needs no domain at all, a named Cloudflare
tunnel needs a domain (or a free delegated subdomain), and Oracle's Always Free
tier needs a card only to verify identity. The quick tunnel stays a development
convenience.

- **Named Cloudflare tunnel (free, fixed URL):** Zero Trust → Networks → Tunnels
  → create → `cloudflared service install <token>`. Set
  `STAGING_SERVER_ORIGIN` once.
- **Free hosts, checked 2026-11-28.** Oracle Cloud Always Free: 2 ARM OCPUs and
  12 GB (cut from 4/24 in June 2026), 200 GB of block storage, 10 TB of egress a
  month, free with no end date, a card for identity verification, and idle
  instances can be reclaimed. Google Cloud e2-micro: one free instance-month in
  us-west1/us-central1/us-east1, 1 GB RAM, 30 GB disk, billing account required.
  Render: no card, 750 instance-hours a month, 512 MB, spins down after 15
  minutes without traffic and its free Postgres expires after 30 days. Koyeb now
  wants a card and a $29 hold; Railway gives $1 of credit a month and sleeps;
  Fly.io has no free allowance left.
- A sleeping host misses ticks, so do not run the world on Render. Postgres is
  the other half: Neon's free plan (1 GB, 100 compute-hours a month, no card,
  scales to zero when idle) is the usual answer when the database is not on the
  same box as the server.
- **Recommendation for this project:** Oracle Cloud Always Free, one A1 instance
  running `ops/compose.yml` with a named tunnel in front. It is the only free
  host here that is always on with the RAM and disk for Postgres beside the
  server. Named Cloudflare tunnels need a domain you own (a `.com` is about
  $10/year); a quick tunnel's URL changes on every restart and is a development
  convenience only.
- **Hosting it at home (also free):** a Cloudflare Tunnel on a machine you own is
  the one home route Patch accepts. `cloudflared` dials out, so there is no port
  forwarding, CG-NAT does not matter and the home IP stays hidden; the tunnel
  gives a stable HTTPS/WSS hostname that `connects_to` can name. A *named* tunnel
  needs a hostname in a Cloudflare zone: a domain you own (~$10/year) or a free
  subdomain whose DNS is delegated to Cloudflare (`eu.org`, `us.kg` — free but a
  manual signup and a wait). A quick tunnel (`trycloudflare.com`) needs nothing
  and is enough for a private release while you decide.
  - **Port forwarding plus DuckDNS does not work for Patch.** The declared host
    must be an `https://`/`wss://` *host name*, so it needs a certificate and a
    stable name; a home IP, or `IP:port`, is neither.
  - **Tailscale Funnel can serve players, within limits.** Plain Tailscale is for
    reaching the box yourself (SSH, a phone test): a player's browser cannot join
    a tailnet. Funnel publishes one port at
    `https://<device>.<tailnet>.ts.net`, so it needs no domain, but it is beta,
    bandwidth-capped and has no WAF or caching — which is why a named Cloudflare
    Tunnel remains the long-term path.
  - **The real cost of home hosting is uptime, not money.** Windows Update
    reboots, a power cut or a sleeping laptop stops the world mid-season, and a
    published release stays published while it is down. Electricity for a
    desktop left on is roughly $5–13/month; a laptop or mini PC is less.

On the host, use the same compose file and put a TLS proxy (Caddy, nginx) or a
named tunnel in front of `:8080`; never expose `:8080` or `:5432` directly.

With the tunnel there is no proxy left to run: Cloudflare terminates TLS and
`cloudflared` dials out, so neither port is reachable from outside.

### Home tunnel: the two committed files

`ops/cloudflared/config.yml` names the tunnel, its credentials file and the
hostname; `ops/compose.home.yml` adds `cloudflared` beside the server and sets
`TRUST_PROXY=true`, so the rate limiter sees players rather than the tunnel. The
credentials JSON is the tunnel's key: it is gitignored, and it is the one file
you create locally and never commit.

```bash
cd ~/PlantLegacy
cloudflared tunnel login                  # browser: choose the zone
cloudflared tunnel create plantlegacy     # prints <TUNNEL_ID>
cloudflared tunnel route dns plantlegacy game.example.com

cp ~/.cloudflared/<TUNNEL_ID>.json ops/cloudflared/<TUNNEL_ID>.json
# edit ops/cloudflared/config.yml: tunnel: <TUNNEL_ID>,
# credentials-file: /etc/cloudflared/<TUNNEL_ID>.json, hostname: game.example.com
cloudflared --config ops/cloudflared/config.yml tunnel ingress validate   # prints OK

docker compose -f ops/compose.yml -f ops/compose.home.yml up -d --build

curl https://game.example.com/health
curl https://game.example.com/ready
```

Before any DNS exists, a quick tunnel proves the server end to end with no
account at all: `cloudflared tunnel --url http://localhost:8080` prints an
`https://<random>.trycloudflare.com` URL that serves `/health`, `/ws` and a
private Patch release. It changes on every restart, so never name it in
`connects_to` for anything but a throwaway test.

```bash
sudo apt update && sudo apt install -y docker.io docker-compose-plugin
sudo usermod -aG docker "$USER"
newgrp docker

git clone https://github.com/PlantLegacyGame/PlantLegacy.git
cd PlantLegacy

export NODE_ENV=staging
export POSTGRES_PASSWORD=<strong-hex-password>
export CORS_ORIGINS=https://plantlegacygame.github.io
docker compose -f ops/compose.yml up -d --build

curl http://localhost:8080/health
curl http://localhost:8080/ready
```

GitHub Pages is HTTPS, so the API origin must be HTTPS too or the browser blocks
it as mixed content.

### Pointing a Patch release at this server

A release calls the API from `https://<project-id>-production.patchusercontent.com`.
`ops.cors_origins` admits it with one wildcard label
(`https://*-production.patchusercontent.com`); the WebSocket handshake asks the
same policy, so HTTP and the socket agree. Patch itself has to be told the host,
in the game's settings, and a person there reviews it before a release goes out:

```bash
curl -X PATCH https://patch.gg/api/v1/games/<owner>/<slug>/settings \
  -H "Authorization: Bearer $PATCH_API_KEY" -H 'content-type: application/json' \
  -d '{"connects_to": ["https://api.example.com", "wss://api.example.com"]}'
```

Host and optional port only, no path. The production boot has three requirements
of its own: `NODE_ENV=production`, `JWT_SECRET` of at least 32 characters (the
server refuses to start without it), and an allowlist with at least one
non-loopback origin (also refused at start, because every browser would be
403'd). Behind a tunnel or a VM's TLS proxy set `TRUST_PROXY=true` so rate
limits see the player's address rather than the proxy's.

## 10. What O02 adds

Migrations on deploy, automated backups, a restore drill and server deploy
automation. Until then, a server deploy is a deliberate
`docker compose up -d --build` on the host.
