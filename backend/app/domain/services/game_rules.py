"""Mode-specific game rules and round resolution orchestration."""

from __future__ import annotations

from app.domain.entities import (
    GameSettings,
    MatchResult,
    Player,
    PlayerRoundOutcome,
    Room,
    Round,
    RoundResult,
)
from app.domain.exceptions import InvalidGameSettingsError
from app.domain.services.distance import DistanceCalculator
from app.domain.services.duel_damage import DuelDamageCalculator
from app.domain.services.ranking import RankingService
from app.domain.services.scoring import ScoringService
from app.domain.value_objects import Distance, GameMode, MatchId, Score


class GameRules:
    """Evaluates start preconditions, round outcomes, eliminations, and match completion."""

    @staticmethod
    def validate_match_start(room: Room) -> None:
        settings: GameSettings = room.settings
        settings.validate()
        player_count = len(room.players)

        if settings.mode == GameMode.DUELS and player_count != 2:
            raise InvalidGameSettingsError("Duels requires exactly 2 players in the room.")
        if settings.mode == GameMode.TEAM_DUELS:
            team_ids = {p.team_id for p in room.players.values() if p.team_id}
            if len(team_ids) != 2 or any(p.team_id is None for p in room.players.values()):
                raise InvalidGameSettingsError(
                    "Team Duels requires all players to be assigned to 2 teams."
                )
        if settings.mode == GameMode.BATTLE_ROYALE and player_count < 2:
            raise InvalidGameSettingsError("Battle Royale requires at least 2 players.")
        if settings.mode == GameMode.PRIVATE_CLASSIC and player_count < 1:
            raise InvalidGameSettingsError("Private Classic requires at least 1 player.")

    @staticmethod
    def evaluate_round(room: Room, round_obj: Round) -> RoundResult:
        if round_obj.actual_coords is None or round_obj.resolved_pano_id is None:
            raise InvalidGameSettingsError("Round cannot be evaluated without a resolved panorama.")

        settings = room.settings
        actual = round_obj.actual_coords
        raw_entries: list[tuple[Player, Distance | None, int]] = []

        for player in room.players.values():
            if player.eliminated:
                continue
            guess = round_obj.guesses.get(str(player.id))
            if guess is None:
                raw_entries.append((player, None, 0))
            else:
                distance = DistanceCalculator.haversine(actual, guess.coordinates)
                score = ScoringService.calculate_round_score(
                    distance, scale_km=settings.score_scale_km
                )
                player.total_score += score.value
                raw_entries.append((player, distance, score.value))

        damage_by_player: dict[str, int] = {str(p.id): 0 for p, _, _ in raw_entries}
        eliminated_this_round: set[str] = set()

        if settings.mode == GameMode.DUELS and len(raw_entries) == 2:
            (p1, _, s1), (p2, _, s2) = raw_entries
            d1, d2 = DuelDamageCalculator.compute_damage(s1, s2, round_index=round_obj.index)
            p1.health = max(0, p1.health - d1)
            p2.health = max(0, p2.health - d2)
            damage_by_player[str(p1.id)] = d1
            damage_by_player[str(p2.id)] = d2
            if p1.health == 0:
                p1.eliminated = True
                eliminated_this_round.add(str(p1.id))
            if p2.health == 0:
                p2.eliminated = True
                eliminated_this_round.add(str(p2.id))

        elif settings.mode == GameMode.TEAM_DUELS and len(room.teams) == 2:
            team_list = list(room.teams.values())
            t_a, t_b = team_list[0], team_list[1]
            scores_a = [s for p, _, s in raw_entries if p.team_id == t_a.id]
            scores_b = [s for p, _, s in raw_entries if p.team_id == t_b.id]
            agg_a = DuelDamageCalculator.aggregate_team_score(scores_a, settings.team_scoring_rule)
            agg_b = DuelDamageCalculator.aggregate_team_score(scores_b, settings.team_scoring_rule)
            d_a, d_b = DuelDamageCalculator.compute_damage(
                agg_a, agg_b, round_index=round_obj.index
            )
            t_a.health = max(0, t_a.health - d_a)
            t_b.health = max(0, t_b.health - d_b)
            for p, _, _ in raw_entries:
                if p.team_id == t_a.id:
                    p.health = t_a.health
                    damage_by_player[str(p.id)] = d_a
                    if t_a.health == 0:
                        p.eliminated = True
                        eliminated_this_round.add(str(p.id))
                elif p.team_id == t_b.id:
                    p.health = t_b.health
                    damage_by_player[str(p.id)] = d_b
                    if t_b.health == 0:
                        p.eliminated = True
                        eliminated_this_round.add(str(p.id))

        elif settings.mode == GameMode.BATTLE_ROYALE and len(raw_entries) > 1:
            # Eliminate the furthest guess (or non-guessers first)
            def worst_key(entry: tuple[Player, Distance | None, int]) -> tuple[int, float, int]:
                _player, dist_obj, score_val = entry
                if dist_obj is None:
                    return (1, float("inf"), -score_val)
                return (0, dist_obj.meters, -score_val)

            worst_player, _, _ = max(raw_entries, key=worst_key)
            worst_player.eliminated = True
            eliminated_this_round.add(str(worst_player.id))

        outcomes: list[PlayerRoundOutcome] = []
        for player, dist_obj, score_val in raw_entries:
            guess = round_obj.guesses.get(str(player.id))
            outcomes.append(
                PlayerRoundOutcome(
                    player_id=str(player.id),
                    display_name=player.display_name,
                    guess_coords=None if guess is None else guess.coordinates,
                    distance=dist_obj,
                    score=Score(value=score_val),
                    team_id=player.team_id,
                    damage_taken=damage_by_player[str(player.id)],
                    eliminated_this_round=str(player.id) in eliminated_this_round,
                    remaining_health=(
                        player.health
                        if settings.mode in (GameMode.DUELS, GameMode.TEAM_DUELS)
                        else None
                    ),
                )
            )

        outcomes.sort(
            key=lambda o: (o.score.value, -(o.distance.meters if o.distance else 1e12)),
            reverse=True,
        )
        result = RoundResult(
            round_id=round_obj.id,
            round_index=round_obj.index,
            actual_coords=actual,
            pano_id=round_obj.resolved_pano_id,
            outcomes=outcomes,
        )
        round_obj.result = result
        return result

    @staticmethod
    def is_match_decided(room: Room, rounds_completed: int) -> bool:
        mode = room.settings.mode
        if mode == GameMode.PRACTICE:
            return False
        if mode in (GameMode.DUELS, GameMode.TEAM_DUELS, GameMode.BATTLE_ROYALE):
            alive = room.active_players()
            if mode == GameMode.TEAM_DUELS:
                alive_teams = {p.team_id for p in alive if p.team_id}
                return len(alive_teams) <= 1
            return len(alive) <= 1
        return rounds_completed >= room.settings.round_count

    @staticmethod
    def finalize_match(room: Room, match_id: MatchId, rounds_played: int) -> MatchResult:
        standings = RankingService.compute_standings(
            list(room.players.values()), mode=room.settings.mode
        )
        winner_player_id = standings[0].player_id if standings else None
        winner_team_id = standings[0].team_id if standings else None
        return MatchResult(
            match_id=match_id,
            mode=room.settings.mode,
            map_id=room.settings.map_id,
            movement_mode=room.settings.movement_mode,
            rounds_played=rounds_played,
            winner_player_id=winner_player_id,
            winner_team_id=winner_team_id,
            standings=standings,
        )
