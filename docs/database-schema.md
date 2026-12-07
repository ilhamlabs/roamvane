# Database Schema (SQLite WAL)

Roamvane persists only local profiles, match/round aggregate statistics, application configuration, estimated API usage counters, and independently sourced custom map coordinates. **Google-derived panorama metadata, imagery, and resolved Google coordinates are never persisted.**

```mermaid
erDiagram
    players ||--o| player_profiles : has
    players ||--o| player_statistics : aggregates
    matches ||--|{ match_participants : includes
    matches ||--|{ round_statistics : contains
    custom_maps ||--|{ custom_map_coordinates : contains

    players {
        TEXT id PK
        TEXT display_name
        TEXT created_at
        TEXT updated_at
    }
    player_profiles {
        TEXT player_id PK,FK
        TEXT preferred_theme
        TEXT preferred_map_id
        TEXT preferred_movement
        TEXT avatar_color
    }
    matches {
        TEXT id PK
        TEXT mode
        TEXT map_id
        TEXT movement_mode
        INTEGER round_count
        INTEGER is_multiplayer
        TEXT started_at
        TEXT finished_at
        TEXT winner_player_id
    }
    match_participants {
        TEXT match_id PK,FK
        TEXT player_id PK
        TEXT display_name
        INTEGER total_score
        INTEGER final_rank
        INTEGER is_winner
    }
    round_statistics {
        TEXT id PK
        TEXT match_id FK
        INTEGER round_index
        TEXT player_id
        REAL distance_meters
        INTEGER score
        INTEGER guess_time_ms
    }
    player_statistics {
        TEXT player_id PK,FK
        INTEGER matches_played
        INTEGER matches_won
        INTEGER total_rounds
        INTEGER best_match_score
        INTEGER best_round_score
        REAL average_distance_meters
        TEXT updated_at
    }
    application_settings {
        TEXT key PK
        TEXT value_json
        TEXT updated_at
    }
    api_usage_daily {
        TEXT usage_date PK
        TEXT sku PK
        INTEGER load_count
    }
    custom_maps {
        TEXT id PK
        TEXT name
        TEXT description
        REAL default_scale_km
        TEXT source_attribution
        TEXT created_at
    }
    custom_map_coordinates {
        INTEGER id PK
        TEXT map_id FK
        REAL lat
        REAL lng
        TEXT country_code
        TEXT label
    }
    schema_migrations {
        INTEGER version PK
        TEXT name
        TEXT applied_at
    }
```

## Operational details

Migration 002 adds `player_credentials(credential_hash PRIMARY KEY, player_id,
display_name, expires_at)`. It contains SHA-256 digests of random browser bearer
credentials, not plaintext tokens. Reconnect credentials and active rooms remain
transient. See ADR-0012.

Writes share an explicit transaction lock with commit/rollback. Migrations reject
unknown newer versions and record applied versions transactionally. Backup/restore
uses the SQLite backup API. Restore requires integrity and matching schema-version
validation; backup downloads include sensitive local configuration.

History is pruned at startup, hourly, and on retention changes (1-3650 days).
Aggregate lifetime statistics remain after history pruning. Data deletion clears
player history, custom maps, player credentials and usage counters, closes active
rooms, and retains host configuration. Back up before deletion or restore.
