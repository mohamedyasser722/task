# GET /users/:id/tasks — the Users Service calls Tasks

Status: done
Blocked by: 01

Part of [the two-way communication spec](../spec.md).

## What

Add `GET /users/:id/tasks` to the Users Service. It confirms the User exists in its own
database, then calls the Tasks Service over HTTP for that person's tasks. This is the
reverse of the existing Tasks → Users call and completes two-way communication.

Depends on issue 01, because it calls the filter that issue adds.

## What to build

An outbound client module in the Users Service, holding everything that knows the Tasks
Service exists — mirroring how `UsersClient` is the only thing in the Tasks Service that
knows about Users. Read that module first; this one should look like it.

- `TASKS_SERVICE_URL` — required, fail at boot if absent, never hardcoded.
- `TASKS_SERVICE_TIMEOUT_MS` — default 3000, applied with an RxJS `timeout`.
- **No retry.** The Tasks → Users retry exists because a dropped connection would otherwise
  reject a legitimate write; this is a read the caller can safely repeat.

## Acceptance criteria

- The User exists and has tasks → `200` with a bare JSON array. No envelope: there is no
  successful-but-incomplete case to report, so there is no companion status field.
- The User exists and has no tasks → `200 []`.
- The User does not exist → `404`, **and the Tasks Service is never called**. Answer locally
  first.
- Malformed User id → `400`, via `ParseUUIDPipe`.
- Tasks Service unreachable, timing out, or returning 5xx → **`503`**, never `200 []`. An
  empty list would be indistinguishable from a person genuinely having no work.
- The Users Service still stores nothing about tasks. No schema change. ADR-0002 stays intact.
- The Users Service boots successfully while the Tasks Service is down.
- Swagger documents the endpoint including the 404 and 503 cases.
- Optionally extend the Users Service health endpoint to report Tasks reachability, matching
  the Tasks Service. It must never fail because Tasks is down.

## Also write ADR-0004

A few lines recording why this read returns 503 rather than degrading like `GET /tasks/:id`:
the Degraded read policy in ADR-0001 applies where local data is worth returning on its own,
and here the entire response is data owned by the other service. Without this note a future
reader will see the inconsistency and "fix" it.

## Testing

Same seam as issue 01, plus stubbing the outbound `HttpService`. Boot the app, override
`HttpService` and the repository, drive it with `supertest`.

Cover: user with tasks (200, array); user with none (200, empty); unknown user (404, and
assert the outbound call never happened); malformed id (400); connection refused (503);
no response within the timeout (503); Tasks returns 5xx (503).

**Stub `HttpService` with a cold observable** — one that re-runs on each subscription. The
real one behaves that way, and a hot stub silently misrepresents it. See the existing
`UsersClient` spec, where exactly this caused a false failure.
