"""Authoritative match engine, round timer lifecycle, and scoring use cases."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from app.application.dto import PrepareRoundCommand, SubmitGuessCommand
from app.application.ports import (
    Clock,
    LocationCandidateProvider,
    MatchRepository,
    RandomNumberGenerator,
    RoomRepository,
)
from app.application.use_cases.room_service import RoomLockManager, RoomUseCases
from app.domain.entities import Guess, Match, MatchResult, Room, Round
from app.domain.events import DomainEvent
from app.domain.exceptions import DomainError, InvalidStateTransitionError
from app.domain.services import GameRules, MatchStateMachine
from app.domain.value_objects import Coordinates, MatchId, MatchStatus, RoundId

MAX_PREP_RETRIES = 8
PREPARATION_TIMEOUT_SEC = 30


class MatchUseCases:
    """Orchestrates match progression, round preparation, guess submission, and timers."""

    def __init__(
        self,
        *,
        room_repo: RoomRepository,
        match_repo: MatchRepository,
        location_provider: LocationCandidateProvider,
        clock: Clock,
        rng: RandomNumberGenerator,
        lock_manager: RoomLockManager,
        publish_event: Callable[[DomainEvent, str | None], Any],
    ) -> None:
        self._rooms = room_repo
        self._matches = match_repo
        self._locations = location_provider
        self._clock = clock
        self._rng = rng
        self._locks = lock_manager
        self._publish = publish_event
        self._round_timers: dict[str, asyncio.Task[None]] = {}

    async def start_match(self, room_id: str, host_player_id: str) -> Room:
        room = await self._require_room(room_id)
        async with self._locks.get(room_id):
            room.require_host(host_player_id)
            if room.match is not None and room.match.status not in (
                MatchStatus.LOBBY,
                MatchStatus.MATCH_FINISHED,
                MatchStatus.ABANDONED,
                MatchStatus.CANCELLED,
            ):
                raise InvalidStateTransitionError("Match is already in progress.")

            GameRules.validate_match_start(room)
            for p in room.players.values():
                p.total_score = 0
                p.eliminated = False
                p.health = room.settings.starting_health
            for t in room.teams.values():
                t.health = room.settings.starting_health
            room.used_candidate_keys.clear()

            match = Match(
                id=MatchId(self._rng.token_hex(12)),
                settings=room.settings,
                status=MatchStateMachine.transition(MatchStatus.LOBBY, MatchStatus.PREPARING_ROUND),
                started_at_epoch_ms=self._clock.epoch_ms(),
            )
            room.match = match
            await self._begin_round_preparation(room)
            await self._rooms.save(room)
            await self._publish(
                DomainEvent(
                    event_type="MATCH_STARTED",
                    room_id=room.id,
                    payload={
                        "match_id": str(match.id),
                        "mode": room.settings.mode.value,
                        "round_count": room.settings.round_count,
                    },
                ),
                None,
            )
            await self._emit_preparing_event(room)
            return room

    async def prepare_round(self, cmd: PrepareRoundCommand) -> Room:
        room = await self._require_room(cmd.room_id)
        async with self._locks.get(cmd.room_id):
            room.require_host(cmd.player_id)
            match = self._require_match(room)
            if match.status != MatchStatus.PREPARING_ROUND or match.current_round is None:
                raise InvalidStateTransitionError(
                    "Match is not awaiting round panorama resolution."
                )

            rnd = match.current_round
            if cmd.round_id != str(rnd.id):
                raise InvalidStateTransitionError("Panorama resolution belongs to an older round.")
            rnd.attach_panorama(
                pano_id=cmd.pano_id,
                actual_coords=Coordinates(lat=cmd.actual_lat, lng=cmd.actual_lng),
                heading=cmd.heading,
                pitch=cmd.pitch,
            )
            match.status = MatchStateMachine.transition(match.status, MatchStatus.ROUND_ACTIVE)
            now_mono = self._clock.monotonic()
            rnd.started_at_monotonic = now_mono
            if room.settings.round_duration_sec > 0:
                rnd.deadline_monotonic = now_mono + float(room.settings.round_duration_sec)
                deadline_epoch_ms: int | None = (
                    self._clock.epoch_ms() + room.settings.round_duration_sec * 1000
                )
            else:
                rnd.deadline_monotonic = None
                deadline_epoch_ms = None

            await self._rooms.save(room)
            self._schedule_round_timer(room.id, str(rnd.id), room.settings.round_duration_sec)

            await self._publish(
                DomainEvent(
                    event_type="ROUND_STARTED",
                    room_id=room.id,
                    round_id=str(rnd.id),
                    payload={
                        "round_id": str(rnd.id),
                        "round_index": rnd.index,
                        "pano_id": rnd.resolved_pano_id,
                        "heading": rnd.heading,
                        "pitch": rnd.pitch,
                        "movement_mode": room.settings.movement_mode.value,
                        "duration_sec": room.settings.round_duration_sec,
                        "deadline_epoch_ms": deadline_epoch_ms,
                    },
                ),
                None,
            )
            return room

    async def retry_round_candidate(self, room_id: str, host_player_id: str) -> Room:
        room = await self._require_room(room_id)
        async with self._locks.get(room_id):
            room.require_host(host_player_id)
            match = self._require_match(room)
            if match.status != MatchStatus.PREPARING_ROUND or match.current_round is None:
                raise InvalidStateTransitionError("Match is not preparing a round.")

            rnd = match.current_round
            if rnd.prep_attempts >= MAX_PREP_RETRIES:
                match.status = MatchStateMachine.transition(match.status, MatchStatus.ABANDONED)
                await self._rooms.save(room)
                raise DomainError(
                    "Unable to find Street View coverage after maximum retries.",
                    code="ROUND_PREP_FAILED",
                )

            candidate = await self._locations.sample_candidate(
                room.settings.map_id,
                exclude_keys=room.used_candidate_keys,
                seed=room.settings.seed,
                round_index=rnd.index * 100 + rnd.prep_attempts,
            )
            room.used_candidate_keys.add(candidate.key)
            rnd.candidate_coords = candidate.to_coordinates()
            rnd.candidate_country_code = candidate.country_code
            rnd.prep_attempts += 1
            await self._rooms.save(room)
            await self._emit_preparing_event(room)
            return room

    async def submit_guess(self, cmd: SubmitGuessCommand) -> tuple[Room, bool]:
        room = await self._require_room(cmd.room_id)
        async with self._locks.get(cmd.room_id):
            player = room.require_player(cmd.player_id)
            match = self._require_match(room)
            if match.status != MatchStatus.ROUND_ACTIVE or match.current_round is None:
                raise InvalidStateTransitionError("Round is not active.")
            rnd = match.current_round

            if cmd.round_id != str(rnd.id):
                raise InvalidStateTransitionError("Guess belongs to an older round.")

            if (
                rnd.deadline_monotonic is not None
                and self._clock.monotonic() >= rnd.deadline_monotonic
            ):
                await self._finish_active_round_locked(room, reason="timeout")
                raise DomainError("Round timer has expired.", code="ROUND_CLOSED")

            guess = Guess(
                player_id=cmd.player_id,
                round_id=rnd.id,
                coordinates=Coordinates(lat=cmd.lat, lng=cmd.lng),
                submitted_at_monotonic=self._clock.monotonic(),
                is_final=cmd.is_final,
            )
            rnd.record_guess(guess, player_eliminated=player.eliminated)
            room.last_activity_monotonic = self._clock.monotonic()

            active_ids = {str(p.id) for p in room.active_players()}
            submitted_count = sum(
                1 for pid in active_ids if pid in rnd.guesses and rnd.guesses[pid].is_final
            )
            all_submitted = submitted_count >= len(active_ids)

            # Editable pins stay private and do not end a round early.
            if cmd.is_final:
                await self._publish(
                    DomainEvent(
                        event_type="GUESS_ACCEPTED",
                        room_id=room.id,
                        round_id=str(rnd.id),
                        payload={
                            "round_id": str(rnd.id),
                            "accepted_at_epoch_ms": self._clock.epoch_ms(),
                        },
                    ),
                    cmd.player_id,
                )
                await self._publish(
                    DomainEvent(
                        event_type="PLAYER_SUBMITTED",
                        room_id=room.id,
                        round_id=str(rnd.id),
                        payload={
                            "round_id": str(rnd.id),
                            "player_id": cmd.player_id,
                            "submitted_count": submitted_count,
                            "total_active": len(active_ids),
                        },
                    ),
                    None,
                )

            if all_submitted:
                await self._finish_active_round_locked(room, reason="all_submitted")
            else:
                await self._rooms.save(room)
            return room, all_submitted

    async def advance_round(self, room_id: str, host_player_id: str) -> Room:
        room = await self._require_room(room_id)
        async with self._locks.get(room_id):
            room.require_host(host_player_id)
            match = self._require_match(room)
            if match.status != MatchStatus.ROUND_RESULTS:
                raise InvalidStateTransitionError("Match is not in ROUND_RESULTS.")

            match.status = MatchStateMachine.transition(match.status, MatchStatus.PREPARING_ROUND)
            await self._begin_round_preparation(room)
            await self._rooms.save(room)
            await self._emit_preparing_event(room)
            return room

    async def cancel_match(self, room_id: str, host_player_id: str) -> Room:
        room = await self._require_room(room_id)
        async with self._locks.get(room_id):
            room.require_host(host_player_id)
            match = self._require_match(room)
            self._cancel_round_timer(room_id)
            match.status = MatchStateMachine.transition(match.status, MatchStatus.CANCELLED)
            await self._rooms.save(room)
            await self._publish(
                DomainEvent(
                    event_type="MATCH_FINISHED",
                    room_id=room.id,
                    payload={"cancelled": True},
                ),
                None,
            )
            return room

    async def shutdown(self) -> None:
        tasks = list(self._round_timers.values())
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        self._round_timers.clear()

    async def release_room(self, room_id: str) -> None:
        timer = self._round_timers.pop(room_id, None)
        if timer is not None and timer is not asyncio.current_task():
            timer.cancel()
            await asyncio.gather(timer, return_exceptions=True)

    async def _begin_round_preparation(self, room: Room) -> None:
        match = self._require_match(room)
        next_index = match.current_round.index + 1 if match.current_round else 0
        candidate = await self._locations.sample_candidate(
            room.settings.map_id,
            exclude_keys=room.used_candidate_keys,
            seed=room.settings.seed,
            round_index=next_index,
        )
        room.used_candidate_keys.add(candidate.key)
        rnd = Round(
            id=RoundId(self._rng.token_hex(12)),
            index=next_index,
            candidate_coords=candidate.to_coordinates(),
            candidate_country_code=candidate.country_code,
            prep_attempts=1,
        )
        if room.settings.mode.value == "PRACTICE":
            # Practice is untimed and unlimited; retain only the current round.
            match.rounds.clear()
        match.rounds.append(rnd)
        match.current_round_index = len(match.rounds) - 1
        room.last_activity_monotonic = self._clock.monotonic()
        self._schedule_preparation_timeout(room.id, str(rnd.id))

    def _schedule_preparation_timeout(self, room_id: str, round_id: str) -> None:
        self._cancel_round_timer(room_id)

        async def _expire_preparation() -> None:
            try:
                await asyncio.sleep(PREPARATION_TIMEOUT_SEC)
                room = await self._rooms.get_by_id(room_id)
                if room is None:
                    return
                async with self._locks.get(room_id):
                    match = room.match
                    if (
                        match is not None
                        and match.status == MatchStatus.PREPARING_ROUND
                        and match.current_round is not None
                        and str(match.current_round.id) == round_id
                    ):
                        match.status = MatchStateMachine.transition(
                            match.status, MatchStatus.ABANDONED
                        )
                        await self._rooms.save(room)
                        await self._publish(
                            DomainEvent(
                                event_type="ERROR",
                                room_id=room_id,
                                payload={
                                    "code": "ROUND_PREP_TIMEOUT",
                                    "message": "Panorama preparation timed out. Restart to retry.",
                                },
                            ),
                            None,
                        )
            finally:
                if self._round_timers.get(room_id) is asyncio.current_task():
                    self._round_timers.pop(room_id, None)

        self._round_timers[room_id] = asyncio.create_task(_expire_preparation())

    async def _emit_preparing_event(self, room: Room) -> None:
        match = self._require_match(room)
        rnd = match.current_round
        if rnd is None:
            return
        for pid in room.players:
            payload: dict[str, Any] = {
                "round_id": str(rnd.id),
                "round_index": rnd.index,
            }
            if pid == room.host_player_id:
                payload["candidate_coords"] = {
                    "lat": rnd.candidate_coords.lat,
                    "lng": rnd.candidate_coords.lng,
                }
                payload["attempt"] = rnd.prep_attempts
            await self._publish(
                DomainEvent(
                    event_type="ROUND_PREPARING",
                    room_id=room.id,
                    round_id=str(rnd.id),
                    payload=payload,
                ),
                pid,
            )

    def _schedule_round_timer(self, room_id: str, round_id: str, duration_sec: int) -> None:
        self._cancel_round_timer(room_id)
        if duration_sec <= 0:
            return

        async def _expire() -> None:
            try:
                await asyncio.sleep(duration_sec)
                room = await self._rooms.get_by_id(room_id)
                if room is None:
                    return
                async with self._locks.get(room_id):
                    if (
                        room.match is not None
                        and room.match.status == MatchStatus.ROUND_ACTIVE
                        and room.match.current_round is not None
                        and str(room.match.current_round.id) == round_id
                    ):
                        await self._finish_active_round_locked(room, reason="timeout")
            except asyncio.CancelledError:
                return
            finally:
                if self._round_timers.get(room_id) is asyncio.current_task():
                    self._round_timers.pop(room_id, None)

        self._round_timers[room_id] = asyncio.create_task(_expire())

    def _cancel_round_timer(self, room_id: str) -> None:
        existing = self._round_timers.pop(room_id, None)
        if existing is not None and existing is not asyncio.current_task() and not existing.done():
            existing.cancel()

    async def _finish_active_round_locked(self, room: Room, *, reason: str) -> None:
        match = self._require_match(room)
        rnd = match.current_round
        if rnd is None or match.status != MatchStatus.ROUND_ACTIVE:
            return

        self._cancel_round_timer(room.id)
        rnd.close()
        match.status = MatchStateMachine.transition(match.status, MatchStatus.ROUND_FINISHED)
        result = GameRules.evaluate_round(room, rnd)
        match.status = MatchStateMachine.transition(match.status, MatchStatus.ROUND_RESULTS)

        await self._publish(
            DomainEvent(
                event_type="ROUND_FINISHED",
                room_id=room.id,
                round_id=str(rnd.id),
                payload={"round_id": str(rnd.id), "reason": reason},
            ),
            None,
        )

        serialized_result = RoomUseCases.serialize_round_result(result)
        decided = GameRules.is_match_decided(room, len(match.rounds))
        await self._publish(
            DomainEvent(
                event_type="ROUND_RESULTS",
                room_id=room.id,
                round_id=str(rnd.id),
                payload={
                    "round_id": str(rnd.id),
                    "result": serialized_result,
                    "is_final_round": decided,
                    "players": [RoomUseCases.serialize_player(p) for p in room.players.values()],
                    "teams": [
                        {"id": t.id, "name": t.name, "health": t.health}
                        for t in room.teams.values()
                    ],
                },
            ),
            None,
        )

        if decided:
            match.status = MatchStateMachine.transition(match.status, MatchStatus.MATCH_FINISHED)
            match.finished_at_epoch_ms = self._clock.epoch_ms()
            match_result: MatchResult = GameRules.finalize_match(room, match.id, len(match.rounds))
            match.result = match_result
            await self._persist_match(room, match, match_result)
            await self._publish(
                DomainEvent(
                    event_type="MATCH_FINISHED",
                    room_id=room.id,
                    payload={
                        "match_id": str(match_result.match_id),
                        "winner_player_id": match_result.winner_player_id,
                        "winner_team_id": match_result.winner_team_id,
                        "rounds_played": match_result.rounds_played,
                        "standings": [
                            {
                                "rank": s.rank,
                                "player_id": s.player_id,
                                "display_name": s.display_name,
                                "total_score": s.total_score,
                                "team_id": s.team_id,
                                "remaining_health": s.remaining_health,
                                "eliminated": s.eliminated,
                            }
                            for s in match_result.standings
                        ],
                    },
                ),
                None,
            )

        await self._rooms.save(room)
        if not decided and room.settings.auto_advance:

            async def _advance_after_results() -> None:
                try:
                    await asyncio.sleep(room.settings.results_duration_sec)
                    if await self._rooms.get_by_id(room.id) is room:
                        await self.advance_round(room.id, room.host_player_id)
                finally:
                    if self._round_timers.get(room.id) is asyncio.current_task():
                        self._round_timers.pop(room.id, None)

            self._round_timers[room.id] = asyncio.create_task(_advance_after_results())

    async def _persist_match(self, room: Room, match: Match, result: MatchResult) -> None:
        started_iso = datetime.fromtimestamp(
            (match.started_at_epoch_ms or self._clock.epoch_ms()) / 1000.0, tz=UTC
        ).isoformat()
        finished_iso = datetime.fromtimestamp(
            (match.finished_at_epoch_ms or self._clock.epoch_ms()) / 1000.0, tz=UTC
        ).isoformat()
        round_rows: list[dict[str, Any]] = []
        for rnd in match.rounds:
            if rnd.result is None:
                continue
            for outcome in rnd.result.outcomes:
                guess = rnd.guesses.get(outcome.player_id)
                guess_ms = 0
                if guess is not None and rnd.started_at_monotonic is not None:
                    guess_ms = max(
                        0, int((guess.submitted_at_monotonic - rnd.started_at_monotonic) * 1000)
                    )
                round_rows.append(
                    {
                        "id": f"{match.id}_{rnd.index}_{outcome.player_id}",
                        "match_id": str(match.id),
                        "round_index": rnd.index,
                        "player_id": outcome.player_id,
                        "distance_meters": (
                            None if outcome.distance is None else outcome.distance.meters
                        ),
                        "score": outcome.score.value,
                        "guess_time_ms": guess_ms,
                    }
                )
        await self._matches.save_match_result(
            result=result,
            is_multiplayer=room.is_multiplayer,
            started_at_iso=started_iso,
            finished_at_iso=finished_iso,
            round_rows=round_rows,
        )

    async def _require_room(self, room_id: str) -> Room:
        room = await self._rooms.get_by_id(room_id)
        if room is None:
            raise DomainError("Room not found.", code="ROOM_NOT_FOUND")
        return room

    @staticmethod
    def _require_match(room: Room) -> Match:
        if room.match is None:
            raise DomainError("No match exists in this room.", code="MATCH_NOT_FOUND")
        return room.match
