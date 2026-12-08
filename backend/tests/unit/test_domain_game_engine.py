"""Unit tests for match state machine, invariants, duels, and battle royale."""

from __future__ import annotations

import pytest
from app.domain.entities import GameSettings, Guess, Player, Room, Round, Team
from app.domain.exceptions import (
    DuplicateGuessError,
    InvalidGameSettingsError,
    InvalidStateTransitionError,
    PlayerEliminatedError,
    RoomFullError,
    RoundClosedError,
    UnauthorizedHostActionError,
)
from app.domain.services import DuelDamageCalculator, GameRules, MatchStateMachine
from app.domain.value_objects import (
    Coordinates,
    GameMode,
    MatchId,
    MatchStatus,
    PlayerId,
    RoomCode,
    RoundId,
)


def _make_room(mode: GameMode = GameMode.PRIVATE_CLASSIC) -> Room:
    host = Player(id=PlayerId("p1"), display_name="Host", is_host=True)
    guest = Player(id=PlayerId("p2"), display_name="Guest", is_host=False)
    room = Room(
        id="room-1",
        code=RoomCode("ABC234"),
        invite_token="secret-token",
        host_player_id="p1",
        settings=GameSettings(mode=mode, round_count=5, round_duration_sec=60),
        created_at_monotonic=10.0,
        last_activity_monotonic=10.0,
        players={"p1": host, "p2": guest},
    )
    return room


def test_state_machine_valid_and_invalid_transitions() -> None:
    s = MatchStateMachine.transition(MatchStatus.LOBBY, MatchStatus.PREPARING_ROUND)
    s = MatchStateMachine.transition(s, MatchStatus.COUNTDOWN)
    s = MatchStateMachine.transition(s, MatchStatus.ROUND_ACTIVE)
    s = MatchStateMachine.transition(s, MatchStatus.ROUND_FINISHED)
    s = MatchStateMachine.transition(s, MatchStatus.ROUND_RESULTS)
    s = MatchStateMachine.transition(s, MatchStatus.MATCH_FINISHED)
    assert s == MatchStatus.MATCH_FINISHED

    with pytest.raises(InvalidStateTransitionError):
        MatchStateMachine.transition(MatchStatus.LOBBY, MatchStatus.ROUND_ACTIVE)
    with pytest.raises(InvalidStateTransitionError):
        MatchStateMachine.transition(MatchStatus.MATCH_FINISHED, MatchStatus.LOBBY)


def test_round_guess_invariants() -> None:
    rnd = Round(id=RoundId("r1"), index=0, candidate_coords=Coordinates(48.85, 2.35))
    rnd.attach_panorama(pano_id="pano-123", actual_coords=Coordinates(48.8566, 2.3522))

    g1 = Guess(
        player_id="p1",
        round_id=rnd.id,
        coordinates=Coordinates(48.8566, 2.3522),
        submitted_at_monotonic=20.0,
    )
    rnd.record_guess(g1)

    with pytest.raises(DuplicateGuessError):
        rnd.record_guess(g1)

    with pytest.raises(PlayerEliminatedError):
        rnd.record_guess(
            Guess("p2", rnd.id, Coordinates(0.0, 0.0), 21.0),
            player_eliminated=True,
        )

    rnd.is_closed = True
    with pytest.raises(RoundClosedError):
        rnd.record_guess(Guess("p2", rnd.id, Coordinates(0.0, 0.0), 22.0))


def test_room_host_and_capacity_invariants() -> None:
    room = _make_room()
    room.settings.max_players = 2
    with pytest.raises(RoomFullError):
        room.add_player(Player(id=PlayerId("p3"), display_name="Third"))

    with pytest.raises(UnauthorizedHostActionError):
        room.require_host("p2")
    assert room.require_host("p1").display_name == "Host"


def test_selected_pins_can_move_until_they_are_locked_or_the_round_closes() -> None:
    rnd = Round(id=RoundId("r1"), index=0, candidate_coords=Coordinates(0, 0))
    rnd.record_guess(Guess("p1", rnd.id, Coordinates(10, 20), 1.0, is_final=False))
    rnd.record_guess(Guess("p1", rnd.id, Coordinates(30, 40), 2.0, is_final=False))
    assert rnd.guesses["p1"].coordinates == Coordinates(30, 40)
    rnd.record_guess(Guess("p1", rnd.id, Coordinates(50, 60), 3.0))
    with pytest.raises(DuplicateGuessError):
        rnd.record_guess(Guess("p1", rnd.id, Coordinates(0, 0), 4.0, is_final=False))
    rnd.record_guess(Guess("p2", rnd.id, Coordinates(70, 80), 5.0, is_final=False))
    rnd.close()
    assert rnd.is_closed
    assert all(guess.is_final for guess in rnd.guesses.values())
    assert rnd.guesses["p2"].coordinates == Coordinates(70, 80)
    with pytest.raises(RoundClosedError):
        rnd.record_guess(Guess("p2", rnd.id, Coordinates(0, 0), 6.0, is_final=False))


def test_settings_validation_rejects_untimed_outside_practice() -> None:
    bad = GameSettings(mode=GameMode.CLASSIC, round_duration_sec=0)
    with pytest.raises(InvalidGameSettingsError):
        bad.validate()
    good = GameSettings(mode=GameMode.PRACTICE, round_duration_sec=0)
    good.validate()


def test_duels_damage_and_knockout() -> None:
    room = _make_room(mode=GameMode.DUELS)
    rnd = Round(id=RoundId("r1"), index=5, candidate_coords=Coordinates(0.0, 0.0))
    rnd.attach_panorama(pano_id="pano-duel", actual_coords=Coordinates(40.0, -74.0))
    rnd.record_guess(Guess("p1", rnd.id, Coordinates(40.0, -74.0), 10.0))
    rnd.record_guess(Guess("p2", rnd.id, Coordinates(-33.8, 151.2), 11.0))

    assert DuelDamageCalculator.round_multiplier(5) == 1.5
    result = GameRules.evaluate_round(room, rnd)
    assert len(result.outcomes) == 2
    assert room.players["p1"].health == 6000
    assert room.players["p2"].health == 0
    assert room.players["p2"].eliminated is True
    assert GameRules.is_match_decided(room, 1) is True
    match_res = GameRules.finalize_match(room, MatchId("m1"), 1)
    assert match_res.winner_player_id == "p1"


def test_battle_royale_eliminates_furthest() -> None:
    room = _make_room(mode=GameMode.BATTLE_ROYALE)
    room.add_player(Player(id=PlayerId("p3"), display_name="Third"))
    rnd = Round(id=RoundId("r1"), index=0, candidate_coords=Coordinates(0.0, 0.0))
    rnd.attach_panorama(pano_id="pano-br", actual_coords=Coordinates(51.5, -0.1))
    rnd.record_guess(Guess("p1", rnd.id, Coordinates(51.5, -0.1), 10.0))
    rnd.record_guess(Guess("p2", rnd.id, Coordinates(48.8, 2.3), 11.0))
    rnd.record_guess(Guess("p3", rnd.id, Coordinates(-33.8, 151.2), 12.0))

    GameRules.evaluate_round(room, rnd)
    assert room.players["p3"].eliminated is True
    assert room.players["p1"].eliminated is False
    assert GameRules.is_match_decided(room, 1) is False


def test_team_duels_shared_health() -> None:
    room = _make_room(mode=GameMode.TEAM_DUELS)
    room.teams = {
        "alpha": Team(id="alpha", name="Alpha", health=6000, member_ids=["p1"]),
        "beta": Team(id="beta", name="Beta", health=6000, member_ids=["p2"]),
    }
    room.players["p1"].team_id = "alpha"
    room.players["p2"].team_id = "beta"
    GameRules.validate_match_start(room)

    rnd = Round(id=RoundId("r1"), index=0, candidate_coords=Coordinates(0.0, 0.0))
    rnd.attach_panorama(pano_id="pano-td", actual_coords=Coordinates(35.6, 139.7))
    rnd.record_guess(Guess("p1", rnd.id, Coordinates(35.6, 139.7), 10.0))
    rnd.record_guess(Guess("p2", rnd.id, Coordinates(35.6, 139.7), 10.0))
    GameRules.evaluate_round(room, rnd)
    assert room.teams["alpha"].health == 6000
    assert room.teams["beta"].health == 6000
