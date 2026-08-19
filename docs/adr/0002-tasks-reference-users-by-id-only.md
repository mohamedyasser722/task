# Tasks references Users by id only

`tasks_db` stores an Assignment as a bare User id. It holds no copy of the User's name,
email, or department, and it is never told when a User changes or is deleted.

## Decision

Users owns User data outright. Tasks stores the id and fetches everything else live over
HTTP, and the Users Service does not call Tasks when a User is deleted.

## Considered options

**Snapshotting name and email onto the Task row** at assignment time, and serving that copy
when Users is unreachable, was rejected. It is what production systems do, and it would make
reads fully available — but with no event bus (the brief rules out message queues) there is
no invalidation path, so a renamed User would go stale silently and permanently. A stale
name presented as current is worse than an honest absence. This is the first thing to
revisit if a messaging layer is ever added.

**Cascading deletes over HTTP** — Users calling Tasks to delete or unassign before removing
a User — was rejected as a distributed transaction with no transaction. Half-completed, it
corrupts both sides. **Refusing to delete Users who have Tasks** was rejected too: it makes
Users depend on Tasks being up in order to delete anybody.

## Consequences

Deleting a User leaves Dangling assignments behind, and this is accepted rather than
prevented. Reads of those Tasks report an assigned user status of `NOT_FOUND` via the
policy in [ADR-0001](./0001-cross-service-failure-policy.md). Eventual inconsistency is the
price of separate databases, and paying it visibly is better than pretending the boundary
is transactional.
