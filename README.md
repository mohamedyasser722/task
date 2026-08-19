# Task Management System — NestJS Microservices

Two independent NestJS services with separate PostgreSQL databases, talking to each other
over plain HTTP. Users owns people; Tasks owns work and calls Users to validate an
assignment before writing and to enrich a single task on read.

```
                    Client (Postman / Swagger)
                       │                  │
                       ▼                  ▼
              ┌─────────────────┐  ┌─────────────────┐
              │  Users Service  │  │  Tasks Service  │
              │      :3001      │◀─┤      :3002      │
              └────────┬────────┘  └────────┬────────┘
                       │   GET /users/:id   │
                       │   (validate/enrich)│
                       ▼                    ▼
                    users_db             tasks_db
                       └──── one Postgres ───┘
                            (no shared access)
```

The arrow only ever points one way. Tasks knows about Users; Users knows nothing about Tasks.

## Quick start

```bash
docker compose up -d
```

```bash
cd users-service && cp .env.example .env && npm install && npm run start:dev
```

```bash
cd tasks-service && cp .env.example .env && npm install && npm run start:dev
```

Swagger UI: <http://localhost:3001/docs> and <http://localhost:3002/docs>.
A Postman collection covering every endpoint plus the failure cases is in
[`postman/`](postman/task-management-system.postman_collection.json).

> **Ports.** The brief specifies 3001 and 3002, and those are the defaults. If something
> else on your machine already holds them, override per service — `PORT=3101 npm run
> start:dev` — and point Tasks at the new address with `USERS_SERVICE_URL`. Nothing is
> hardcoded. (Both ports were occupied during development, which is how this got tested.)

## Endpoints

**Users Service — 3001**

| Method | Endpoint | Notes |
| --- | --- | --- |
| POST | `/users` | 409 on duplicate email |
| GET | `/users` | |
| GET | `/users/:id` | 400 on malformed uuid, 404 if absent |
| PUT | `/users/:id` | Partial update |
| DELETE | `/users/:id` | 204. Does **not** cascade into Tasks |
| GET | `/health` | Liveness + database |

**Tasks Service — 3002**

| Method | Endpoint | Notes |
| --- | --- | --- |
| POST | `/tasks` | Validates the assignee against Users first |
| GET | `/tasks` | Not enriched, by design |
| GET | `/tasks/:id` | Enriched with the assigned user's name and email |
| PUT | `/tasks/:id` | Re-validates only when the assignment changes |
| DELETE | `/tasks/:id` | 204 |
| GET | `/health` | Liveness + database + Users reachability |

## How the cross-service call behaves

This is the core of the project, so it is worth stating as a table. All of it is verified
by the test suite and reproducible with the Postman collection.

| Situation | `POST /tasks` | `GET /tasks/:id` |
| --- | --- | --- |
| User exists | **201** enriched | **200** enriched |
| Users says no such user | **404** `Assigned user not found` | **200**, `assignedUser: null`, status `NOT_FOUND` |
| Users unreachable or slow | **503**, nothing written | **200**, `assignedUser: null`, status `UNAVAILABLE` |

Writes hard-fail; reads degrade. The distinction between **404 and 503** is the point:
Users answering "no such user" is a fact, and the client's request is genuinely invalid.
Users being unreachable tells us *nothing* about that user — replying 404 there would say
"this will never work" when the truth is "try again shortly".

Because a deleted user and an unreachable service both produce `assignedUser: null`, every
enriched response also carries **`assignedUserStatus`**, so a client can tell them apart:

```json
{
  "task": { "id": "…", "title": "Prepare onboarding docs", "assignedUserId": "…" },
  "assignedUser": { "name": "Samy Adel", "email": "samy.adel@example.com" },
  "assignedUserStatus": "OK"
}
```

Timeouts come from `USERS_SERVICE_TIMEOUT_MS` (default 3000). The write path retries once —
it is an idempotent GET, and one dropped connection should not reject a legitimate request.
The read path never retries: a degraded read should fail fast and still answer.

## Deliberate decisions

Each of these is a place where a reader might expect something else:

- **`GET /tasks` is not enriched.** Enriching N tasks means N cross-service calls, and one
  slow response would stall the whole list. Batching (`GET /users?ids=…`) is the natural
  next step, but it adds an endpoint the brief did not ask for.
- **`PUT` is a partial update.** Omitted fields keep their value rather than being cleared.
  Not strict REST, but it is what callers expect and what "re-validate only when the
  assignment changes" implies.
- **Every task must have an assignee.** Keeps every create path crossing the service
  boundary. A real system would allow unassigned tasks.
- **Tasks stores no copy of user data** — just the id. See
  [ADR-0002](docs/adr/0002-tasks-reference-users-by-id-only.md).
- **Deleting a user leaves dangling assignments.** Accepted, not repaired. There is no
  cascade and no distributed transaction.
- **No circuit breaker, no cache, no message queue.** The brief rules out queues, and with
  two services under no load a breaker would be untested machinery.
- **The optional two-way stretch goal is not implemented.** The required Tasks → Users
  integration is finished and proven first.

## Testing

```bash
cd tasks-service && npm test
```

23 tests over the cross-service logic — the 404-vs-503 distinction, the degrade path, the
retry asymmetry, and the rule that only a changed assignment is re-validated. The Users
Service has no unit tests: it is plain CRUD, and the Postman collection exercises it.

## Project documentation

- [`CONTEXT.md`](CONTEXT.md) — the domain glossary
- [`docs/adr/`](docs/adr/) — why the three hard-to-reverse decisions were made
- [`CHALLENGES.md`](CHALLENGES.md) — what was actually difficult
