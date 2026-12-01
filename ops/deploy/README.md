# Deploy

## Staging
1. Build client: `pnpm --filter @plant-legacy/client build` → upload `apps/client/dist/` to GitHub Pages
2. Run server: `docker compose -f ops/compose.yml up -d --build`
3. Expose it with Tailscale Funnel (`tailscale funnel --bg 8080`) and set `STAGING_SERVER_ORIGIN` to the Funnel origin

## Fixed URL
1. `tailscale set --hostname plantlegacy-api` (overrides the OS hostname; no Windows rename, no restart)
2. `tailscale funnel --bg 8080` → prints `https://plantlegacy-api.tail5b64b6.ts.net`, stable across restarts
3. Set `STAGING_SERVER_ORIGIN=https://plantlegacy-api.tail5b64b6.ts.net` in GitHub repo variables

A named Cloudflare Tunnel needs a domain in your Cloudflare zone; a Tailscale
Funnel needs no domain, but it is beta and bandwidth-capped.

Server and client are deployed separately (client static, server owns state).
