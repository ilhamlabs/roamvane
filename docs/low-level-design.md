# Low-Level Design (LLD)

## 1. Domain Entities & Value Objects

### Value Objects (`backend/app/domain/value_objects/`)
- `RoomCode`: 6-character uppercase alphanumeric code omitting ambiguous characters (`0, O, 1, I`).
- `PlayerId`, `MatchId`, `RoundId`, `TeamId`: Typed UUID/opaque string wrappers.
- `Coordinates`: Validated `(lat: float, lng: float)` where `-90 <= lat <= 90` and `-180 <= lng <= 180`, rejecting `NaN`/`Inf`.
- `Distance`: Non-negative `meters: float` with `kilometers` property.
- `Score`: Integer clamped to `[0, 5000]` (classic round) or non-negative match totals.
- `GameMode`: `CLASSIC`, `QUICK_PLAY`, `COUNTRY_CHALLENGE`, `PRACTICE`, `PRIVATE_CLASSIC`, `DUELS`, `TEAM_DUELS`, `BATTLE_ROYALE`, `CHALLENGE`.
- `MovementMode`: `MOVING`, `NO_MOVE`, `NMPZ`.
- `RoundDuration`: Seconds (`0` allowed only in `PRACTICE`; otherwise `10..600`).
- `MatchStatus`: `LOBBY`, `PREPARING_ROUND`, `COUNTDOWN`, `ROUND_ACTIVE`, `ROUND_FINISHED`, `ROUND_RESULTS`, `MATCH_FINISHED`, `CANCELLED`, `ABANDONED`.

### Entities (`backend/app/domain/entities/`)
- `Player`: `id`, `display_name`, `team_id`, `is_host`, `is_ready`, `connected`, `health`, `eliminated`, `total_score`.
- `PlayerSession`: `session_token`, `player_id`, `reconnect_token`, `reconnect_expires_at`, `last_seen_seq`.
- `GameSettings`: `mode`, `map_id`, `round_count`, `round_duration_sec`, `movement_mode`, `max_players`, `auto_advance`, `results_duration_sec`, `score_scale_km`, `starting_health`, `seed`.
- `Guess`: `player_id`, `round_id`, `coordinates`, `submitted_at_monotonic`, `is_final`; distances and scores live in results.
- `Round`: `id`, `index`, `candidate_coords`, `resolved_pano_id`, `actual_coords`, `heading`, `pitch`, `deadline_monotonic`, `guesses: dict[str, Guess]`.
- `Match`: `id`, `status`, `settings`, `rounds`, `current_round_index`, `result`.
- `Room`: `id`, `code`, `invite_token`, `host_player_id`, `players`, `match`, `created_at_monotonic`, `last_activity_monotonic`.

## 2. REST API Contracts (`/api/v1`)

### Public Gameplay Listener (`:3000`)
- `GET /api/v1/health` -> `{ status, version, configured, demo_mode }`
- `GET /api/v1/bootstrap` -> `{ configured, demo_mode, maps_api_key (only if configured & authorized origin), movement_modes, game_modes }`
- `POST /api/v1/sessions` -> Create player identity/session `{ display_name }` -> `{ session_token, player_id, display_name }`
- `GET /api/v1/maps` -> Built-in + custom map descriptors (no Google-derived data)
- `POST /api/v1/rooms` -> Create room (single-player or multiplayer) `{ settings }` -> `{ room, invite_token, ws_url }`
- `POST /api/v1/rooms/{code}/join` -> `{ invite_token, display_name }` -> `{ room, session_token, player_id, ws_url }`
- `GET /api/v1/rooms/{room_id}` -> Current authorized room snapshot
- `POST /api/v1/rooms/{room_id}/leave` -> Leave room
- `POST /api/v1/rooms/{room_id}/start` -> Host starts match
- `POST /api/v1/rooms/{room_id}/rounds/prepare` -> Host submits resolved `round_id`, `pano_id`, `actual_lat`, `actual_lng`, `heading` and `pitch` for current preparing round
- `POST /api/v1/rooms/{room_id}/rounds/guess` -> REST fallback for submitting guess (also supported over WebSocket)
- `POST /api/v1/rooms/{room_id}/rounds/next` -> Host advances from `ROUND_RESULTS`
- `POST /api/v1/usage/reserve` -> Atomic API load reservation `{ sku: "dynamic_maps" | "dynamic_street_view" }` -> `{ allowed, remaining_estimate, warning_triggered }`
- `GET /api/v1/matches/{match_id}/results` -> Final match results
- `GET /api/v1/players/me/statistics` -> Local aggregate stats + recent match history
- `GET /api/v1/players/me/profile` / `PUT /api/v1/players/me/profile` -> Local player profile
- `POST /api/v1/custom-maps` -> Import independently sourced custom coordinate map as JSON (the browser converts pasted CSV)

### Local Administration Listener (`127.0.0.1:3001` ONLY)
- `GET /api/v1/admin/health`
- `POST /api/v1/admin/auth/session` -> Exchange bootstrap admin token for HttpOnly cookie
- `GET /api/v1/admin/configuration` -> Masked API key, network mode, LAN URLs, thresholds, demo mode flag
- `PUT /api/v1/admin/maps/configuration` -> Update Google Maps API key, demo mode, or usage thresholds
- `POST /api/v1/admin/maps/validate` -> Validate API key format / server-side sanity checks & guide client SDK check
- `PUT /api/v1/admin/network` -> Save LAN binding preference (restart required)
- `POST /api/v1/admin/tunnel/start` -> Explicit host approval to start `tunnl.gg` tunnel
- `POST /api/v1/admin/tunnel/stop` -> Stop `tunnl.gg` tunnel
- `GET /api/v1/admin/tunnel/status` -> Tunnel status, public HTTPS URL, idle/lifetime limits
- `GET /api/v1/admin/usage` -> Session/daily/monthly API usage estimates + estimated cost
- `POST /api/v1/admin/backup` -> Download SQLite backup snapshot
- `POST /api/v1/admin/restore` -> Restore SQLite snapshot
- `GET /api/v1/admin/export` -> Export local match history & statistics JSON
- `DELETE /api/v1/admin/data` -> Delete local player history, custom maps and usage estimates; close rooms and invalidate player credentials; retain host configuration
