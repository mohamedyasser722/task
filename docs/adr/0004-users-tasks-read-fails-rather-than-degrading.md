# A user's tasks read fails with 503 rather than degrading

[ADR-0001](./0001-cross-service-failure-policy.md) says reads degrade: `GET /tasks/:id`
returns `200` and the Task even when Enrichment fails. `GET /users/:id/tasks` does the
opposite and returns `503`. That looks like an inconsistency and is not one.

## Decision

`GET /users/:id/tasks` returns `503` when the Tasks Service cannot be reached, times out,
or answers with anything other than a successful response. It never answers `200 []`.

## Consequences

A Degraded read works because the Task is local data worth returning on its own, and the
missing piece is an ornament on it. Here there is no local part: the entire response is
data the Tasks Service owns, and this service stores nothing about tasks
([ADR-0002](./0002-tasks-reference-users-by-id-only.md)). Degrading would mean returning
`200 []`, which is not a smaller answer but a different one — indistinguishable from a
person genuinely having no work, and read by a client as a fact rather than a failure.
That is exactly the class of lie ADR-0001 exists to prevent, so the two decisions agree on
principle even though they differ in status code.

The User is looked up locally before the call, so `404` never depends on the Tasks Service
being up, and `404` and `503` stay distinct: one says this person does not exist, the other
says we do not know what work they have. The call is **not retried** — unlike the write-path
validation in the other direction, this is a read the caller can safely repeat, and one
attempt keeps the failure fast.
