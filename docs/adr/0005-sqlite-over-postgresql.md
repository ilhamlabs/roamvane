# ADR-0005: SQLite over PostgreSQL

- **Status:** Accepted
- **Context:** Requiring an external database server adds setup friction and memory overhead for a self-hosted personal game.
- **Decision:** Use embedded SQLite in WAL mode via `aiosqlite` with parameterized queries and versioned SQL migrations.
- **Consequences:** Zero external database setup, single-file backup/restore, fast local reads/writes.
