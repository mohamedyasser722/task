# Challenges

The brief asks for a short note on what was difficult. These are the things that actually
took thought rather than typing.

### "Handle the case where the Users Service is down" turned out to be two problems

The phrase covers one situation on a write and a completely different one on a read, and
they need opposite answers. On `POST /tasks` the call to Users *is* the validation — if it
fails we cannot know whether the user exists, so the write must not happen. On
`GET /tasks/:id` the task is already in our own database and is useful without its user's
details, so failing the whole read would be throwing away a good response. Writes hard-fail;
reads degrade.

### The bug that would have been easy to ship: returning 404 when Users is unreachable

The obvious implementation catches everything from the Users call and returns
`404 Assigned user not found`. That is wrong, and quietly so. A 404 tells the client its
request will never work; an unreachable Users Service means the very same request will
probably succeed in a minute. Users answering *cleanly* with a 404 is a fact about the
world (→ 404); a timeout, a refused connection, or a 5xx is an absence of information
(→ 503). Separating those two is the single most important line in the project, and it is
where most of the tests are pointed.

### `assignedUser: null` was ambiguous, so it needed a companion field

A deleted user and an unreachable Users Service both produce a null assignee, and they mean
opposite things — one is permanent, the other is worth retrying. Every enriched response
therefore carries `assignedUserStatus` (`OK` / `NOT_FOUND` / `UNAVAILABLE`). One extra
string, and the client can actually act on the response.

### Retrying makes failures slower, which is a real trade-off

The write path retries once so a single dropped connection doesn't reject a legitimate
request. The cost is that an outage now takes two timeouts to report: measured against a
Users Service that never answers, a write fails in ~6s where a read degrades in ~3s. The
read path deliberately doesn't retry, because a degraded read exists to be fast. Worth
knowing rather than discovering in production.

### Separate database credentials isolate nothing on their own

Giving each service its own Postgres role looked sufficient until it turned out Postgres
grants `CONNECT` on every new database to `PUBLIC` — so `users_user` could open `tasks_db`
straight away. `docker/init-db.sql` now revokes that explicitly and re-grants it only to
the owning role, which turns "no service touches the other's database" from a claim in a
README into something the server enforces:

```
users_user -> tasks_db : FATAL: permission denied for database "tasks_db"
```

Related: TypeORM's uuid primary keys call `uuid_generate_v4()`, which needs the `uuid-ossp`
extension, which needs superuser — so it has to be created in the init script rather than
by the service on first connection.

### Two edge inputs that escape as 500s unless you go looking

A duplicate email raises a Postgres `23505` that surfaces as an unhandled 500 (it should be
a 409), and a non-uuid path parameter fails to cast in the database and does the same (it
should be a 400). Neither shows up in happy-path testing. `ParseUUIDPipe` on every `:id` and
one driver-code check on write fix both.

### A test that failed because the mock was more realistic than I was

The retry test kept failing, and the code was right — the mock was wrong.
`HttpService.get()` returns a *cold* observable that fires the request inside `subscribe`,
which is the only reason `retry` re-issues anything. Mocking it with a hot observable meant
every retry silently replayed the first outcome forever. Fixing it meant modelling the
coldness explicitly and counting *subscriptions* rather than calls to `get`.

### A test setting that was silently overridden by the real `.env`

The endpoint tests set a 60ms Tasks Service timeout so the "never responds" case doesn't
make the suite sit there for three seconds. It sat there for three seconds. `ConfigModule`
loads `.env` into `process.env`, and `ConfigService` reads `process.env` *before* anything a
`load` factory returned — so the real `TASKS_SERVICE_TIMEOUT_MS=3000` quietly won, and the
test was passing while exercising a timeout it had never actually configured.
`ignoreEnvFile: true` makes the test's configuration the only configuration. A test whose
setup is overridden by a file on disk is worse than a failing one: it still goes green, just
not for the reason you think.

### Asserting on responses meant the doubles had to be fakes, not mocks

The obvious double for a TypeORM repository is `{ find: jest.fn() }`, and then the assertion
becomes "`find` was called with `{ where: { assignedUserId } }`" — which checks the query
this implementation happens to build rather than what the endpoint answers. Writing the
double as a small in-memory fake that actually honours `where.assignedUserId` (and, on the
other side, an `HttpService` stub that honours the `assignedUserId` param) puts every
assertion back on things a client can see: these titles came back, the one with a dangling
assignment is still among them, that filter returned an empty array. Slightly more code in
the test file, and it survives any refactor that leaves the HTTP contract alone — which the
mock version would not.

### Deciding what not to build

Snapshotting each user's name and email onto the task row would make reads fully available,
and it is what production systems do. Without an event bus — and the brief rules out message
queues — there is no invalidation path, so a renamed user would go stale silently and
permanently. A stale name presented as current is worse than an honest absence, so Tasks
stores only the id. Same reasoning killed the cascade-on-delete: it is a distributed
transaction with no transaction, and half-completed it corrupts both sides. Dangling
assignments are accepted instead, and reported as `NOT_FOUND`.
