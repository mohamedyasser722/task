# One Postgres instance, two databases, cross-connect revoked

Each service needs its own database with its own credentials, but running two Postgres
containers to prove it is more machinery than the point requires. In Postgres the *database*
boundary is already hard — there is no cross-database querying without `dblink` or FDW — so
`users_db` and `tasks_db` inside a single instance are as isolated as two instances would be,
at a fraction of the setup cost.

## Decision

One Postgres container. Two databases, two roles, credentials supplied to each service
separately through its own environment variables. No named schemas: the database boundary
is the real one, and a schema inside it would add ceremony without adding isolation.

## Consequences

Separate credentials do **not** isolate anything by default — Postgres grants `CONNECT` on
every new database to `PUBLIC`, so `users_user` could open `tasks_db` out of the box. The
init script therefore revokes that explicitly and re-grants it only to the owning role. This
turns "no service touches the other's database" from a claim in a README into something a
reviewer can verify by trying it and being refused.

The single instance is a shared failure domain: one container down takes both services'
storage with it. Acceptable for local development, and the thing to change first if this
ever ran anywhere real.
