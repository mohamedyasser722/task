# Tasks Service

Owns Task records. Runs on **port 3002** against **`tasks_db`**, and calls the Users Service
over HTTP to validate an assignment before writing and to enrich a single task on read. The
Users Service calls back the other way, into `GET /tasks?assignedUserId=…`, to answer
`GET /users/:id/tasks`.

## Running it

Postgres must be up (`docker compose up -d` from the repo root) and the Users Service should
be running on 3001 — though the point of this service is that it stays useful when it isn't.

```bash
cp .env.example .env && npm install && npm run start:dev
```

Swagger UI at <http://localhost:3002/docs>.

## Environment variables

| Variable | Default in `.env.example` | Purpose |
| --- | --- | --- |
| `PORT` | `3002` | HTTP port |
| `DB_HOST` / `DB_PORT` | `localhost` / `5432` | Postgres |
| `DB_USERNAME` | `tasks_user` | Role that can open **only** `tasks_db` |
| `DB_PASSWORD` | `tasks_pass` | |
| `DB_NAME` | `tasks_db` | |
| `DB_SYNCHRONIZE` | `true` | TypeORM creates/updates tables at boot. Never in production |
| `USERS_SERVICE_URL` | `http://localhost:3001` | Base URL of the Users Service — never hardcoded |
| `USERS_SERVICE_TIMEOUT_MS` | `3000` | How long to wait on a Users call before giving up |

## Endpoints

| Method | Endpoint | Success | Notable failures |
| --- | --- | --- | --- |
| POST | `/tasks` | 201 enriched | 400, **404 unknown assignee**, **503 Users unreachable** |
| GET | `/tasks` | 200, not enriched | **400** malformed `assignedUserId`, **400** unknown query parameter |
| GET | `/tasks/:id` | 200 enriched | 400, 404 (task missing) |
| PUT | `/tasks/:id` | 200 enriched | 400, 404, 503 |
| DELETE | `/tasks/:id` | 204 | 404 |
| GET | `/health` | 200 | Reports Users reachability but never fails because of it |

`Task`: `id` (uuid), `title` (required), `description` (optional), `status`
(`TODO` \| `IN_PROGRESS` \| `DONE`, default `TODO`), `dueDate` (optional, `YYYY-MM-DD`),
`assignedUserId` (**required** uuid).

## The cross-service call

Everything that knows the Users Service exists lives in
[`src/users-client/`](src/users-client/). `UsersClient` never throws for a failed lookup —
it reports what happened and lets the caller decide whether that outcome is fatal, because
the same failure means different things on a write and on a read:

| Users Service says | `validate()` — before a write | `enrich()` — during a read |
| --- | --- | --- |
| the user exists | write proceeds | `assignedUser` populated, status `OK` |
| no such user | **404**, nothing written | `null`, status `NOT_FOUND` |
| nothing (down, slow, 5xx) | **503**, nothing written | `null`, status `UNAVAILABLE` |

**Why 404 and 503 are not interchangeable:** a 404 tells the client to stop, a 503 tells it
to retry. If Users is unreachable we cannot know whether the user exists, so 404 would be a
lie. See [ADR-0001](../docs/adr/0001-cross-service-failure-policy.md).

**Retries are asymmetric.** The write path retries once (an idempotent GET; a single dropped
connection should not reject a legitimate request). The read path never retries — a degraded
read should fail fast and still answer. Measured against a Users Service that never
responds: a write fails in ~6s (two 3s attempts), a read degrades in ~3s.

**`PUT` re-validates only when `assignedUserId` is present and different.** Re-checking an
assignment nobody is touching would make every edit fail whenever Users is down, for nothing.

**`GET /tasks` never enriches** — N tasks would mean N network calls. Nor does it enrich a
filtered list, which matters more than it looks; see below.

## Filtering the list by assigned user

`GET /tasks?assignedUserId=<uuid>` returns only that person's tasks. The parameter is
optional: omit it and the endpoint lists everything, exactly as before.

| Request | Answer |
| --- | --- |
| `?assignedUserId=<uuid of someone with tasks>` | 200, just their tasks |
| `?assignedUserId=<uuid of someone with none>` | **200 and an empty list**, not a 404 |
| `?assignedUserId=<uuid of a deleted user>` | 200, their tasks — a dangling assignment stays reachable |
| `?assignedUserId=not-a-uuid` | **400** |
| `?assignedUserdId=…` (a typo) | **400** — a misspelled filter fails loudly instead of quietly returning everything |

The last row is why the parameter lives in a DTO rather than being read off the query
string: `whitelist` and `forbidNonWhitelisted` only apply to a typed object, so without one
an unrecognised filter would be dropped and the request answered with every task in the
system, reported as a success.

**The filtered list is not enriched either, and that is load-bearing.** The Users Service
calls this endpoint to answer `GET /users/:id/tasks`. If the filter enriched its results,
that request would arrive here and be sent straight back to the Users Service — a real
cycle inside a single request. Because the list never enriches, the two directions of
communication stay separate one-way calls that never meet. Nothing on this path touches the
Users Service — not even to check that the id still belongs to somebody, which is what keeps
a deleted user's tasks findable.

## Tests

```bash
npm test
```

30 tests. The suite covers the whole failure matrix above, including that nothing is written
when validation cannot complete, that a 404 is never retried, and that the list endpoint
calls the Users Service zero times — filtered or not.
