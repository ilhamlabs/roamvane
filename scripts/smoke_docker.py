"""Verify a built image over real HTTP without Google requests or a public tunnel.

Run after `docker compose build`: python scripts/smoke_docker.py
Uses isolated container data and random loopback ports; removes its container.
"""

import argparse
import json
import subprocess
import time
import urllib.error
import urllib.request
import uuid


def docker(*args: str) -> str:
    return subprocess.check_output(["docker", *args], text=True).strip()


def request(base: str, path: str, *, data=None, token: str | None = None,
            admin: bool = False, method: str | None = None) -> tuple[int, object]:
    headers = {"Content-Type": "application/json", "X-Roamvane-Request": "1"}
    if token:
        headers["X-Admin-Token" if admin else "Authorization"] = token if admin else f"Bearer {token}"
    body = json.dumps(data).encode() if data is not None else None
    req = urllib.request.Request(base + path, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=10) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as error:
        return error.code, json.load(error)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", nargs="?", default="roamvane-roamvane:latest")
    args = parser.parse_args()
    name = f"roamvane-smoke-{uuid.uuid4().hex[:8]}"
    docker("run", "--detach", "--rm", "--name", name,
           "-p", "127.0.0.1::3000", "-p", "127.0.0.1::3001",
           "-e", "ROAMVANE_ADMIN_HOST=0.0.0.0", "-e", "ROAMVANE_LOG_LEVEL=WARNING",
           args.image)
    try:
        game = "http://" + docker("port", name, "3000/tcp").splitlines()[0]
        admin = "http://" + docker("port", name, "3001/tcp").splitlines()[0]
        deadline = time.monotonic() + 30
        while True:
            try:
                status, health = request(game, "/api/v1/health")
                assert status == 200 and health["configured"]
                break
            except (OSError, urllib.error.URLError):
                if time.monotonic() >= deadline:
                    raise
                time.sleep(0.25)
        assert request(game, "/api/v1/admin/configuration")[0] == 404
        _, bootstrap = request(game, "/api/v1/bootstrap")
        assert bootstrap["browser_keys_only"] is True
        assert bootstrap["maps_api_key"] is None
        assert request(admin, "/api/v1/admin/configuration")[0] == 401
        with urllib.request.urlopen(game + "/", timeout=10) as response:
            assert "'strict-dynamic'" in response.headers["Content-Security-Policy"]
            assert '<script nonce="' in response.read().decode()
        credential = docker("exec", name, "cat", "/app/data/admin.token")
        status, _ = request(admin, "/api/v1/admin/maps/configuration",
                            token=credential, admin=True, method="PUT",
                            data={"maps_api_key": "AIzaSyntheticBrowserOnlySmokeKey"})
        assert status == 400
        status, cfg = request(admin, "/api/v1/admin/maps/configuration",
                              token=credential, admin=True, method="PUT",
                              data={"demo_mode": True, "setup_completed": True})
        assert status == 200 and cfg["masked_api_key"] is None
        _, session = request(game, "/api/v1/sessions", data={"display_name": "Smoke explorer"})
        token = session["session_token"]
        _, created = request(game, "/api/v1/rooms", token=token,
                             data={"round_count": 1, "is_multiplayer": False})
        room_id = created["room"]["id"]
        _, started = request(game, f"/api/v1/rooms/{room_id}/start", token=token, method="POST")
        current = started["room"]["match"]["current_round"]
        coords = current["candidate_coords"]
        status, _ = request(game, f"/api/v1/rooms/{room_id}/rounds/prepare", token=token, data={
            "round_id": current["round_id"], "pano_id": "synthetic-smoke-panorama",
            "actual_lat": coords["lat"], "actual_lng": coords["lng"],
        })
        assert status == 200
        status, guessed = request(game, f"/api/v1/rooms/{room_id}/rounds/guess", token=token,
                                 data={"round_id": current["round_id"], **coords})
        assert status == 200 and guessed["room"]["match"]["status"] == "MATCH_FINISHED"
        _, stats = request(game, "/api/v1/players/me/statistics", token=token)
        assert stats["summary"]["best_match_score"] == 5000
        assert stats["summary"]["matches_played"] == 1
        _, exported = request(admin, "/api/v1/admin/export", token=credential, admin=True)
        assert "synthetic-smoke-panorama" not in json.dumps(exported)
        docker("exec", name, "python", "-c",
               "import os,shutil; assert os.geteuid()!=0; assert shutil.which('node') is None")
        print("Docker smoke passed: browser-only startup, no shared key, admin isolation, nonce CSP, demo match, "
              "server scoring, persistent history, non-root runtime and no Node.js.")
    finally:
        subprocess.run(["docker", "stop", "--timeout", "10", name], check=False,
                       stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    main()
