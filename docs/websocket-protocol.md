# WebSocket Protocol (`v1`)

Endpoint: `/ws/v1/rooms/{room_id}?token={session_token}`

All frames are UTF-8 JSON objects validated with Pydantic on the server and Zod on the client. Maximum frame size: **16 KB**.

## Envelope Structure

```json
{
  "v": 1,
  "type": "SUBMIT_GUESS",
  "msg_id": "uuid-v4",
  "room_id": "room-uuid",
  "round_id": "round-uuid-or-null",
  "seq": 14,
  "ts_ms": 1796647433000,
  "payload": {}
}
```

## Client -> Server Events

| Event `type` | Payload | Authorization |
| --- | --- | --- |
| `JOIN_ROOM` | `{ invite_token, display_name }` | Valid room + invite token |
| `LEAVE_ROOM` | `{}` | Room member |
| `PLAYER_READY` | `{ ready: boolean }` | Room member |
| `UPDATE_SETTINGS` | `{ mode?, map_id?, round_count?, round_duration_sec?, movement_mode?, auto_advance? }` | Host only, `LOBBY` only |
| `START_MATCH` | `{}` | Host only; creates a new match from lobby or a completed/interrupted match |
| `SUBMIT_GUESS` | `{ lat: number, lng: number, is_final?: boolean }` | Active non-eliminated member, `ROUND_ACTIVE` only, requires envelope `round_id`; locked guesses cannot change |
| `REQUEST_NEXT_ROUND` | `{}` | Host only, `ROUND_RESULTS` only |
| `REQUEST_STATE_SYNC` | `{ last_seq?: number }` | Room member |
| `PING` | `{ client_ts_ms: number }` | Room member |

## Server -> Client Events

| Event `type` | Payload | Notes |
| --- | --- | --- |
| `ROOM_CREATED` | `{ room }` | Initial confirmation |
| `ROOM_STATE` | `{ room, reconnect_token }` | Full state snapshot on join/reconnect |
| `PLAYER_JOINED` | `{ player }` | Broadcast to room |
| `PLAYER_LEFT` | `{ player_id, reason }` | Broadcast to room |
| `MATCH_STARTED` | `{ match_id, mode, round_count }` | Broadcast to room |
| `ROUND_PREPARING` | `{ round_id, round_index, candidate_coords (host only) }` | Candidate sent only to host |
| `ROUND_STARTED` | `{ round_id, round_index, pano_id, heading, pitch, movement_mode, deadline_epoch_ms, duration_sec }` | No `actual_coords` sent |
| `GUESS_ACCEPTED` | `{ round_id, accepted_at_epoch_ms }` | Ack to guesser |
| `PLAYER_SUBMITTED` | `{ round_id, player_id, submitted_count, total_active }` | Broadcast without coordinates |
| `ROUND_FINISHED` | `{ round_id, reason }` | Timer expired or all guessed |
| `ROUND_RESULTS` | `{ round_id, result: { actual_coords, pano_id, outcomes, round_index, round_id }, is_final_round, players, teams }` | Reveals actual location & distances |
| `MATCH_FINISHED` | `{ match_id, winner_player_id, winner_team_id, rounds_played, standings }` | Triggers durable SQLite persistence |
| `ERROR` | `{ code, message, ref_msg_id }` | Structured protocol/auth error |
| `PONG` | `{ client_ts_ms, server_ts_ms }` | Heartbeat & clock-skew estimation |

## Reconnection & Synchronization Flow

```mermaid
sequenceDiagram
    participant Client
    participant Server as Backend WS Manager
    Client->>Server: Connect WS (session_token or reconnect_token)
    Server->>Server: Validate token, attach bounded queue (max 64 msgs)
    Server->>Client: ROOM_STATE (authoritative snapshot + new reconnect_token)
    Note over Client,Server: Heartbeat PING/PONG every 15s; deadline rendered locally
    Client--xServer: Network drop
    Client->>Client: Exponential backoff (0.5s, 1s, 2s, 4s, max 15s)
    Client->>Server: Reconnect WS with reconnect_token
    Server->>Client: ROOM_STATE (full state + remaining deadline_epoch_ms)
```

## Validation and lifecycle

Client sequence numbers are strictly positive integers and must increase on each
socket; duplicate/older sequences are ignored. Round-bound operations require the
current round ID, so stale guesses are rejected even across reconnects. Both REST
prepare and guess bodies require `round_id`. Envelopes with a mismatched nonempty
room ID are rejected. `KICK_PLAYER { player_id }` and `CANCEL_MATCH {}` require the
host. Reconnect credentials expire after an hour without activity; snapshots
restore submission/result state after browser reloads.

Hostnames must be explicitly permitted. Browser Origin must exactly match an
allowed origin, including its port. Native clients may omit Origin but still need
a credential and membership. Message rate is bounded to 120/minute per connection,
queues to 64 messages, writer stalls to 10 seconds, and heartbeat inactivity to
60 seconds. Binary frames are rejected. Replacing a player's socket closes the old
socket; slow clients are closed with 1013. A kicked player loses socket access.

Scores are server-computed. Duplicate final guesses return conflicts, rather than
adding a second score. Timer deadlines use the monotonic server clock; the epoch
deadline is for browser display. No per-second server countdown stream is sent.

Pin placement uses `is_final: false` to save an editable selection. Omitting the
flag (or setting it to `true`) locks the guess and emits `GUESS_ACCEPTED` and
`PLAYER_SUBMITTED`. Both REST `/rounds/guess` and WebSocket submissions support the
flag. Editable pins do not end a round early; the server locks and scores the
latest saved pin when its deadline expires. Players without a pin score zero.
Untimed practice requires an explicit final submission.

Authenticated snapshots include only the viewer's `selected_guess` for restoring
their pin after reload or reconnect. Shared snapshots omit this field, and
`submitted_player_ids` includes only locked guesses until the round closes.
Selections and coordinates stay in active room memory, never SQLite.

Room snapshots include a monotonically increasing `revision`. Clients ignore delayed
HTTP snapshots whose revision is older than their current room snapshot, preventing
a late response from taking a player back to the previous round.
