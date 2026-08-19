# Cross-service failure policy: hard-fail writes, degrade reads

Tasks depends on Users for two different reasons, and treating both the same way would be
wrong in one of them. On a write, the call to Users *is* the validation — if Users cannot
be reached we do not know whether the assigned User exists, so the write must not proceed.
On a read, the Task already exists in our own database and is useful on its own, so a
failed Enrichment should not take the whole response down with it.

## Decision

- `POST /tasks` and `PUT /tasks/:id` (only when the Assignment changes) fail if Users
  cannot confirm the User.
- `GET /tasks/:id` performs a Degraded read: `200`, the Task, and `assignedUser: null`.
- `GET /tasks` never enriches at all, so N tasks never means N network calls.

## Consequences

The distinction between **404 and 503 on writes** is the point of this ADR and must not be
collapsed. Users answering cleanly with a 404 is a fact about the world — the User does not
exist — and the client's request is genuinely invalid, so `404`. Users timing out, refusing
the connection, or returning a 5xx tells us nothing about the User, so `503`; the same
request may well succeed later, and returning `404` there would tell the client a lie.

Because a Degraded read and a Dangling assignment both yield `assignedUser: null`, the
response also carries an **assigned user status** (`OK`, `NOT_FOUND`, `UNAVAILABLE`)
distinguishing them. Without it a client cannot tell "this person was deleted" from "try
again in a minute", which are opposite instructions.

Deliberately excluded: circuit breakers and response caching. With two services and no
load they would be untested machinery. A short timeout, plus a single retry on the write
path only (that call is an idempotent GET, and it is about to reject a legitimate write),
is the whole resilience story.
