# Game Engine & State Machine

## 1. Match State Machine

```mermaid
stateDiagram-v2
    [*] --> LOBBY
    LOBBY --> PREPARING_ROUND : start_match (host only, valid settings)
    LOBBY --> CANCELLED : cancel_match

    PREPARING_ROUND --> ROUND_ACTIVE : valid host panorama resolution
    PREPARING_ROUND --> COUNTDOWN : reserved transition
    PREPARING_ROUND --> PREPARING_ROUND : retry_candidate (within retry limit)
    PREPARING_ROUND --> ABANDONED : preparation_failed / host_timeout

    COUNTDOWN --> ROUND_ACTIVE : countdown_elapsed
    ROUND_ACTIVE --> ROUND_FINISHED : all_players_locked OR timer_expired
    ROUND_FINISHED --> ROUND_RESULTS : scores_calculated

    ROUND_RESULTS --> PREPARING_ROUND : next_round (more rounds & match not decided)
    ROUND_RESULTS --> MATCH_FINISHED : final_round_done OR duel_ko OR br_winner

    MATCH_FINISHED --> [*]
    CANCELLED --> [*]
    ABANDONED --> [*]
```

## 2. Round Lifecycle

```mermaid
sequenceDiagram
    participant Engine as Backend Game Engine
    participant Host as Host Browser
    participant Players as All Players

    Engine->>Host: ROUND_PREPARING (candidate_coords, attempt, seed)
    Host->>Host: StreetViewService.getPanorama(candidate_coords)
    Host->>Engine: POST /rounds/prepare (round_id, pano_id, actual_lat, actual_lng, heading, pitch)
    Engine->>Engine: Validate pano & bounds, store coords in memory only
    Engine->>Players: ROUND_STARTED (pano_id, heading, pitch, movement_mode, deadline_ts)
    Players->>Engine: POST /rounds/guess (round_id, lat, lng, is_final=false)
    Note over Engine: Keep each player's latest editable pin private in memory
    Players->>Engine: SUBMIT_GUESS (round_id, lat, lng, is_final=true)
    Engine->>Players: PLAYER_SUBMITTED (player_id, submitted_count)
    Note over Engine: When all locked or monotonic deadline reached, lock remaining pins
    Engine->>Engine: Haversine + ScoringService / DuelDamage / BR Elimination
    Engine->>Players: ROUND_FINISHED -> ROUND_RESULTS (actual_coords, guesses, scores, leaderboard)
```

## 3. Game Modes

| Mode | Players | Rounds | Timer | Scoring / Win Condition |
| --- | --- | --- | --- | --- |
| `CLASSIC` | 1 | 5 (default) | 120s | Exponential 0–5,000/round (25,000 max) |
| `QUICK_PLAY` | 1 | 5 | 45s | Worldwide fast rounds |
| `COUNTRY_CHALLENGE` | 1 | 5 | 90s | Restricted to chosen country |
| `PRACTICE` | 1 | Unlimited | 0 (untimed) | Immediate feedback, no pressure |
| `PRIVATE_CLASSIC` | 2–20+ | Configurable | Configurable | Simultaneous guessing, cumulative leaderboard |
| `DUELS` | 2 | Until KO | Configurable | 6,000 starting HP; score diff × round multiplier damage |
| `TEAM_DUELS` | 2+ (2 teams) | Until KO | Configurable | Shared team HP; best-player or average team score rule |
| `BATTLE_ROYALE` | 3–20+ | Until 1 left | Configurable | Furthest guess(es) eliminated each round |
| `CHALLENGE` | 1+ | 5 | Configurable | Deterministic seed for reproducible candidate sequence |
