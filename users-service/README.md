# Users Service

Owns User records. Runs on **port 3001** against **`users_db`**, and knows nothing about
the Tasks Service — the dependency between the two points only one way.

## Running it

Postgres must be up first (`docker compose up -d` from the repo root).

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

`.env` is gitignored. A missing database variable stops the service at boot with a clear
message rather than surfacing later as a confusing connection error.

## Endpoints

| Method | Endpoint | Success | Notable failures |
| --- | --- | --- | --- |
| POST | `/users` | 201 | 400 validation, **409 duplicate email** |
| GET | `/users` | 200 | |
| GET | `/users/:id` | 200 | **400 malformed uuid**, 404 absent |
| PUT | `/users/:id` | 200 | 400, 404, 409 |
| DELETE | `/users/:id` | 204 | 404 |
| GET | `/health` | 200 | |

`User`: `id` (uuid), `name` (required), `email` (required, unique), `department` (optional).

## Two things worth knowing

**Deleting a user does not cascade.** The Tasks Service is never told. Tasks assigned to
that person keep pointing at an id that no longer resolves, and reads of those tasks report
`assignedUserStatus: "NOT_FOUND"`. That is deliberate — see
[ADR-0002](../docs/adr/0002-tasks-reference-users-by-id-only.md).

**Two error paths are handled explicitly** because they would otherwise escape as 500s: a
duplicate email (Postgres `23505`) becomes a 409, and a non-uuid path parameter is caught by
`ParseUUIDPipe` and becomes a 400.

**`PUT` is a partial update** — omitted fields keep their current value.
