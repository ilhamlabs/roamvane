"""Reproducible Roamvane backend benchmark script.

Measures:
- Idle RSS memory
- 20-player use-case simulation across 100 rounds (no live WebSockets)
- Local REST API p95 latency on /api/v1/health and /api/v1/maps
"""

from __future__ import annotations

import asyncio
import gc
import os
import platform
import statistics
import sys
import tempfile
import time
import tracemalloc
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app.application.dto import CreateRoomCommand, JoinRoomCommand, PrepareRoundCommand, SubmitGuessCommand
from app.bootstrap import build_container, create_public_app
from app.domain.value_objects import GameMode
from app.infrastructure.tunneling.tunnl_gg import FakeTunnelProvider
from app.shared.settings import ProcessSettings


def get_rss_mb() -> float:
    if sys.platform == "win32":
        import ctypes
        from ctypes import wintypes

        class PROCESS_MEMORY_COUNTERS(ctypes.Structure):
            _fields_ = [
                ("cb", wintypes.DWORD),
                ("PageFaultCount", wintypes.DWORD),
                ("PeakWorkingSetSize", ctypes.c_size_t),
                ("WorkingSetSize", ctypes.c_size_t),
                ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                ("PagefileUsage", ctypes.c_size_t),
                ("PeakPagefileUsage", ctypes.c_size_t),
            ]

        counters = PROCESS_MEMORY_COUNTERS()
        counters.cb = ctypes.sizeof(counters)
        kernel32 = ctypes.windll.kernel32
        psapi = ctypes.windll.psapi
        kernel32.GetCurrentProcess.restype = wintypes.HANDLE
        psapi.GetProcessMemoryInfo.argtypes = [
            wintypes.HANDLE,
            ctypes.POINTER(PROCESS_MEMORY_COUNTERS),
            wintypes.DWORD,
        ]
        psapi.GetProcessMemoryInfo.restype = wintypes.BOOL
        handle = kernel32.GetCurrentProcess()
        if psapi.GetProcessMemoryInfo(handle, ctypes.byref(counters), counters.cb):
            return counters.WorkingSetSize / (1024.0 * 1024.0)
        return 0.0
    else:
        import resource

        usage = resource.getrusage(resource.RUSAGE_SELF)
        divisor = 1024.0 * 1024.0 if sys.platform == "darwin" else 1024.0
        return usage.ru_maxrss / divisor


async def run_benchmark() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        settings = ProcessSettings(
            data_dir=Path(tmp),
            public_host="127.0.0.1",
            public_port=3000,
            admin_host="127.0.0.1",
            admin_port=3001,
            demo_mode_default=True,
            log_level="ERROR",
            static_dir=None,
        )
        container = build_container(settings, tunnel_provider=FakeTunnelProvider())
        await container.startup()

        idle_rss_mb = get_rss_mb()
        client = TestClient(create_public_app(container))

        # Measure REST API p95 latency
        latencies_ms: list[float] = []
        with client:
            for _ in range(100):
                t0 = time.perf_counter()
                res = client.get("/api/v1/maps")
                assert res.status_code == 200
                latencies_ms.append((time.perf_counter() - t0) * 1000.0)
        latencies_ms.sort()
        p95_ms = latencies_ms[int(len(latencies_ms) * 0.95) - 1]
        median_ms = statistics.median(latencies_ms)

        # Simulate 20-player room across 100 consecutive rounds (20 matches x 5 rounds)
        tracemalloc.start()
        snap_before = tracemalloc.take_snapshot()
        players = [await container.room_use_cases.create_session(f"Player{i}") for i in range(20)]

        for match_idx in range(20):
            host = players[0]
            room = await container.room_use_cases.create_room(
                CreateRoomCommand(
                    host_player_id=str(host.player_id),
                    host_display_name=host.display_name,
                    mode=GameMode.PRIVATE_CLASSIC,
                    map_id="world",
                    round_count=5,
                    round_duration_sec=60,
                    is_multiplayer=True,
                )
            )
            for p in players[1:]:
                await container.room_use_cases.join_room(
                    JoinRoomCommand(
                        room_code=str(room.code),
                        invite_token=room.invite_token,
                        player_id=str(p.player_id),
                        display_name=p.display_name,
                    )
                )
            await container.match_use_cases.start_match(room.id, str(host.player_id))
            for r_idx in range(5):
                await container.match_use_cases.prepare_round(
                    PrepareRoundCommand(
                        room_id=room.id,
                        player_id=str(host.player_id),
                        round_id=str(room.match.current_round.id),
                        pano_id=f"bench_pano_{match_idx}_{r_idx}",
                        actual_lat=48.8566,
                        actual_lng=2.3522,
                    )
                )
                for p in players:
                    await container.match_use_cases.submit_guess(
                        SubmitGuessCommand(
                            room_id=room.id,
                            player_id=str(p.player_id),
                            round_id=str(room.match.current_round.id),
                            lat=48.85 + (r_idx * 0.01),
                            lng=2.35,
                        )
                    )
                if r_idx < 4:
                    await container.match_use_cases.advance_round(room.id, str(host.player_id))
            await container.room_repo.delete(room.id)

        gc.collect()
        snap_after = tracemalloc.take_snapshot()
        peak_rss_mb = get_rss_mb()
        diff_stats = snap_after.compare_to(snap_before, "lineno")
        py_heap_delta_kb = sum(s.size_diff for s in diff_stats) / 1024.0
        tracemalloc.stop()

        await container.shutdown()

        print("=== Roamvane Backend Benchmark ===")
        print(f"OS / Arch:             {platform.system()} {platform.release()} ({platform.machine()})")
        print(f"Python:                {platform.python_version()}")
        print(f"CPU count:             {os.cpu_count()}")
        print(f"Idle RSS:              {idle_rss_mb:.2f} MB")
        print(f"Post-100-Rounds RSS:   {peak_rss_mb:.2f} MB")
        print(f"Python Heap Delta:     {py_heap_delta_kb:.2f} KB (after 100 rounds / 20 players)")
        print(f"REST /maps median:     {median_ms:.2f} ms")
        print(f"REST /maps p95:        {p95_ms:.2f} ms")


if __name__ == "__main__":
    asyncio.run(run_benchmark())
