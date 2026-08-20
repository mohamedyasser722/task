# Users Service

Owns User records. Runs on **port 3001** against **`users_db`**. It stores nothing about
tasks, but it does call the Tasks Service over HTTP — for one endpoint — to answer what work
a person is responsible for.

## Running it

Postgres must be up first (`docker compose up -d` from the repo root). The Tasks Service
does not need to be running: this service boots without it and only calls it when
`GET /users/:id/tasks` is requested.

```bash
cp .env.example .env && npm install && npm run start:dev
```

Swagger UI at <http://localhost:3001/docs>.

## Environment variables

| Variable | Default in `.env.example` | Purpose |
| --- | --- | --- |
| `PORT` | `3001` | HTTP port |
| `DB_HOST` | `localhost` | Postgres host |
| `DB_PORT` | `5432` | Postgres port |
| `DB_USERNAME` | `users_user` | Role that can open **only** `users_db` |
| `DB_PASSWORD` | `users_pass` | |
| `DB_NAME` | `users_db` | |
| `DB_SYNCHRONIZE` | `true` | TypeORM creates/updates tables at boot. Never use in production — migrations belong there |
| `TASKS_SERVICE_URL` | `http://localhost:3002` | Base URL of the Tasks Service — never hardcoded. **Required**: the service refuses to boot without it |
| `TASKS_SERVICE_TIMEOUT_MS` | `3000` | How long to wait on a Tasks Service call before giving up |

`.env` is gitignored. A missing database variable — or a missing `TASKS_SERVICE_URL` —
stops the service at boot with a clear message rather than surfacing later as a confusing
connection error.

## Endpoints

| Method | Endpoint | Success | Notable failures |
| --- | --- | --- | --- |
| POST | `/users` | 201 | 400 validation, **409 duplicate email** |
| GET | `/users` | 200 | |
| GET | `/users/:id` | 200 | **400 malformed uuid**, 404 absent |
| GET | `/users/:id/tasks` | 200, a bare array | 400 malformed uuid, 404 absent, **503 Tasks unreachable** |
| PUT | `/users/:id` | 200 | 400, 404, 409 |
| DELETE | `/users/:id` | 204 | 404 |
| GET | `/health` | 200 | |

`User`: `id` (uuid), `name` (required), `email` (required, unique), `department` (optional).

## The outbound call

Everything that knows the Tasks Service exists lives in
[`src/tasks-client/`](src/tasks-client/) — the mirror of `UsersClient` in the other service.
Nothing about tasks is stored here; `GET /users/:id/tasks` returns the array the Tasks
Service gives back, verbatim and unenriched.

**The user is looked up locally first.** An unknown person is a 404 this service can answer
on its own, so that 404 never depends on the Tasks Service being up, and no network call is
spent learning nothing.

**An unreachable Tasks Service is a 503, never `200 []`.** Unlike `GET /tasks/:id` in the
other direction there is no local part of the answer to return, and an empty list would be
indistinguishable from a person genuinely having no work. See
[ADR-0004](../docs/adr/0004-users-tasks-read-fails-rather-than-degrading.md). A timeout,
a refused connection and a 5xx from the Tasks Service all land here.

**The call is not retried** — unlike the write-path validation in the other direction. That
retry exists so a dropped connection cannot reject a legitimate write; this is a read the
caller can simply repeat, and one attempt keeps the failure fast.

## Two things worth knowing

**Deleting a user does not cascade.** The Tasks Service is never told. Tasks assigned to
that person keep pointing at an id that no longer resolves, and reads of those tasks report
`assignedUserStatus: "NOT_FOUND"`. That is deliberate — see
[ADR-0002](../docs/adr/0002-tasks-reference-users-by-id-only.md).

**Two error paths are handled explicitly** because they would otherwise escape as 500s: a
duplicate email (Postgres `23505`) becomes a 409, and a non-uuid path parameter is caught by
`ParseUUIDPipe` and becomes a 400.

**`PUT` is a partial update** — omitted fields keep their current value.
