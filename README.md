# RoleProbe

Tests whether an API lets users see or do things they shouldn't.

> Work in progress. Only scan APIs you own or have permission to test.

## Run it

```bash
docker compose up --build
```

Then open http://localhost:3000. The demo HR API runs at http://localhost:4000.

## Demo API

To try it in RoleProbe, create a project with the file `demo-api/openapi.yaml` and this base URL:

- `http://demo-api:4000` when RoleProbe runs in Docker Compose
- `http://localhost:4000` when it runs with `npm run dev`

The demo API is insecure on purpose. [demo-api/BUGS.md](demo-api/BUGS.md) lists its planted bugs.

```bash
docker compose exec demo-api node tokens.ts      # print tokens for the demo users
DEMO_MODE=fixed docker compose up -d demo-api    # switch to the version without bugs
```

## Safety

- Only hosts in `SCAN_ALLOWED_HOSTS` can be scanned. The default is the demo API.
- Private addresses need `+private` on their allowlist entry. Cloud metadata addresses are always refused.
- Each request connects to the exact IP address that was checked, and redirects are never followed.
- Scans send GET requests only, unless other methods are turned on for that scan.
- Requests are spaced out, time out after 10 seconds, and stop at 1 MB of response.
- Tokens are encrypted with AES-256-GCM and masked in findings. The key is created on first run
  and kept outside the database. If you delete it, saved tokens can no longer be read.
- RoleProbe has no user accounts, so it only answers on localhost. Do not deploy it publicly.

## Develop

```bash
cp .env.example .env
npm ci
docker compose up -d --wait db
npm run db:generate
npm run db:deploy
npm run dev
```

Checks: `npm run typecheck`, `npm run lint`, `npm test`.
