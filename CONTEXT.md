# Task Management

Two independent services that between them let people track work and who is doing it.
Users owns the people; Tasks owns the work. Neither can read the other's database, so
every fact one service needs from the other crosses a network boundary and can fail.
That boundary is the reason most of the vocabulary below exists.

## Language

### Entities

**User**:
A person who can be given work. Owned exclusively by the Users Service.
_Avoid_: Account, member, employee, assignee (as the name of the entity)

**Task**:
A single unit of work, with a title, a lifecycle status, and exactly one assigned User.
_Avoid_: Todo, item, ticket, issue, job

**Assignment**:
The link from a Task to the User responsible for it, held as that User's id and nothing
else. Every Task has one; a Task without an Assignment cannot exist.
_Avoid_: Owner, foreign key, relation

### Across the service boundary

**Enrichment**:
Attaching a User's name and email to a Task in a response, fetched live from the Users
Service at the moment of the request. Never served from stored data.
_Avoid_: Join, hydration, population, expansion

**Dangling assignment**:
An Assignment whose User id no longer resolves to a User, normally because the User was
deleted. An expected, permanent state, not corruption to be repaired.
_Avoid_: Orphan, broken reference, dangling foreign key, inconsistency

**Degraded read**:
A Task read that succeeds and returns the Task while Enrichment fails, because the Task
itself is worth returning without its User's details.
_Avoid_: Partial response, fallback, graceful failure

**Assigned user status**:
The reason Enrichment produced what it did, reported alongside every enriched Task so a
caller can tell "this User does not exist" from "the Users Service could not be reached".
_Avoid_: Enrichment status, error code, flag
