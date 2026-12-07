-- Roamvane SQLite Initial Schema (v1)
-- Note: Never store Google-derived panorama metadata, imagery, or coordinates here.

CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS player_profiles (
    player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    preferred_theme TEXT NOT NULL DEFAULT 'dark',
    preferred_map_id TEXT NOT NULL DEFAULT 'world',
    preferred_movement TEXT NOT NULL DEFAULT 'MOVING',
    avatar_color TEXT NOT NULL DEFAULT '#10b981'
);

CREATE TABLE IF NOT EXISTS matches (
    id TEXT PRIMARY KEY,
    mode TEXT NOT NULL,
    map_id TEXT NOT NULL,
    movement_mode TEXT NOT NULL,
    round_count INTEGER NOT NULL,
    is_multiplayer INTEGER NOT NULL DEFAULT 0,
    started_at TEXT NOT NULL,
    finished_at TEXT NOT NULL,
    winner_player_id TEXT
);

CREATE TABLE IF NOT EXISTS match_participants (
    match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    display_name TEXT NOT NULL,
    total_score INTEGER NOT NULL,
    final_rank INTEGER NOT NULL,
    is_winner INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (match_id, player_id)
);

CREATE TABLE IF NOT EXISTS round_statistics (
    id TEXT PRIMARY KEY,
    match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    round_index INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    distance_meters REAL,
    score INTEGER NOT NULL,
    guess_time_ms INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS player_statistics (
    player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    matches_played INTEGER NOT NULL DEFAULT 0,
    matches_won INTEGER NOT NULL DEFAULT 0,
    total_rounds INTEGER NOT NULL DEFAULT 0,
    best_match_score INTEGER NOT NULL DEFAULT 0,
    best_round_score INTEGER NOT NULL DEFAULT 0,
    average_distance_meters REAL NOT NULL DEFAULT 0.0,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS application_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS api_usage_daily (
    usage_date TEXT NOT NULL,
    sku TEXT NOT NULL,
    load_count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (usage_date, sku)
);

CREATE TABLE IF NOT EXISTS custom_maps (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    default_scale_km REAL NOT NULL DEFAULT 500.0,
    source_attribution TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS custom_map_coordinates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    map_id TEXT NOT NULL REFERENCES custom_maps(id) ON DELETE CASCADE,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    country_code TEXT NOT NULL DEFAULT 'CUSTOM',
    label TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_matches_finished_at ON matches(finished_at DESC);
CREATE INDEX IF NOT EXISTS idx_match_participants_player ON match_participants(player_id);
CREATE INDEX IF NOT EXISTS idx_round_stats_match ON round_statistics(match_id);
CREATE INDEX IF NOT EXISTS idx_custom_map_coords_map ON custom_map_coordinates(map_id);
