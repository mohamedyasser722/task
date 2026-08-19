-- Runs once, as the superuser, on first container start.
-- Creates one database + one role per service and makes the isolation real.
-- See docs/adr/0003-one-postgres-instance-two-databases.md

CREATE ROLE users_user WITH LOGIN PASSWORD 'users_pass';
CREATE ROLE tasks_user WITH LOGIN PASSWORD 'tasks_pass';

CREATE DATABASE users_db OWNER users_user;
CREATE DATABASE tasks_db OWNER tasks_user;

-- Postgres grants CONNECT on every new database to PUBLIC, so without these
-- REVOKEs users_user could open tasks_db and vice versa. Separate credentials
-- alone isolate nothing. After this, each role can reach exactly one database
-- and trying the other is refused by the server.
REVOKE CONNECT ON DATABASE users_db FROM PUBLIC;
REVOKE CONNECT ON DATABASE tasks_db FROM PUBLIC;
GRANT  CONNECT ON DATABASE users_db TO users_user;
GRANT  CONNECT ON DATABASE tasks_db TO tasks_user;

-- TypeORM's uuid primary keys call uuid_generate_v4(), which lives in uuid-ossp.
-- Creating an extension needs superuser, which the service roles are not, so it
-- has to happen here rather than at first connection.
\c users_db
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

\c tasks_db
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
