# Filter the task list by assigned user

Status: done

Part of [the two-way communication spec](../spec.md).

## What

Add an optional `assignedUserId` query parameter to the Tasks Service list endpoint, so
`GET /tasks?assignedUserId=<uuid>` returns only that person's tasks and `GET /tasks`
continues to return everything.

## Acceptance criteria

- `GET /tasks?assignedUserId=<uuid>` returns only tasks with that Assignment.
- `GET /tasks` with no query parameter behaves exactly as it does today.
- A malformed uuid returns 400.
- An unknown query parameter returns 400, via the existing global `ValidationPipe`. This
  needs a query DTO — `whitelist`/`forbidNonWhitelisted` only apply to a validated object.
- A User with no tasks returns `200 []`, not 404.
- A task whose assignee has been deleted is still returned by the filter. Dangling
  assignments are expected, not filtered out.
- **The filtered list is not enriched**, exactly like the unfiltered list. This is
  load-bearing: enriching it would create a request cycle once issue 02 lands. Do not add
  Enrichment here.
- Swagger documents the parameter as optional.

## Testing

Establish the seam described in the spec: boot the app with `Test.createTestingModule`,
mock the TypeORM repository, and drive the endpoint through HTTP with `supertest`. Assert on
status codes and response bodies, not on repository call arguments.

Cover: filter returns the matching subset; no filter returns everything; malformed uuid
400; unknown query parameter 400; empty result is `200 []`; a task with a dangling
assignment is still returned.

Prior art for mocking the repository is the existing `TasksService` spec. Leave the existing
23 tests untouched.
