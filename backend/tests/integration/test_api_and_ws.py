"""Integration tests for SQLite, REST isolation, WebSockets, reconnection, and tunneling."""

from __future__ import annotations

import json

from app.bootstrap import AppContainer, create_admin_app, create_public_app
from app.infrastructure.tunneling.tunnl_gg import parse_tunnl_json_line
from fastapi.testclient import TestClient


def _round_id(client: TestClient, room_id: str, headers: dict[str, str]) -> str:
    return str(
        client.get(f"/api/v1/rooms/{room_id}", headers=headers).json()["room"]["match"][
            "current_round"
        ]["round_id"]
    )


def test_public_and_admin_listener_isolation(container: AppContainer) -> None:
    public_client = TestClient(create_public_app(container))
    admin_client = TestClient(create_admin_app(container))

    # Admin routes must NOT exist on public gameplay listener
    res_pub = public_client.get("/api/v1/admin/configuration")
    assert res_pub.status_code == 404

    # Admin routes require admin token on admin listener
    res_unauth = admin_client.get("/api/v1/admin/configuration")
    assert res_unauth.status_code == 401

    res_auth = admin_client.get(
        "/api/v1/admin/configuration",
        headers={"X-Admin-Token": container.admin_token},
    )
    assert res_auth.status_code == 200
    assert res_auth.json()["demo_mode"] is True


def test_admin_key_masking_usage_caps_and_tunnel(container: AppContainer) -> None:
    admin_client = TestClient(create_admin_app(container))
    public_client = TestClient(create_public_app(container))
    headers = {"X-Admin-Token": container.admin_token}

    # Configure fake key and strict cap for testing
    res = admin_client.put(
        "/api/v1/admin/maps/configuration",
        headers=headers,
        json={
            "maps_api_key": "AIzaSyDemoTestKey1234567890ABCDEF",
            "demo_mode": False,
            "street_view_monthly_cap": 100,
            "warning_threshold_pct": 80,
            "cutoff_threshold_pct": 90,
            "setup_completed": True,
        },
    )
    assert res.status_code == 200
    assert res.json()["masked_api_key"] == "AIzaSy...CDEF"
    assert "AIzaSyDemoTestKey" not in res.text

    # Test atomic usage reservation up to cutoff (90)
    sess = public_client.post("/api/v1/sessions", json={"display_name": "Tester"}).json()
    p_headers = {"Authorization": f"Bearer {sess['session_token']}"}
    ok = public_client.post(
        "/api/v1/usage/reserve", headers=p_headers, json={"sku": "dynamic_street_view", "count": 10}
    )
    assert ok.status_code == 200
    assert ok.json()["allowed"] is True

    # Start and stop fake tunnel with explicit approval
    denied = admin_client.post(
        "/api/v1/admin/tunnel/start", headers=headers, json={"host_approved": False}
    )
    assert denied.status_code == 400

    started = admin_client.post(
        "/api/v1/admin/tunnel/start", headers=headers, json={"host_approved": True}
    )
    assert started.status_code == 200
    assert started.json()["tunnel"]["public_url"] == "https://roamvane-test.tunnl.gg"

    stopped = admin_client.post("/api/v1/admin/tunnel/stop", headers=headers)
    assert stopped.status_code == 200
    assert stopped.json()["tunnel"]["state"] == "STOPPED"


def test_tunnl_json_line_parser() -> None:
    line = (
        '{"event":"tunnel","url":"https://brave-fox-7c41e09b.tunnl.gg",'
        '"subdomain":"brave-fox-7c41e09b","stable":true,"idle_timeout_seconds":7200}'
    )
    parsed = parse_tunnl_json_line(line)
    assert parsed is not None
    assert parsed["event"] == "tunnel"
    assert parsed["url"] == "https://brave-fox-7c41e09b.tunnl.gg"


def test_full_single_player_match_and_no_google_coords_persisted(container: AppContainer) -> None:
    public_client = TestClient(create_public_app(container))
    sess = public_client.post("/api/v1/sessions", json={"display_name": "SoloExplorer"}).json()
    headers = {"Authorization": f"Bearer {sess['session_token']}"}

    room_res = public_client.post(
        "/api/v1/rooms",
        headers=headers,
        json={
            "mode": "CLASSIC",
            "map_id": "world",
            "round_count": 2,
            "round_duration_sec": 60,
            "movement_mode": "MOVING",
            "is_multiplayer": False,
        },
    ).json()
    room_id = room_res["room"]["id"]

    start = public_client.post(f"/api/v1/rooms/{room_id}/start", headers=headers).json()
    assert start["room"]["match"]["status"] == "PREPARING_ROUND"

    for rnd_idx in range(2):
        prep = public_client.post(
            f"/api/v1/rooms/{room_id}/rounds/prepare",
            headers=headers,
            json={
                "round_id": _round_id(public_client, room_id, headers),
                "pano_id": f"demo_pano_{rnd_idx}",
                "actual_lat": 48.8566,
                "actual_lng": 2.3522,
                "heading": 90.0,
                "pitch": 0.0,
            },
        )
        assert prep.status_code == 200
        assert prep.json()["room"]["match"]["status"] == "ROUND_ACTIVE"

        # Pin placement alone must remain editable, including for a solo player.
        selected = public_client.post(
            f"/api/v1/rooms/{room_id}/rounds/guess",
            headers=headers,
            json={
                "round_id": _round_id(public_client, room_id, headers),
                "lat": 48.8566,
                "lng": 2.3522,
                "is_final": False,
            },
        )
        assert selected.status_code == 200
        assert selected.json()["round_completed"] is False
        assert selected.json()["room"]["match"]["status"] == "ROUND_ACTIVE"
        assert selected.json()["room"]["match"]["current_round"]["submitted_player_ids"] == []

        guess = public_client.post(
            f"/api/v1/rooms/{room_id}/rounds/guess",
            headers=headers,
            json={
                "round_id": _round_id(public_client, room_id, headers),
                "lat": 48.8566,
                "lng": 2.3522,
            },
        )
        assert guess.status_code == 200
        assert guess.json()["round_completed"] is True

        # Duplicate guess rejected
        dup = public_client.post(
            f"/api/v1/rooms/{room_id}/rounds/guess",
            headers=headers,
            json={"round_id": _round_id(public_client, room_id, headers), "lat": 0.0, "lng": 0.0},
        )
        assert dup.status_code == 409

        if rnd_idx == 0:
            nxt = public_client.post(f"/api/v1/rooms/{room_id}/rounds/next", headers=headers)
            assert nxt.status_code == 200

    stats = public_client.get("/api/v1/players/me/statistics", headers=headers).json()
    assert stats["summary"]["matches_played"] == 1
    assert stats["summary"]["best_match_score"] == 10000
    assert len(stats["recent_matches"]) == 1

    # Verify export never contains pano_id or actual_coords
    admin_client = TestClient(create_admin_app(container))
    exported = admin_client.get(
        "/api/v1/admin/export", headers={"X-Admin-Token": container.admin_token}
    ).json()
    exported_text = json.dumps(exported)
    assert "demo_pano_0" not in exported_text
    assert "48.8566" not in exported_text


def test_multiplayer_websocket_sync_and_reconnect(container: AppContainer) -> None:
    public_client = TestClient(create_public_app(container))

    host_sess = public_client.post("/api/v1/sessions", json={"display_name": "HostPlayer"}).json()
    host_headers = {"Authorization": f"Bearer {host_sess['session_token']}"}
    created = public_client.post(
        "/api/v1/rooms",
        headers=host_headers,
        json={
            "mode": "PRIVATE_CLASSIC",
            "map_id": "world",
            "round_count": 1,
            "round_duration_sec": 60,
            "is_multiplayer": True,
        },
    ).json()
    room_id = created["room"]["id"]
    room_code = created["room"]["code"]
    invite_token = created["invite_token"]

    guest_joined = public_client.post(
        f"/api/v1/rooms/{room_code}/join",
        json={"invite_token": invite_token, "display_name": "GuestPlayer"},
    ).json()
    guest_token = guest_joined["session_token"]
    guest_reconnect = guest_joined["reconnect_token"]

    with (
        public_client.websocket_connect(
            f"/ws/v1/rooms/{room_id}?token={host_sess['session_token']}"
        ) as ws_host,
        public_client.websocket_connect(f"/ws/v1/rooms/{room_id}?token={guest_token}") as ws_guest,
    ):
        host_state = ws_host.receive_json()
        guest_state = ws_guest.receive_json()
        assert host_state["type"] == "ROOM_STATE"
        assert guest_state["type"] == "ROOM_STATE"

        # Host starts match over WS
        ws_host.send_json({"v": 1, "type": "START_MATCH", "seq": 1, "payload": {}})

        # Host gets ROUND_PREPARING with candidate_coords; guest does NOT get candidate_coords
        host_prep_msg = None
        for _ in range(5):
            msg = ws_host.receive_json()
            if msg["type"] == "ROUND_PREPARING":
                host_prep_msg = msg
                break
        assert host_prep_msg is not None
        assert "candidate_coords" in host_prep_msg["payload"]

        guest_prep_msg = None
        for _ in range(5):
            msg = ws_guest.receive_json()
            if msg["type"] == "ROUND_PREPARING":
                guest_prep_msg = msg
                break
        assert guest_prep_msg is not None
        assert "candidate_coords" not in guest_prep_msg["payload"]

        # Host resolves pano
        prep_res = public_client.post(
            f"/api/v1/rooms/{room_id}/rounds/prepare",
            headers=host_headers,
            json={
                "round_id": _round_id(public_client, room_id, host_headers),
                "pano_id": "shared_pano_42",
                "actual_lat": 35.6762,
                "actual_lng": 139.6503,
            },
        )
        assert prep_res.status_code == 200

        host_started = ws_host.receive_json()
        guest_started = ws_guest.receive_json()
        assert host_started["type"] == "ROUND_STARTED"
        assert guest_started["type"] == "ROUND_STARTED"
        assert host_started["payload"]["pano_id"] == "shared_pano_42"
        assert guest_started["payload"]["pano_id"] == "shared_pano_42"
        assert "actual_coords" not in guest_started["payload"]

        # A selected pin is editable and private until the timer closes the round.
        ws_guest.send_json(
            {
                "type": "SUBMIT_GUESS",
                "round_id": host_prep_msg["round_id"],
                "seq": 1,
                "payload": {"lat": 34.6937, "lng": 135.5023, "is_final": False},
            }
        )
        ws_guest.send_json({"type": "REQUEST_STATE_SYNC", "seq": 2})
        selected = ws_guest.receive_json()["payload"]["room"]["match"]["current_round"]
        assert selected["selected_guess"] == {"lat": 34.6937, "lng": 135.5023}
        assert selected["submitted_player_ids"] == []

        # Host submits guess
        ws_host.send_json(
            {
                "v": 1,
                "type": "SUBMIT_GUESS",
                "round_id": host_prep_msg["round_id"],
                "seq": 2,
                "payload": {"lat": 35.6762, "lng": 139.6503},
            }
        )
        # Guest disconnects and reconnects via reconnect_token
    with public_client.websocket_connect(
        f"/ws/v1/rooms/{room_id}?reconnect_token={guest_reconnect}"
    ) as ws_guest_reconnected:
        resync = ws_guest_reconnected.receive_json()
        assert resync["type"] == "ROOM_STATE"
        assert resync["payload"]["room"]["match"]["status"] == "ROUND_ACTIVE"
        assert resync["payload"]["room"]["match"]["current_round"]["selected_guess"] == {
            "lat": 34.6937,
            "lng": 135.5023,
        }
        ws_guest_reconnected.send_json(
            {
                "v": 1,
                "type": "SUBMIT_GUESS",
                "round_id": host_prep_msg["round_id"],
                "seq": 3,
                "payload": {"lat": 34.6937, "lng": 135.5023},
            }
        )
        seen_types = {ws_guest_reconnected.receive_json()["type"] for _ in range(6)}
        assert "ROUND_RESULTS" in seen_types
        assert "MATCH_FINISHED" in seen_types
