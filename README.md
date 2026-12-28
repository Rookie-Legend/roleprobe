# RoleProbe

RoleProbe tests whether an API lets users see or do things they shouldn't.

You give it an API's OpenAPI file and tokens for a few test users. It sends the same requests as each
user, compares the responses, and reports the ones that should have been refused. For example: Alice is
an employee, and she can open Bob's payslip by changing the ID in the URL.

> Only scan APIs you own or have permission to test.

![Scan results with six findings, the most severe first](docs/images/scan-results.jpg)

## The problem

Broken access control is hard to spot with ordinary tests. The request is valid, the user is logged in
and the API answers with status 200. The only thing wrong is *who* got the answer. RoleProbe looks for
two kinds from the OWASP API Security Top 10, plus common mistakes in how login tokens are checked:

- **BOLA / IDOR:** reading a record that belongs to someone else
- **BFLA:** a normal user calling a function meant for another role, such as an admin route

## Run it

You need Docker.

```bash
docker compose up --build
```

Open http://localhost:3000. A demo HR API with planted bugs runs next to it. To create a project that is
ready to scan (this needs Node 24):

```bash
npm run demo:load
```

To set one up by hand:

1. Create a project with a name, a base URL and an OpenAPI 3 file. For the demo, use
   `http://demo-api:4000` and `demo-api/openapi.yaml`.
2. Set who should be allowed to call each endpoint.
3. Add test users with their tokens and the records they own.
   `docker compose exec demo-api node tokens.ts` prints these for the demo.
4. Run a scan, read the findings and download the report. Here is a [sample report](docs/sample-report.md).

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

Every check follows the same three steps:

1. Make the request as a user who **should** be allowed. This is the baseline.
2. Make the same request as the attacker.
3. Flag it only if the attacker got what the allowed user got.

| Check | What it sends | Applies to |
|---|---|---|
| Missing token | No token | Every endpoint that is not public |
| Tampered token | A changed payload with the old signature | Same, if the token is a JWT |
| alg none | An unsigned JWT with `alg` set to `none` | Same, if the token is a JWT |
| Expired token | An expired JWT that you supply | Same, if you supplied one |
| BOLA / IDOR | User B's token with user A's record ID | "Owner only" endpoints |
| BFLA | The token of a role that is not allowed | "Specific roles" endpoints |

Each check ends as **finding**, **passed**, **inconclusive** or **skipped**, always with a reason.

![A finding with the request, the response and what the allowed user got](docs/images/finding.jpg)

## Results

Measured with `npm run demo:measure`, which scans the demo API in both modes and compares the findings
with its answer key, [demo-api/BUGS.md](demo-api/BUGS.md). There are 7 planted bugs, with at least one for each check.

| Demo mode | Methods | Planted bugs found | Missed | False alarms | Inconclusive | Time |
|---|---|---|---|---|---|---|
| vulnerable | GET only | 6 of 7 | BUG-7 | 0 | 3 | 5.5 s |
| vulnerable | all | 7 of 7 | none | 0 | 3 | 6.6 s |
| fixed | GET only | none planted | none | 0 | 0 | 5.5 s |
| fixed | all | none planted | none | 0 | 0 | 6.5 s |

- **BUG-7** is a POST request. The default scan only sends GET, so it misses this one on purpose.
- The **3 inconclusive** results are JWT checks on an endpoint that works with no token at all. The missing
  token check already reports it, so they do not count the same bug again.
- The demo API was written for this project. These numbers show that the checks work as designed. They
  do not predict how RoleProbe would do on other APIs.

## Design decisions

- **Never trust the status code alone.** Some APIs refuse with status 200 and an error in the body. RoleProbe
  compares the attacker's response with the baseline, value by value. A response that differs slightly, for
  example in a timestamp, still counts as a match.
- **Inconclusive is not a pass.** If the baseline fails or a response is unclear, the result says so.
- **One bug, one finding.** An endpoint that ignores tokens would fail nearly every check. Only the real cause is flagged.
- **You decide the rules.** The OpenAPI file rarely says who owns a record, so endpoints start as "not
  reviewed", and nothing is sent to them until you choose.
- **The scanner does not know about Next.js or the database.** It lives in `lib/scanner` and `lib/checks`, and is tested without the UI.

## Safety

- Only hosts in `SCAN_ALLOWED_HOSTS` can be scanned. The default is the demo API.
- Private addresses need `+private` on their allowlist entry. Cloud metadata addresses are always refused.
- Each request connects to the exact IP address that was checked, which stops DNS rebinding. Redirects are never followed.
- Scans send GET requests only, unless other methods are turned on for that scan.
- Requests are spaced out, time out after 10 seconds, and stop at 1 MB of response.
- Tokens are encrypted with AES-256-GCM and masked in findings and reports. The key is created on first
  run and kept outside the database. If you delete it, saved tokens can no longer be read.
- RoleProbe has no user accounts, so it only answers on localhost. Do not deploy it publicly.

To scan your own API, add it to `SCAN_ALLOWED_HOSTS` in `.env`. See [.env.example](.env.example).

## Limitations

- Findings hold real responses from the API, up to 4,000 characters each. Tokens are masked, but other personal data is not.
- Tokens are sent as `Authorization: Bearer`. Cookies and API key headers are not supported.
- Requests have no query parameters or body, so endpoints that need them end up inconclusive.
- Empty responses cannot be compared, so they are inconclusive too. This includes a DELETE that returns nothing.
- The alg none check tries `none` only, not other spellings such as `None`.
- An OpenAPI path that uses `$ref` is refused.
- One scan runs at a time.

## Develop

```bash
cp .env.example .env
npm ci
docker compose up -d --wait db demo-api
npm run db:generate
npm run db:deploy
npm run dev
```

Stop the `app` container first if it is running, because both use port 3000. With `npm run dev`, use
`http://localhost:4000` as the demo's base URL.

| Command | What it does |
|---|---|
| `npm run typecheck`, `npm run lint`, `npm test` | The checks that CI runs. Tests use their own database |
| `npm run demo:load` | Creates a demo project that is ready to scan |
| `npm run demo:measure` | Produces the results table above |
| `DEMO_MODE=fixed docker compose up -d demo-api` | Switches the demo API to the version without bugs |

| Folder | What is in it |
|---|---|
| `app/` | Pages and API routes |
| `lib/openapi/` | Reads the OpenAPI file and lists its endpoints |
| `lib/scanner/` | Sends requests and compares responses |
| `lib/checks/` | One file per check |
| `lib/security/` | Allowlist, SSRF guard, token encryption and masking |
| `prisma/` | Database schema and migrations |
| `demo-api/` | The demo API and its answer key |

Built with TypeScript, Next.js, PostgreSQL, Prisma, Zod, Vitest and Docker.
