"""Room lifecycle, membership, and session use cases."""

from __future__ import annotations

import asyncio
import hmac
from collections.abc import Callable
from typing import Any
from weakref import WeakValueDictionary

from app.application.dto import CreateRoomCommand, JoinRoomCommand
from app.application.ports import (
    Clock,
    LocationCandidateProvider,
    RandomNumberGenerator,
    RoomRepository,
    SessionRepository,
)
from app.domain.entities import GameSettings, Player, PlayerSession, Room, Team
from app.domain.events import DomainEvent
from app.domain.exceptions import (
    DomainError,
    InvalidGameSettingsError,
    PlayerNotFoundError,
    UnauthorizedHostActionError,
)
from app.domain.value_objects import GameMode, MatchStatus, MovementMode, PlayerId, RoomCode


class RoomLockManager:
    """Provides per-room asyncio locks and cleans up locks when rooms are removed."""

    def __init__(self) -> None:
        self._locks: WeakValueDictionary[str, asyncio.Lock] = WeakValueDictionary()

    def get(self, room_id: str) -> asyncio.Lock:
        lock = self._locks.get(room_id)
        if lock is None:
            lock = asyncio.Lock()
            self._locks[room_id] = lock
        return lock


class RoomUseCases:
    """Orchestrates room creation, joining, settings updates, and reconnection."""

    def __init__(
        self,
        *,
        room_repo: RoomRepository,
        session_repo: SessionRepository,
        location_provider: LocationCandidateProvider,
        clock: Clock,
        rng: RandomNumberGenerator,
        lock_manager: RoomLockManager,
        publish_event: Callable[[DomainEvent, str | None], Any],
        max_active_rooms: int = 100,
    ) -> None:
        self._rooms = room_repo
        self._sessions = session_repo
        self._locations = location_provider
        self._clock = clock
        self._rng = rng
        self._locks = lock_manager
        self._publish = publish_event
        self._max_active_rooms = max_active_rooms

    async def create_session(self, display_name: str) -> PlayerSession:
        player_id = PlayerId(self._rng.token_hex(12))
        session = PlayerSession(
            session_token=self._rng.token_hex(24),
            player_id=player_id,
            display_name=display_name.strip()[:32] or "Explorer",
            reconnect_token=self._rng.token_hex(24),
            reconnect_expires_at_monotonic=self._clock.monotonic() + 3600.0,
        )
        await self._sessions.save_session(session)
        return session

    async def get_session(self, session_token: str) -> PlayerSession | None:
        return await self._sessions.get_by_token(session_token)

    async def create_room(self, cmd: CreateRoomCommand) -> Room:
        if await self._rooms.count() >= self._max_active_rooms:
            raise DomainError("Maximum number of active rooms reached.", code="ROOM_LIMIT_REACHED")

        map_desc = await self._locations.get_map(cmd.map_id)
        if map_desc is None:
            raise InvalidGameSettingsError(f"Unknown map_id: {cmd.map_id}")
        if cmd.mode == GameMode.COUNTRY_CHALLENGE and map_desc.category != "Country":
            raise InvalidGameSettingsError("Country Challenge requires a country map.")

        settings = GameSettings(
            mode=cmd.mode,
            map_id=cmd.map_id,
            round_count=cmd.round_count,
            round_duration_sec=cmd.round_duration_sec,
            movement_mode=cmd.movement_mode,
            max_players=1 if not cmd.is_multiplayer else cmd.max_players,
            auto_advance=cmd.auto_advance,
            score_scale_km=map_desc.default_scale_km,
            seed=cmd.seed,
            team_scoring_rule=cmd.team_scoring_rule,
        )
        settings.validate()

        now = self._clock.monotonic()
        room_code_str = self._rng.room_code()
        while await self._rooms.get_by_code(room_code_str) is not None:
            room_code_str = self._rng.room_code()

        host = Player(
            id=PlayerId(cmd.host_player_id),
            display_name=cmd.host_display_name,
            is_host=True,
            is_ready=True,
            team_id="alpha" if cmd.mode == GameMode.TEAM_DUELS else None,
        )
        room = Room(
            id=self._rng.token_hex(12),
            code=RoomCode(room_code_str),
            invite_token=self._rng.token_hex(16),
            host_player_id=cmd.host_player_id,
            settings=settings,
            created_at_monotonic=now,
            last_activity_monotonic=now,
            is_multiplayer=cmd.is_multiplayer,
            players={cmd.host_player_id: host},
        )
        if cmd.mode == GameMode.TEAM_DUELS:
            room.teams = {
                "alpha": Team(id="alpha", name="Team Alpha", member_ids=[cmd.host_player_id]),
                "beta": Team(id="beta", name="Team Beta", member_ids=[]),
            }

        await self._rooms.save(room)
        await self._publish(
            DomainEvent(
                event_type="ROOM_CREATED",
                room_id=room.id,
                payload={"room": self.serialize_room(room)},
            ),
            cmd.host_player_id,
        )
        return room

    async def join_room(self, cmd: JoinRoomCommand) -> Room:
        room = await self._rooms.get_by_code(cmd.room_code.strip().upper())
        if room is None:
            raise DomainError("Room not found.", code="ROOM_NOT_FOUND")

        async with self._locks.get(room.id):
            if not hmac.compare_digest(room.invite_token, cmd.invite_token):
                raise UnauthorizedHostActionError("Invalid room invitation token.")

            existing = room.players.get(cmd.player_id)
            if existing is not None:
                existing.connected = True
                existing.display_name = cmd.display_name.strip()[:32] or existing.display_name
                room.last_activity_monotonic = self._clock.monotonic()
                await self._rooms.save(room)
                return room

            if not room.can_accept_late_join():
                raise DomainError(
                    "Cannot join a match that is already in progress.", code="MATCH_IN_PROGRESS"
                )

            team_id = cmd.team_id
            if room.settings.mode == GameMode.TEAM_DUELS and team_id not in ("alpha", "beta"):
                alpha_count = len(room.teams["alpha"].member_ids)
                beta_count = len(room.teams["beta"].member_ids)
                team_id = "alpha" if alpha_count <= beta_count else "beta"

            player = Player(
                id=PlayerId(cmd.player_id),
                display_name=cmd.display_name,
                is_host=False,
                is_ready=False,
                team_id=team_id,
                health=room.settings.starting_health,
            )
            room.add_player(player)
            if team_id and team_id in room.teams:
                room.teams[team_id].member_ids.append(cmd.player_id)
            room.last_activity_monotonic = self._clock.monotonic()
            await self._rooms.save(room)

            await self._publish(
                DomainEvent(
                    event_type="PLAYER_JOINED",
                    room_id=room.id,
                    payload={
                        "player": self.serialize_player(player),
                        "room": self.serialize_room(room),
                    },
                ),
                None,
            )
            return room

    async def leave_room(self, room_id: str, player_id: str, *, reason: str = "left") -> None:
        room = await self._rooms.get_by_id(room_id)
        if room is None:
            return
        async with self._locks.get(room_id):
            removed = room.remove_player(player_id)
            if removed is None:
                return
            for team in room.teams.values():
                if player_id in team.member_ids:
                    team.member_ids.remove(player_id)
            room.last_activity_monotonic = self._clock.monotonic()
            if not room.players:
                await self._rooms.delete(room_id)
                return
            if player_id == room.host_player_id:
                next_host = next(iter(room.players.values()))
                next_host.is_host = True
                room.host_player_id = str(next_host.id)
            await self._rooms.save(room)
            await self._publish(
                DomainEvent(
                    event_type="PLAYER_LEFT",
                    room_id=room.id,
                    payload={
                        "player_id": player_id,
                        "reason": reason,
                        "new_host_player_id": room.host_player_id,
                        "room": self.serialize_room(room),
                    },
                ),
                None,
            )

    async def kick_player(self, room_id: str, host_player_id: str, target_player_id: str) -> Room:
        room = await self._require_room(room_id)
        async with self._locks.get(room_id):
            room.require_host(host_player_id)
            if target_player_id == host_player_id:
                raise DomainError("Host cannot kick themselves.", code="INVALID_ACTION")
            if target_player_id not in room.players:
                raise PlayerNotFoundError("Target player not in room.")
            room.remove_player(target_player_id)
            for team in room.teams.values():
                if target_player_id in team.member_ids:
                    team.member_ids.remove(target_player_id)
            await self._rooms.save(room)
            await self._publish(
                DomainEvent(
                    event_type="PLAYER_LEFT",
                    room_id=room.id,
                    payload={
                        "player_id": target_player_id,
                        "reason": "kicked",
                        "room": self.serialize_room(room),
                    },
                ),
                None,
            )
            return room

    async def set_player_ready(self, room_id: str, player_id: str, ready: bool) -> Room:
        room = await self._require_room(room_id)
        async with self._locks.get(room_id):
            player = room.require_player(player_id)
            player.is_ready = ready
            room.last_activity_monotonic = self._clock.monotonic()
            await self._rooms.save(room)
            await self._publish(
                DomainEvent(
                    event_type="ROOM_STATE",
                    room_id=room.id,
                    payload={"room": self.serialize_room(room)},
                ),
                None,
            )
            return room

    async def update_settings(
        self,
        room_id: str,
        host_player_id: str,
        *,
        mode: GameMode | None = None,
        map_id: str | None = None,
        round_count: int | None = None,
        round_duration_sec: int | None = None,
        movement_mode: MovementMode | None = None,
        auto_advance: bool | None = None,
    ) -> Room:
        room = await self._require_room(room_id)
        async with self._locks.get(room_id):
            room.require_host(host_player_id)
            if room.match is not None and room.match.status != MatchStatus.LOBBY:
                raise DomainError("Settings can only be updated in LOBBY.", code="INVALID_STATE")
            s = room.settings
            new_map_id = map_id if map_id is not None else s.map_id
            map_desc = await self._locations.get_map(new_map_id)
            if map_desc is None:
                raise InvalidGameSettingsError(f"Unknown map_id: {new_map_id}")

            candidate = GameSettings(
                mode=mode if mode is not None else s.mode,
                map_id=new_map_id,
                round_count=round_count if round_count is not None else s.round_count,
                round_duration_sec=(
                    round_duration_sec if round_duration_sec is not None else s.round_duration_sec
                ),
                movement_mode=movement_mode if movement_mode is not None else s.movement_mode,
                max_players=s.max_players,
                auto_advance=auto_advance if auto_advance is not None else s.auto_advance,
                results_duration_sec=s.results_duration_sec,
                score_scale_km=map_desc.default_scale_km,
                starting_health=s.starting_health,
                team_scoring_rule=s.team_scoring_rule,
                seed=s.seed,
            )
            candidate.validate()
            if candidate.mode != s.mode:
                room.teams.clear()
                if candidate.mode == GameMode.TEAM_DUELS:
                    room.teams = {
                        team_id: Team(id=team_id, name=name)
                        for team_id, name in (("alpha", "Team Alpha"), ("beta", "Team Beta"))
                    }
                for index, player in enumerate(room.players.values()):
                    player.team_id = ("alpha" if index % 2 == 0 else "beta") if room.teams else None
                    if player.team_id:
                        room.teams[player.team_id].member_ids.append(str(player.id))
            room.settings = candidate
            room.last_activity_monotonic = self._clock.monotonic()
            await self._rooms.save(room)
            await self._publish(
                DomainEvent(
                    event_type="ROOM_STATE",
                    room_id=room.id,
                    payload={"room": self.serialize_room(room)},
                ),
                None,
            )
            return room

    async def set_connection_state(self, room_id: str, player_id: str, connected: bool) -> None:
        room = await self._rooms.get_by_id(room_id)
        if room is None:
            return
        async with self._locks.get(room_id):
            player = room.players.get(player_id)
            if player is None:
                return
            player.connected = connected
            room.last_activity_monotonic = self._clock.monotonic()
            await self._rooms.save(room)
            await self._publish(
                DomainEvent(
                    event_type="ROOM_STATE",
                    room_id=room.id,
                    payload={"room": self.serialize_room(room)},
                ),
                None,
            )

    async def get_room(self, room_id: str, player_id: str) -> Room:
        room = await self._require_room(room_id)
        room.require_player(player_id)
        return room

    async def _require_room(self, room_id: str) -> Room:
        room = await self._rooms.get_by_id(room_id)
        if room is None:
            raise DomainError("Room not found.", code="ROOM_NOT_FOUND")
        return room

    @staticmethod
    def serialize_player(player: Player) -> dict[str, Any]:
        return {
            "id": str(player.id),
            "display_name": player.display_name,
            "is_host": player.is_host,
            "is_ready": player.is_ready,
            "connected": player.connected,
            "team_id": player.team_id,
            "health": player.health,
            "eliminated": player.eliminated,
            "total_score": player.total_score,
        }

    def serialize_room(self, room: Room, *, viewer_player_id: str | None = None) -> dict[str, Any]:
        match_summary: dict[str, Any] | None = None
        if room.match is not None:
            cur = room.match.current_round
            round_payload: dict[str, Any] | None = None
            if cur is not None:
                remaining_sec: float | None = None
                deadline_epoch_ms: int | None = None
                if cur.deadline_monotonic is not None and not cur.is_closed:
                    remaining_sec = max(0.0, cur.deadline_monotonic - self._clock.monotonic())
                    deadline_epoch_ms = self._clock.epoch_ms() + int(remaining_sec * 1000)

                round_payload = {
                    "round_id": str(cur.id),
                    "round_index": cur.index,
                    "pano_id": cur.resolved_pano_id,
                    "heading": cur.heading,
                    "pitch": cur.pitch,
                    "deadline_epoch_ms": deadline_epoch_ms,
                    "submitted_player_ids": [
                        pid for pid, guess in cur.guesses.items() if guess.is_final
                    ],
                    "is_closed": cur.is_closed,
                }
                if viewer_player_id is not None:
                    own_guess = cur.guesses.get(viewer_player_id)
                    round_payload["selected_guess"] = (
                        {"lat": own_guess.coordinates.lat, "lng": own_guess.coordinates.lng}
                        if own_guess is not None
                        else None
                    )
                if (
                    viewer_player_id == room.host_player_id
                    and room.match.status == MatchStatus.PREPARING_ROUND
                ):
                    round_payload["candidate_coords"] = {
                        "lat": cur.candidate_coords.lat,
                        "lng": cur.candidate_coords.lng,
                    }
                if (
                    room.match.status in (MatchStatus.ROUND_RESULTS, MatchStatus.MATCH_FINISHED)
                    and cur.result is not None
                ):
                    round_payload["result"] = self.serialize_round_result(cur.result)

            match_summary = {
                "match_id": str(room.match.id),
                "status": room.match.status.value,
                "current_round_index": room.match.current_round_index,
                "current_round": round_payload,
            }

        return {
            "id": room.id,
            "revision": room.revision,
            "code": str(room.code),
            "invite_token": room.invite_token,
            "host_player_id": room.host_player_id,
            "is_multiplayer": room.is_multiplayer,
            "settings": {
                "mode": room.settings.mode.value,
                "map_id": room.settings.map_id,
                "round_count": room.settings.round_count,
                "round_duration_sec": room.settings.round_duration_sec,
                "movement_mode": room.settings.movement_mode.value,
                "max_players": room.settings.max_players,
                "auto_advance": room.settings.auto_advance,
                "score_scale_km": room.settings.score_scale_km,
                "starting_health": room.settings.starting_health,
            },
            "players": [self.serialize_player(p) for p in room.players.values()],
            "teams": [
                {"id": t.id, "name": t.name, "health": t.health, "member_ids": t.member_ids}
                for t in room.teams.values()
            ],
            "match": match_summary,
        }

    @staticmethod
    def serialize_round_result(result: Any) -> dict[str, Any]:
        return {
            "round_id": str(result.round_id),
            "round_index": result.round_index,
            "actual_coords": {
                "lat": result.actual_coords.lat,
                "lng": result.actual_coords.lng,
            },
            "pano_id": result.pano_id,
            "outcomes": [
                {
                    "player_id": o.player_id,
                    "display_name": o.display_name,
                    "guess_coords": (
                        None
                        if o.guess_coords is None
                        else {"lat": o.guess_coords.lat, "lng": o.guess_coords.lng}
                    ),
                    "distance_meters": None if o.distance is None else round(o.distance.meters, 2),
                    "score": o.score.value,
                    "team_id": o.team_id,
                    "damage_taken": o.damage_taken,
                    "eliminated_this_round": o.eliminated_this_round,
                    "remaining_health": o.remaining_health,
                }
                for o in result.outcomes
            ],
        }
