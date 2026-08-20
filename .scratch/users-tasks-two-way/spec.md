# Two-way service communication: a user's tasks

Status: done

## Problem Statement

Given a User, there is currently no way to ask "what work is this person responsible for?"

The Tasks Service holds every Assignment, but only exposes tasks one at a time or all at
once. A client that wants one person's tasks has to fetch every task and filter them
itself, which gets worse as the number of tasks grows and pushes work onto every caller.

The Users Service is the natural place to ask the question — it is where someone already is
when they are looking at a person — but it currently knows nothing about the Tasks Service
at all. Communication only runs one way.

## Solution

Two endpoints.

The Tasks Service gains an optional `assignedUserId` filter on its existing list endpoint,
so tasks for one person can be fetched directly instead of fetching everything.

The Users Service gains `GET /users/:id/tasks`, which confirms the User exists in its own
database and then calls the Tasks Service over HTTP to fetch that person's tasks. This is
the reverse of the existing Tasks → Users call, and completes two-way communication between
the services.

If the Tasks Service cannot be reached, the request fails with **503**. Unlike
`GET /tasks/:id`, there is no Degraded read available here: the entire response is data
owned by the other service, so there is no local partial answer to fall back on, and an
empty list would be indistinguishable from "this person has no tasks".

## User Stories

1. As an API consumer, I want to fetch the tasks assigned to one User, so that I can show a person's workload without downloading every task in the system.
2. As an API consumer, I want to ask that question against the Users Service, so that I do not need to know the Tasks Service exists just to look at a person.
3. As an API consumer, I want `GET /tasks?assignedUserId=<uuid>` on the Tasks Service, so that I can filter tasks directly when I am already talking to that service.
4. As an API consumer, I want the filter to be optional, so that `GET /tasks` keeps returning every task exactly as it does today.
5. As an API consumer, I want an unrecognised query parameter to be rejected, so that a typo in a filter name fails loudly instead of silently returning everything.
6. As an API consumer, I want a malformed `assignedUserId` to return 400, so that I learn my request was wrong rather than seeing an empty list.
7. As an API consumer, I want a User with no tasks to return an empty list with 200, so that "no work assigned" is a normal answer rather than an error.
8. As an API consumer, I want `GET /users/:id/tasks` to return 404 when the User does not exist, so that I can tell an unknown person from a person with nothing to do.
9. As an API consumer, I want a malformed User id to return 400, so that the failure names the real problem.
10. As an API consumer, I want 503 when the Tasks Service cannot be reached, so that I know to retry rather than believing the person has no work.
11. As an API consumer, I want that 503 to be clearly distinct from 404, so that "unreachable" is never reported as "does not exist" — the same distinction the Tasks Service already makes in the other direction.
12. As an API consumer, I want the call to time out rather than hang, so that one slow service does not hold my request open indefinitely.
13. As an API consumer, I want tasks with a Dangling assignment to remain reachable through the Tasks Service filter, so that deleting a User does not make their former tasks invisible.
14. As a developer, I want the Tasks Service base URL to come from an environment variable, so that the Users Service can be pointed at a different deployment without a code change.
15. As a developer, I want the timeout to be configurable by environment variable, so that I can tune it per environment.
16. As a developer, I want the Users Service to boot with a clear error if the Tasks Service URL is missing, so that misconfiguration surfaces at startup rather than on first use.
17. As a developer, I want everything that knows the Tasks Service exists to live in one module, so that the outbound dependency is easy to find and easy to test.
18. As a developer, I want the Users Service to store nothing about tasks, so that the boundary established in ADR-0002 is not quietly eroded.
19. As a developer, I want `GET /users/:id/tasks` to return tasks without Enrichment, so that a request entering the Users Service can never cause the Tasks Service to call back into the Users Service.
20. As a developer, I want the health endpoint to keep working when the Tasks Service is down, so that "this service is up" and "its dependency is up" stay separate facts.
21. As a reviewer, I want both directions of communication demonstrable in Postman, so that I can see two-way service communication working without reading the code.
22. As a reviewer, I want the failure behaviour documented in the README, so that the 503 decision is visibly deliberate rather than an oversight.
23. As a reviewer, I want the reason this read does not degrade recorded as a decision, so that I understand why it differs from `GET /tasks/:id`.
24. As a reviewer, I want Swagger on both services to describe the new endpoints and their failure codes, so that the contract is discoverable.
25. As a developer, I want tests that prove the 404, 503, and empty-list cases, so that the three outcomes cannot be confused by a later change.
26. As a developer, I want tests that assert on HTTP responses rather than method return values, so that they keep passing through refactors that do not change behaviour.
27. As a developer, I want the existing 23 tests left untouched, so that this feature does not destabilise what already works.
28. As an operator, I want the Users Service to start successfully when the Tasks Service is down, so that a dependency outage does not turn into a startup failure.

## Implementation Decisions

**Tasks Service — filter on the existing list endpoint.** `GET /tasks` accepts an optional
`assignedUserId` query parameter, validated as a uuid, rejected with 400 when malformed. No
new endpoint and no change to the unfiltered behaviour. A query DTO carries the parameter so
the existing global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`) rejects unknown
query parameters the same way it already rejects unknown body properties.

**The filtered list is not enriched, exactly like the unfiltered list.** This is what keeps
the two-way communication acyclic. If the filter enriched its results, a request arriving at
`GET /users/:id/tasks` would cause the Users Service to call the Tasks Service, which would
call the Users Service back — a genuine cycle within one request. Because the list endpoint
never enriches, Users → Tasks and Tasks → Users remain two separate one-way calls that never
meet. This constraint is load-bearing and must not be relaxed.

**Users Service — a new outbound client module.** All knowledge that the Tasks Service
exists lives in one module, mirroring how `UsersClient` is the only thing in the Tasks
Service that knows about Users. It reads `TASKS_SERVICE_URL` (required, fail at boot if
absent) and `TASKS_SERVICE_TIMEOUT_MS` (default 3000), and uses `HttpModule` with an RxJS
`timeout`.

**No retry on this call.** The Tasks Service call is not retried, unlike the Tasks → Users
validation call. That retry exists because a dropped connection would otherwise reject a
legitimate *write*; here the caller is performing a read and can safely repeat it. Keeping
it to a single attempt also keeps the failure fast.

**`GET /users/:id/tasks` order of operations.** Confirm the User exists locally first and
return 404 if not, before making any network call. An unknown person is answerable without
involving the other service.

**Failure maps to 503, not to an empty list.** The response is entirely data owned by the
Tasks Service, so there is no partial answer to return. Returning `200 []` would be
indistinguishable from a person genuinely having no tasks, which is the class of lie
ADR-0001 exists to prevent. This is a deliberate divergence from the Degraded read policy —
that policy applies where local data is worth returning on its own, which is not the case
here. Record the divergence as a short ADR-0004 so a future reader does not "fix" it.

**Response shape.** `GET /users/:id/tasks` returns the tasks as a bare JSON array, matching
`GET /tasks`. No envelope: there is no companion status field to carry, because unlike
`assignedUserStatus` there is no successful-but-incomplete case — the call either produced
the tasks or produced a 503.

**No new persistence.** The Users Service stores nothing about tasks and gains no schema
change, keeping ADR-0002 intact. Users still owns Users; Tasks still owns Tasks.

**Health endpoint.** The Users Service health check may report Tasks Service reachability
alongside its database, mirroring the Tasks Service, but must never fail because the Tasks
Service is down.

## Testing Decisions

**What makes a good test here.** Tests assert on what a client can observe — status code and
response body — for a given inbound request and a given behaviour from the other service.
They do not assert on which methods were called internally or what a service method
returned. A refactor that moves logic between the controller, the service, and the client
without changing the HTTP contract must not break any of them.

**One seam: the outbound `HttpService`.** Tests boot the real application graph with
`Test.createTestingModule`, override only the outbound `HttpService` and the TypeORM
repository, and drive the app through HTTP with `supertest`. Everything between the route
and the outbound call — pipes, validation, status mapping, the client's error
classification — runs for real. This is the same seam the existing `users.client.spec.ts`
already uses, attached at a higher point so assertions describe endpoint behaviour.

**Prior art.** `tasks-service/src/users-client/users.client.spec.ts` is the reference for
stubbing `HttpService`, and in particular for the fact that it must be stubbed with a *cold*
observable — one that re-runs on each subscription — because that is what the real
`HttpService` returns. `tasks-service/src/tasks/tasks.service.spec.ts` is the reference for
mocking a TypeORM repository. The existing 23 tests stay as they are; nothing is rewritten.

**Cases to cover on `GET /users/:id/tasks`:** the User exists and has tasks (200, array);
the User exists and has none (200, empty array); the User does not exist (404, and the Tasks
Service is never called); the id is malformed (400); the Tasks Service refuses the
connection (503); the Tasks Service never responds within the timeout (503); the Tasks
Service returns a 5xx (503).

**Cases to cover on `GET /tasks?assignedUserId=`:** the filter returns only that person's
tasks; an absent filter returns everything unchanged; a malformed uuid returns 400; an
unknown query parameter returns 400; a User with no tasks returns an empty array; a task
whose assignee has been deleted is still returned by the filter.

**Not tested:** that TypeORM builds correct SQL, and that the framework's validation
decorators work. Both are the framework's job.

## Out of Scope

- **Enriching the filtered list.** Deliberately excluded — it would create the request cycle described above.
- **Pagination, sorting parameters, or filtering by any other field** such as status or due date.
- **Batch user lookup** (`GET /users?ids=…`) and any change to how `GET /tasks/:id` enriches.
- **Caching, circuit breakers, or retries** on either cross-service call.
- **Any messaging or event mechanism.** The brief rules out message queues; this stays plain HTTP.
- **Cascading deletes or referential repair.** Dangling assignments remain expected, per ADR-0002.
- **Changing the existing failure policy** for `POST /tasks`, `PUT /tasks/:id`, or `GET /tasks/:id`.
- **Authentication and authorisation.** Any caller can ask for any person's tasks, as with every other endpoint.
- **Docker-composing the services themselves.** Compose continues to provision only PostgreSQL.

## Further Notes

**On circularity.** The two services now call each other, but no single request path calls
itself: Users → Tasks fetches a filtered list, Tasks → Users validates and enriches, and the
filtered list is never enriched. The one change that would introduce a real cycle is
enriching the filtered list, which is why that is called out as load-bearing rather than
left as a preference.

**On startup.** Neither service may require the other to be running in order to boot. Each
reads the other's URL from configuration at startup but makes no call until a request
arrives.

**Deliberately small.** This is the brief's optional stretch goal, built after the required
work was finished and proven. It should stay two endpoints and one outbound client module.
