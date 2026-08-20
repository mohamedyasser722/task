# Document and demonstrate two-way communication

Status: done
Blocked by: 01, 02

Part of [the two-way communication spec](../spec.md).

## What

Make the new behaviour visible to a reviewer who is not reading the code.

## Acceptance criteria

- **Root README**: the architecture diagram currently shows a one-way arrow. Update it to
  show both directions, and note that no single request path calls itself — the filtered
  list is never enriched, which is what keeps the two calls from meeting.
- **Root README**: add the new endpoints to the endpoint tables, and record the 503-not-empty-list
  decision next to the existing cross-service behaviour table.
- **Root README**: move the stretch goal out of the "deliberate decisions / not implemented"
  list now that it exists.
- **Users Service README**: document `TASKS_SERVICE_URL` and `TASKS_SERVICE_TIMEOUT_MS` in
  the environment variable table, and the new endpoint with its failure codes. It currently
  states the service "knows nothing about the Tasks Service" — that is no longer true.
- **Tasks Service README**: document the `assignedUserId` filter, including that it is not
  enriched and why.
- **Postman collection**: add the two new requests with tests asserting the status codes, and
  a failure-case request showing `GET /users/:id/tasks` returning 503 while the Tasks Service
  is stopped — mirroring the existing "Users DOWN" requests, with the same
  stop-the-service-first instructions in the description.
- **CHALLENGES.md**: if implementing this surfaced anything genuinely awkward, add it. If it
  went smoothly, leave the file alone rather than padding it.
