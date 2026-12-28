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
