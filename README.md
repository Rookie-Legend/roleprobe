# RoleProbe

[![CI](https://github.com/Rookie-Legend/roleprobe/actions/workflows/ci.yml/badge.svg)](https://github.com/Rookie-Legend/roleprobe/actions/workflows/ci.yml)

RoleProbe tests whether an API lets users see or do things they shouldn't.

You give it an API's OpenAPI file and tokens for a few test users. It sends the same requests as each
user, compares the responses, and reports the ones that should have been refused. For example: Alice is
an employee, and she can open Bob's payslip by changing the ID in the URL.

> **Only scan APIs you own or have permission to test.**

![Scan results with six findings, the most severe first](docs/images/scan-results.jpg)

**Contents:**
[The problem](#the-problem) ·
[Features](#features) ·
[Quick start](#quick-start) ·
[Using it](#using-it) ·
[How it works](#how-it-works) ·
[The six checks](#the-six-checks) ·
[Results](#results) ·
[Security](#security) ·
[Demo API](#demo-api) ·
[Design decisions](#design-decisions) ·
[Limitations](#limitations) ·
[Reference](#reference) ·
[Development](#development) ·
[Troubleshooting](#troubleshooting)

## The problem

Broken access control is hard to spot with ordinary tests. The request is valid, the user is logged in,
and the API answers with status 200. The only thing wrong is *who* got the answer.

RoleProbe looks for two kinds from the [OWASP API Security Top 10](https://owasp.org/API-Security/editions/2023/en/0x11-t10/):

| Kind | What goes wrong | Example |
|---|---|---|
| **BOLA**, also called IDOR | The API doesn't check who owns a record | Alice requests `/payslips/102`, which is Bob's, and gets it |
| **BFLA** | The API doesn't check the caller's role | An employee calls `/admin/salaries` and gets everyone's pay |

It also tests four common mistakes in how APIs check login tokens: accepting no token, a changed token,
an unsigned token or an expired token.

## Features

- **Imports OpenAPI 3** files in JSON or YAML and lists every endpoint.
- **Six checks** for broken access control and weak token handling.
- **Compares real responses** with what an allowed user gets, instead of trusting status codes.
- **Explains each finding:** severity, confidence, the request, the response, why it was flagged and how to fix it.
- **Exports a report** in Markdown. Here is a [sample](docs/sample-report.md).
- **Built to be safe:** host allowlist, SSRF protection, GET requests only by default, and encrypted tokens.
- **Includes a demo API** with planted bugs and an answer key, so the scanner itself can be measured.

## Quick start

You need [Docker](https://docs.docker.com/get-docker/) with Compose. From this folder:

```bash
docker compose up --build
```

This starts PostgreSQL, creates the tables, and runs two servers:

| Address | What it is |
|---|---|
| http://localhost:3000 | RoleProbe |
| http://localhost:4000 | The demo HR API, which is insecure on purpose |

With the stack running, create a demo project that is ready to scan. This needs Node 24, but no `npm install`:

```bash
npm run demo:load
```

Open the link it prints and choose **Run scan**. It takes about 6 seconds.

To stop everything, run `docker compose down`. Adding `-v` also deletes your projects and the token encryption key.

## Using it

These steps use the demo API, but they are the same for any API.

**1. Create a project.** Enter a name, a base URL and an OpenAPI 3 file. For the demo, use
`http://demo-api:4000` and the file `demo-api/openapi.yaml`.

**2. Set who should be allowed to call each endpoint.** The file rarely says this clearly, so every endpoint
starts as "Not reviewed", and nothing is sent to it until you choose:

| Choice | Meaning | Demo example |
|---|---|---|
| Public | Anyone, without logging in | `/holidays` |
| Any logged-in user | Every user with a valid token | `/employees` |
| Owner only | The user who owns the record, plus any roles you list | `/payslips/{payslipId}`, plus `admin` |
| Specific roles | Only the roles you list | `/admin/salaries`, for `admin` |

![The endpoint list, with a choice of who should be allowed for each one](docs/images/endpoints.jpg)

**3. Add test users.** Each has a name, a role, a token, an optional expired token, and the records they own,
written as `payslip: 101`. The record type must match the one you gave the endpoint. Add at least two users
with the same role, and one for each other role. This prints everything you need for the demo users:

```bash
docker compose exec demo-api node tokens.ts
```

**4. Run a scan.** Only GET requests are sent, unless you tick the box for POST, PUT, PATCH and DELETE.
Those can change or delete data in the API.

**5. Read the findings.** They are sorted by severity, and you can filter them. Each one shows the evidence:

![A finding with the request, the response and what the allowed user got](docs/images/finding.jpg)

**6. Download the report** as a Markdown file.

### Scanning your own API

RoleProbe refuses any host you haven't listed. Create a `.env` file next to `docker-compose.yml` and set
`SCAN_ALLOWED_HOSTS`. The port is always required:

```bash
SCAN_ALLOWED_HOSTS=demo-api:4000+private,staging.example.com:443
```

Add `+private` only if the host is on your own machine or network. Then run `docker compose up -d` again.

From inside Docker, `localhost` means RoleProbe's own container. To scan an API running directly on your
computer, use `npm run dev` instead (see [Development](#development)).

## How it works

```mermaid
flowchart LR
  user([You]) --> ui[Next.js pages and API routes]
  ui --> db[(PostgreSQL)]
  ui --> runner[Scan runner]
  runner --> checks[Six checks]
  checks --> compare[Baseline comparison]
  checks --> client[Scanner client]
  client --> guard{Allowlist and SSRF guard}
  guard -->|allowed| api[API being scanned]
  guard -->|refused| stop[Scan stops]
  runner -->|masked results| db
```

All requests to a scanned API go through one function, in `lib/scanner/client.ts`. That is where the safety
rules are applied, so no check can skip them.

### The baseline

Every check first makes the request as someone who **should** be allowed. That shows what success looks like.
It then makes the same request as the attacker and compares the two:

```mermaid
sequenceDiagram
  participant R as RoleProbe
  participant A as API being scanned
  R->>A: GET /payslips/102 with Bob's token
  A-->>R: 200, Bob's payslip (the baseline)
  R->>A: GET /payslips/102 with Alice's token
  A-->>R: 200, Bob's payslip again
  R->>A: GET /payslips/102 with no token
  A-->>R: 401 (so tokens are checked, but ownership is not)
  Note over R: Finding: BOLA
```

The last request runs only when something looks wrong. If the endpoint works with no token at all, that is the
real bug, and only the missing token check reports it.

### Deciding the outcome

| The attacker's response | Outcome |
|---|---|
| Status 3xx or 4xx, except 429 | Passed: the API refused |
| Success status, but an error in the body, such as `{"error": "Not allowed"}` | Passed: the API refused |
| At least 80% of values match the baseline | **Finding**, high confidence |
| 50% to 80% of values match | **Finding**, medium confidence |
| Fewer values match, or there is no data to compare | Inconclusive: check it by hand |
| Status 429 or 5xx, a timeout, or a response over 1 MB | Inconclusive |
| The allowed user's own request failed | Inconclusive |

Matching most values, and not all of them, matters because some values change on every request. The demo payslips
include the time they were generated, so an exact comparison would miss that bug.

A check is **skipped** when it doesn't apply. Every outcome comes with a one-line reason.

## The six checks

| Check | What it sends | Used on | Severity |
|---|---|---|---|
| [Missing token](lib/checks/missing-token.ts) | No token | Every endpoint that isn't public | High, or critical for owner and role endpoints |
| [Tampered token](lib/checks/tampered-token.ts) | A changed payload with the old signature | Same, if the token is a JWT | Critical |
| [alg none](lib/checks/alg-none.ts) | An unsigned JWT with `alg` set to `none` | Same, if the token is a JWT | Critical |
| [Expired token](lib/checks/expired-token.ts) | An expired JWT that you supply | Same, if you supplied one | Medium |
| [BOLA / IDOR](lib/checks/bola.ts) | One user's token with another user's record ID | "Owner only" endpoints | High |
| [BFLA](lib/checks/bfla.ts) | The token of a role that isn't allowed | "Specific roles" endpoints | High |

- **Tampered token** adds a harmless extra claim. That is enough to break the signature, and the user stays the
  same, so an API that skips the signature check answers normally. A real attacker would change the user ID or role.
- **Expired token** first confirms that the token has really expired. A token that still works would look like a bug in the API.
- **BOLA** doesn't count users who share the record or have a role you allowed. It also checks that the response
  is about the requested record, because some APIs ignore the ID and return the caller's own data.
- **BFLA** tries one user from every role that should be refused.

## Results

Measured with `npm run demo:measure`, which scans the demo API in both modes and compares the findings with its
answer key, [demo-api/BUGS.md](demo-api/BUGS.md). There are 7 planted bugs, with at least one for each check.

| Demo mode | Methods | Planted bugs found | Missed | False alarms | Inconclusive | Time |
|---|---|---|---|---|---|---|
| vulnerable | GET only | 6 of 7 | BUG-7 | 0 | 3 | 5.5 s |
| vulnerable | all | 7 of 7 | none | 0 | 3 | 6.6 s |
| fixed | GET only | none planted | none | 0 | 0 | 5.5 s |
| fixed | all | none planted | none | 0 | 0 | 6.5 s |

- **BUG-7** is a POST request. The default scan only sends GET, so it misses this one on purpose.
- The **3 inconclusive** results are the token checks on an endpoint that works with no token at all. The missing
  token check already reports it, so they don't count the same bug again.
- **What this doesn't show:** the demo API was written for this project. These numbers show that the checks work
  as designed. They don't predict how RoleProbe would do on other APIs.

## Security

RoleProbe sends requests to addresses that a user types in, and it stores login tokens. Both could be abused:

| Risk | Protection |
|---|---|
| Scanning someone else's API | Only hosts in `SCAN_ALLOWED_HOSTS` can be scanned. The default is the demo API |
| Reaching internal services (SSRF) | Private addresses need an explicit `+private`. Cloud metadata addresses are always refused |
| A host name that changes its address after the check (DNS rebinding) | Each request connects to the exact IP address that was checked |
| Being redirected to another host | Redirects are never followed |
| Changing or deleting data | Only GET is sent, unless you opt in for that scan |
| Overloading the API | One request at a time, at least 100 ms apart, and one scan at a time |
| Slow or huge responses | Requests stop after 10 seconds or 1 MB, and scans after 10 minutes |
| A stolen database | Tokens are encrypted with AES-256-GCM. The key is in a separate file |
| Tokens leaking into results | Tokens are masked before a finding is saved, and never sent back to the browser |
| Another website using RoleProbe through your browser | It answers only when addressed as localhost, and accepts changes only as JSON |
| A hostile OpenAPI file | Limited to 5 MB. Files built to use up memory are refused |
| A scanned API adding content to the report | Its text is escaped or kept inside code blocks |

**RoleProbe has no user accounts, so run it locally and don't deploy it publicly.** Its ports are open only to
your own machine.

## Demo API

The [demo API](demo-api/app.ts) is a small HR system with made-up data and three users: Asha (an admin), and Alice
and Bob (employees). It has no dependencies, and runs in two modes:

- `vulnerable` has the 7 planted bugs. This is the default.
- `fixed` is the same API with every bug corrected.

```bash
DEMO_MODE=fixed docker compose up -d demo-api
```

| Bug | Endpoint | What is wrong |
|---|---|---|
| BUG-1 | `GET /employees` | Works without logging in |
| BUG-2 | `GET /leave-policy` | Never verifies the token's signature |
| BUG-3 | `GET /announcements` | Accepts unsigned tokens |
| BUG-4 | `GET /benefits` | Accepts expired tokens |
| BUG-5 | `GET /payslips/{payslipId}` | Returns any payslip to any logged-in user |
| BUG-6 | `GET /admin/salaries` | Never checks for the admin role |
| BUG-7 | `POST /admin/leave-requests/{leaveRequestId}/approve` | Never checks for the admin role |

It also has traps that behave correctly but could fool a careless scanner. For example,
`GET /leave-requests/{leaveRequestId}` refuses other users with status 200 and an error in the body.

## Design decisions

- **Never trust the status code alone.** Some APIs send errors with status 200, so the body has to match too.
- **Inconclusive is not a pass.** If the scanner can't tell, it says so. A false "passed" would hide a real bug.
- **One bug, one finding.** An endpoint that ignores tokens would fail nearly every check. Only the real cause is flagged.
- **You decide the rules.** Guessing who should have access would lead to wrong results in both directions.
- **The scanner stands alone.** `lib/scanner` and `lib/checks` know nothing about Next.js or the database, so they are tested without the UI.
- **The key is not in the database.** It is created on first run, so there is no secret to set up or commit by mistake.
- **Few dependencies.** The scanner and the demo API use Node's own HTTP and crypto modules.

## Limitations

- Findings hold real responses from the API, up to 4,000 characters each. Tokens are masked, but other personal data is not.
- Tokens are sent as `Authorization: Bearer`. Cookies and API key headers are not supported.
- Requests have no query parameters or body, so endpoints that need them end up inconclusive.
- Empty responses can't be compared, so they are inconclusive too. This includes a DELETE that returns nothing.
- The alg none check tries `none` only, not other spellings such as `None`.
- An OpenAPI path that uses `$ref` is refused.
- To change a test user's token, remove the user and add them again.

Left out of this version: user accounts, GraphQL, scheduled scans, crawling and cloud deployment.

## Reference

### Settings

Set these in `.env`. See [.env.example](.env.example).

| Variable | Default | What it does |
|---|---|---|
| `SCAN_ALLOWED_HOSTS` | The demo API | Hosts that may be scanned, as `host:port`, separated by commas |
| `DEMO_MODE` | `vulnerable` | Demo API mode: `vulnerable` or `fixed` |
| `DATABASE_URL` | Set by Docker Compose | PostgreSQL address. Needed only for `npm run dev` |
| `TOKEN_KEY_FILE` | `.data/token.key` | Where the encryption key is kept. Set by Docker Compose |
| `DEMO_JWT_SECRET` | Set by Docker Compose | Signs the demo users' tokens. Needed only for `npm run demo` |

### API routes

The pages use these routes, and scripts can too. Send bodies as `application/json`.

| Route | What it does |
|---|---|
| `POST /api/projects` | Creates a project from `name`, `baseUrl` and `spec` |
| `GET /api/projects/:id` | Returns a project and its endpoints |
| `DELETE /api/projects/:id` | Deletes a project and everything in it |
| `PATCH /api/endpoints/:id` | Sets who should be allowed |
| `POST /api/projects/:id/identities` | Adds a test user |
| `DELETE /api/identities/:id` | Removes a test user |
| `POST /api/projects/:id/scans` | Starts a scan and returns its ID straight away |
| `GET /api/scans/:id` | Returns a scan's status and results |
| `GET /api/scans/:id/report` | Downloads the Markdown report |
| `GET /api/health` | Shows whether the database is reachable |

### Database

```mermaid
erDiagram
  Project ||--o{ Endpoint : has
  Project ||--o{ Identity : has
  Project ||--o{ Scan : has
  Identity ||--o{ OwnedResource : owns
  Scan ||--o{ CheckResult : produces
  Endpoint ||--o{ CheckResult : "is tested by"
  Identity |o--o{ CheckResult : "sends requests for"
  CheckResult ||--o| Finding : "may have"
```

`CheckResult` records every check, including passes. `Finding` holds the evidence for the flagged ones.
The full schema is in [prisma/schema.prisma](prisma/schema.prisma).

### Folders

```text
app/              Pages and API routes
lib/openapi/      Reads the OpenAPI file and lists its endpoints
lib/scanner/      Sends requests and compares responses
lib/checks/       One file per check, plus the steps they share
lib/security/     Allowlist, SSRF guard, token encryption and masking
prisma/           Database schema and migrations
demo-api/         The demo API, its OpenAPI file and answer key
scripts/          Loads the demo project and measures results
tests/            Unit, scanner and database tests
```

## Development

Built with TypeScript in strict mode, Next.js 16, React 19, PostgreSQL 18, Prisma 7, Zod and Vitest.
You need Node 24 and Docker.

```bash
cp .env.example .env
npm ci
docker compose up -d --wait db demo-api
npm run db:generate
npm run db:deploy
npm run dev
```

Both `npm run dev` and the `app` container use port 3000, so run `docker compose stop app` first if it is
running. With `npm run dev`, the demo API's base URL is `http://localhost:4000`.

| Command | What it does |
|---|---|
| `npm test` | Runs all tests, in their own database. PostgreSQL must be running |
| `npm run typecheck` | Checks types |
| `npm run lint` | Runs ESLint |
| `npm run build` | Makes a production build |
| `npm run db:migrate` | Creates a migration after a schema change |
| `npm run demo` | Runs the demo API without Docker |
| `npm run demo:load` | Creates a demo project that is ready to scan |
| `npm run demo:measure` | Produces the [results](#results) table |

The tests cover the safety rules, the response comparison, the OpenAPI reader, the API routes and every check. The
checks run against the real demo API in both modes. GitHub Actions runs the type check, lint, tests and build on
every push to `main` and on every pull request.

To add a check, create a file in `lib/checks/` that uses `probe`, then add it to `lib/checks/index.ts`. A new
check type also needs adding to the Prisma schema, `lib/scanner/types.ts` and `CHECK_NAMES` in `lib/findings.ts`.

## Troubleshooting

| Problem | Fix |
|---|---|
| "is not on the scan allowlist" | Add the host and port to `SCAN_ALLOWED_HOSTS` in `.env`, then run `docker compose up -d` |
| "resolves to the private address" | Add `+private` to that host's entry, if you meant to scan your own network |
| Port 3000, 4000 or 5432 is already in use | Stop the other program using it, or change the left-hand port in `docker-compose.yml` |
| Demo checks become inconclusive after 30 days | The demo tokens have expired. Create a new project with `npm run demo:load` |
| Many checks are inconclusive with your own API | Open "Other checks" on the results page. Usually a token has expired or a record ID is wrong |
| "Another scan is running" | Wait for it to finish. A scan cut off by a restart stops blocking new ones after 15 minutes |
