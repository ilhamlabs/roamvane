-- Durable local player identity, separate from transient rooms and WebSockets.
-- Store only the hash of the opaque browser credential, never the credential itself.
CREATE TABLE player_credentials (
    credential_hash TEXT PRIMARY KEY,
    player_id TEXT NOT NULL,
    display_name TEXT NOT NULL,
    expires_at REAL NOT NULL
);
CREATE INDEX player_credentials_expiration ON player_credentials(expires_at);
