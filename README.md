# RoleProbe

Tests whether an API lets users see or do things they shouldn't.

> Work in progress. Only scan APIs you own or have permission to test.

## Run it

```bash
docker compose up --build
```

Then open http://localhost:3000.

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
