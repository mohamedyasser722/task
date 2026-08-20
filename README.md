# Task Management System — NestJS Microservices

Two independent NestJS services with separate PostgreSQL databases, talking to each other
over plain HTTP, in both directions. Users owns people; Tasks owns work. Tasks calls Users
to validate an assignment before writing and to enrich a single task on read; Users calls
Tasks to answer what work a person is responsible for.

```
                    Client (Postman / Swagger)
                       │                  │
                       ▼                  ▼
              ┌─────────────────┐  ┌─────────────────┐
              │  Users Service  │◀─┤  Tasks Service  │
              │      :3001      ├─▶│      :3002      │
              └────────┬────────┘  └────────┬────────┘
                       │                    │
                       ▼                    ▼
                    users_db             tasks_db
                       └──── one Postgres ───┘
                            (no shared access)

              Tasks → Users   GET /users/:id             validate a write, enrich a read
              Users → Tasks   GET /tasks?assignedUserId  one person's tasks, not enriched
```

Both arrows are real, but **no single request path calls itself**. The list endpoint never
enriches, filtered or not, so answering `GET /users/:id/tasks` never sends the Tasks Service
back into the Users Service. The two remain separate one-way calls that never meet, which is
why "the filtered list is not enriched" is load-bearing rather than a preference.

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
> start:dev` — and point each service at the other's new address with `USERS_SERVICE_URL`
> and `TASKS_SERVICE_URL`. Nothing is hardcoded. (Both ports were occupied during
> development, which is how this got tested.)

## Endpoints

**Users Service — 3001**

| Method | Endpoint | Notes |
| --- | --- | --- |
| POST | `/users` | 409 on duplicate email |
| GET | `/users` | |
| GET | `/users/:id` | 400 on malformed uuid, 404 if absent |
| GET | `/users/:id/tasks` | That person's tasks, fetched live from Tasks. 404 if absent, **503 if Tasks is unreachable** |
| PUT | `/users/:id` | Partial update |
| DELETE | `/users/:id` | 204. Does **not** cascade into Tasks |
| GET | `/health` | Liveness + database |

**Tasks Service — 3002**

| Method | Endpoint | Notes |
| --- | --- | --- |
| POST | `/tasks` | Validates the assignee against Users first |
| GET | `/tasks` | Not enriched, by design. Optional `?assignedUserId=<uuid>` filter; 400 on a malformed uuid or an unknown parameter |
| GET | `/tasks/:id` | Enriched with the assigned user's name and email |
| PUT | `/tasks/:id` | Re-validates only when the assignment changes |
| DELETE | `/tasks/:id` | 204 |
| GET | `/health` | Liveness + database + Users reachability |

## How the cross-service calls behave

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

The call in the other direction, `GET /users/:id/tasks`, keeps the same 404-vs-503 rule but
deliberately does **not** degrade:

| Situation | `GET /users/:id/tasks` |
| --- | --- |
| User exists | **200**, a bare array — empty if they have no tasks |
| No such user | **404**, and the Tasks Service is never called |
| Tasks unreachable or slow | **503** — never `200 []` |

A degraded read works on `GET /tasks/:id` because the task is local data worth returning
without its user's details. Here nothing is local: the whole response is data the Tasks
Service owns, so degrading would mean answering `200 []`, which is indistinguishable from a
person genuinely having no work. That is the same class of lie the 404-vs-503 distinction
exists to prevent, so the two decisions agree despite the different status code — see
[ADR-0004](docs/adr/0004-users-tasks-read-fails-rather-than-degrading.md). This call has
its own timeout, `TASKS_SERVICE_TIMEOUT_MS` (default 3000), and is never retried: it is a
read the caller can simply repeat.

## Deliberate decisions

Each of these is a place where a reader might expect something else:

- **`GET /tasks` is not enriched, filtered or not.** Enriching N tasks means N cross-service
  calls, and one slow response would stall the whole list. Batching (`GET /users?ids=…`) is
  the natural next step, but it adds an endpoint the brief did not ask for. Enriching the
  *filtered* list would additionally close a loop — answering `GET /users/:id/tasks` would
  send the Tasks Service straight back to the Users Service — so this one must not be
  relaxed later for convenience.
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
- **The optional two-way stretch goal is deliberately small.** Two endpoints and one
  outbound client module, built only after the required Tasks → Users integration was
  finished and proven. No pagination, no other filters, no batch lookup.

## Testing

```bash
cd tasks-service && npm test
cd users-service && npm test
```

30 tests in the Tasks Service over the cross-service logic — the 404-vs-503 distinction,
the degrade path, the retry asymmetry, the rule that only a changed assignment is
re-validated, and the `assignedUserId` filter. 8 in the Users Service, all on
`GET /users/:id/tasks`, covering the 404, 503 and empty-list outcomes. The tests for both
new endpoints drive the running app over HTTP and assert on status codes and bodies, so a
refactor that keeps the contract keeps the tests. The rest of the Users Service is plain
CRUD that the Postman collection exercises.

## Project documentation

- [`CONTEXT.md`](CONTEXT.md) — the domain glossary
- [`docs/adr/`](docs/adr/) — why the four hard-to-reverse decisions were made
- [`CHALLENGES.md`](CHALLENGES.md) — what was actually difficult
