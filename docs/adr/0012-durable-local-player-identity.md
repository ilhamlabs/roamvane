# ADR-0012: Durable local player identity

Status: Accepted.

Keeping every session only in memory made completed statistics inaccessible after
a server restart. Browsers now retain a cryptographically random bearer credential;
SQLite stores its SHA-256 digest and local player identity with a 30-day expiry.
The opaque credential has enough entropy that it does not require password hashing.

Rooms, active rounds, socket queues and one-hour reconnect credentials remain in
bounded memory. A valid durable credential can hydrate a fresh reconnect session,
but cannot recover an interrupted match. Browser storage and database backups must
be treated as private. This adds no central identity service or account requirement.
