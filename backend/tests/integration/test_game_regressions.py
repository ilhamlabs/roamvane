"""Regression coverage for authoritative deadlines, replay protection and authorization."""

import asyncio
from pathlib import Path

import pytest
from app.application.dto import (
    CreateRoomCommand,
    JoinRoomCommand,
    PrepareRoundCommand,
    SubmitGuessCommand,
)
from app.bootstrap import AppContainer, create_admin_app, create_public_app
from app.domain.entities import Room
from app.domain.exceptions import DuplicateGuessError, InvalidStateTransitionError
from app.domain.value_objects import GameMode, MatchStatus
from app.infrastructure.persistence.sqlite.identity_sessions import SqliteIdentitySessions
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect


async def prepared_room(container: AppContainer, *, rounds: int = 2) -> Room:
    host = await container.room_use_cases.create_session("Host")
    guest = await container.room_use_cases.create_session("Guest")
    room = await container.room_use_cases.create_room(
        CreateRoomCommand(
            host_player_id=str(host.player_id),
            host_display_name="Host",
            mode=GameMode.PRIVATE_CLASSIC,
            map_id="world",
            round_count=rounds,
        )
    )
    await container.room_use_cases.join_room(
        JoinRoomCommand(
            room_code=str(room.code),
            invite_token=room.invite_token,
            player_id=str(guest.player_id),
            display_name="Guest",
        )
    )
    await container.match_use_cases.start_match(room.id, str(host.player_id))
    await resolve(container, room)
    return room


async def resolve(container: AppContainer, room: Room) -> None:
    assert room.match and room.match.current_round
    await container.match_use_cases.prepare_round(
        PrepareRoundCommand(
            room_id=room.id,
            player_id=room.host_player_id,
            round_id=str(room.match.current_round.id),
            pano_id="synthetic-test",
            actual_lat=10,
            actual_lng=20,
        )
    )


async def test_concurrent_duplicate_and_stale_round_requests(container: AppContainer) -> None:
    room = await prepared_room(container)
    assert room.match and room.match.current_round
    old_round = str(room.match.current_round.id)
    command = SubmitGuessCommand(room.id, room.host_player_id, old_round, 10, 20)
    results = await asyncio.gather(
        container.match_use_cases.submit_guess(command),
        container.match_use_cases.submit_guess(command),
        return_exceptions=True,
    )
    assert sum(isinstance(result, DuplicateGuessError) for result in results) == 1
    guest_id = next(pid for pid in room.players if pid != room.host_player_id)
    await container.match_use_cases.submit_guess(
        SubmitGuessCommand(
            room.id,
            guest_id,
            old_round,
            11,
            21,
        )
    )
    await container.match_use_cases.advance_round(room.id, room.host_player_id)
    with pytest.raises(InvalidStateTransitionError):
        await container.match_use_cases.prepare_round(
            PrepareRoundCommand(
                room.id,
                room.host_player_id,
                old_round,
                "stale",
                10,
                20,
            )
        )
    await resolve(container, room)
    with pytest.raises(InvalidStateTransitionError):
        await container.match_use_cases.submit_guess(command)
    assert room.match.current_round.guesses == {}


async def test_timeout_task_finishes_and_persists_match(container: AppContainer) -> None:
    room = await prepared_room(container, rounds=1)
    assert room.match and room.match.current_round
    container.match_use_cases._schedule_round_timer(room.id, str(room.match.current_round.id), 1)
    timer = container.match_use_cases._round_timers[room.id]
    await asyncio.wait_for(timer, timeout=3)
    assert room.match.status == MatchStatus.MATCH_FINISHED
    result = await container.match_repo.get_match_result(str(room.match.id))
    assert result is not None
    assert room.id not in container.match_use_cases._round_timers


async def test_preparation_timeout_can_restart(
    container: AppContainer, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.application.use_cases.match_service.PREPARATION_TIMEOUT_SEC", 0.01)
    room = await prepared_room(container)
    assert room.match and room.match.current_round
    for pid in room.players:
        await container.match_use_cases.submit_guess(
            SubmitGuessCommand(
                room.id,
                pid,
                str(room.match.current_round.id),
                10,
                20,
            )
        )
    await container.match_use_cases.advance_round(room.id, room.host_player_id)
    await asyncio.wait_for(container.match_use_cases._round_timers[room.id], timeout=1)
    assert room.match.status == MatchStatus.ABANDONED
    await container.match_use_cases.start_match(room.id, room.host_player_id)
    assert room.match.status == MatchStatus.PREPARING_ROUND


async def test_usage_reservations_cannot_exceed_cutoff(container: AppContainer) -> None:
    await container.admin_use_cases.configure_maps(
        maps_api_key="AIzaSySyntheticTestKey1234567890",
        demo_mode=False,
        dynamic_maps_monthly_cap=100,
        cutoff_threshold_pct=90,
    )
    reservations = await asyncio.gather(
        *(container.admin_use_cases.reserve_usage(sku="dynamic_maps", count=10) for _ in range(20))
    )
    assert sum(bool(r["allowed"]) for r in reservations) == 9
    assert (await container.admin_use_cases.get_usage_snapshot()).monthly_maps_loads == 90


def test_host_origin_and_admin_csrf_guards(container: AppContainer) -> None:
    public = TestClient(create_public_app(container))
    assert public.get("/api/v1/health", headers={"Host": "attacker.example"}).status_code == 403
    assert (
        public.post(
            "/api/v1/sessions",
            json={},
            headers={
                "Origin": "http://testserver:4444",
            },
        ).status_code
        == 403
    )
    admin = TestClient(create_admin_app(container))
    assert (
        admin.post(
            "/api/v1/admin/auth/session",
            json={
                "admin_token": container.admin_token,
            },
        ).status_code
        == 403
    )
    authenticated = admin.post(
        "/api/v1/admin/auth/session",
        json={
            "admin_token": container.admin_token,
        },
        headers={"X-Roamvane-Request": "1"},
    )
    assert authenticated.status_code == 200
    assert (
        admin.put(
            "/api/v1/admin/maps/configuration",
            json={
                "demo_mode": True,
            },
        ).status_code
        == 403
    )
    assert (
        admin.get(
            "/api/v1/admin/configuration",
            headers={
                "Origin": "http://testserver:4444",
            },
        ).status_code
        == 403
    )
    assert (
        TestClient(create_admin_app(container))
        .get(
            "/api/v1/admin/health",
            headers={"Host": "[::1]:3001"},
        )
        .status_code
        == 200
    )


def test_websocket_rejects_cross_origin_and_invalid_payloads(container: AppContainer) -> None:
    client = TestClient(create_public_app(container))
    session = client.post("/api/v1/sessions", json={"display_name": "Host"}).json()
    room = client.post(
        "/api/v1/rooms",
        json={},
        headers={
            "Authorization": f"Bearer {session['session_token']}",
        },
    ).json()["room"]
    url = f"/ws/v1/rooms/{room['id']}?token={session['session_token']}"
    with (
        pytest.raises(WebSocketDisconnect) as denied,
        client.websocket_connect(
            url,
            headers={"Origin": "http://testserver:9999"},
        ),
    ):
        pytest.fail("Cross-origin connection accepted")
    assert denied.value.code == 4403
    with client.websocket_connect(url) as ws:
        assert ws.receive_json()["type"] == "ROOM_STATE"
        assert ws.receive_json()["type"] == "ROOM_STATE"
        ws.send_json({"type": "SUBMIT_GUESS", "seq": 1, "payload": {"lat": "bad"}})
        assert ws.receive_json()["payload"]["code"] == "INVALID_SCHEMA"
        ws.send_json({"type": "PLAYER_READY", "seq": 2, "payload": {"ready": False}})
        assert ws.receive_json()["payload"]["room"]["players"][0]["is_ready"] is False
        ws.send_json({"type": "PLAYER_READY", "seq": 2, "payload": {"ready": True}})
        ws.send_json({"type": "REQUEST_STATE_SYNC", "seq": 3})
        assert ws.receive_json()["payload"]["room"]["players"][0]["is_ready"] is False


async def test_backup_restore_and_transaction_rollback(
    container: AppContainer, tmp_path: Path
) -> None:
    backup = await container.db.create_backup_file(tmp_path / "snapshot.sqlite")
    await container.admin_use_cases.configure_maps(demo_mode=False)
    await container.db.restore_from_file(backup)
    container.config_repo.invalidate_cache()
    assert (await container.admin_use_cases.get_configuration()).demo_mode is True
    with pytest.raises(RuntimeError):
        async with container.db.transaction() as conn:
            await conn.execute(
                "INSERT INTO players VALUES (?, ?, ?, ?)", ("rolled-back", "Test", "now", "now")
            )
            raise RuntimeError("Simulated write failure")
    async with container.db.connection.execute(
        "SELECT id FROM players WHERE id = ?", ("rolled-back",)
    ) as cur:
        assert await cur.fetchone() is None


async def test_player_identity_survives_repository_restart_without_plaintext_credentials(
    container: AppContainer,
) -> None:
    session = await container.room_use_cases.create_session("Returning explorer")
    restarted = SqliteIdentitySessions(container.db)
    restored = await restarted.get_by_token(session.session_token)
    assert restored and restored.player_id == session.player_id
    assert await restarted.get_by_reconnect_token(session.reconnect_token) is None
    async with container.db.connection.execute("SELECT * FROM player_credentials") as cur:
        rows = [dict(row) for row in await cur.fetchall()]
    assert session.session_token not in str(rows)
    assert session.reconnect_token not in str(rows)
