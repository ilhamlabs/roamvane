"""tunnl.gg OpenSSH reverse tunnel adapter and test fake."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import re
import shutil
from collections import deque
from pathlib import Path
from urllib.parse import urlparse

from app.application.ports import TunnelProvider, TunnelStatusInfo
from app.domain.exceptions import DomainError

logger = logging.getLogger(__name__)

_TUNNEL_HOST = "proxy.tunnl.gg"
_VALID_URL_RE = re.compile(r"^https://[a-z0-9-]+\.tunnl\.gg$")
# Published at https://tunnl.gg/docs (verified 2026-12-07).
_KNOWN_HOST = (
    "proxy.tunnl.gg ssh-ed25519 "
    "AAAAC3NzaC1lZDI1NTE5AAAAIN3HFkIcqgWI6Sa1E31KiUbcfcrX/5MZl4LnaQnUYL8K\n"
)


def parse_tunnl_json_line(line: str) -> dict[str, object] | None:
    stripped = line.strip()
    if not stripped or not stripped.startswith("{"):
        return None
    try:
        parsed = json.loads(stripped)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        return None


def validate_tunnl_https_url(raw_url: str) -> str:
    parsed = urlparse(raw_url.strip())
    if parsed.scheme != "https" or not _VALID_URL_RE.match(raw_url.strip()):
        raise DomainError("Received invalid tunnel URL from tunnl.gg.", code="INVALID_TUNNEL_URL")
    return raw_url.strip()


class TunnlGGAdapter(TunnelProvider):
    """Manages an OpenSSH reverse tunnel subprocess to tunnl.gg without shell interpolation."""

    def __init__(self, *, known_hosts_file: Path, max_reconnect_attempts: int = 3) -> None:
        self._process: asyncio.subprocess.Process | None = None
        self._monitor_task: asyncio.Task[None] | None = None
        self._status = TunnelStatusInfo(state="STOPPED")
        self._max_reconnects = max_reconnect_attempts
        self._stop_requested = False
        self._known_hosts_file = known_hosts_file
        self._operation_lock = asyncio.Lock()

    async def health_check(self) -> bool:
        return shutil.which("ssh") is not None

    async def get_status(self) -> TunnelStatusInfo:
        return self._status

    async def start_tunnel(self, *, local_port: int, prefer_stable: bool) -> TunnelStatusInfo:
        async with self._operation_lock:
            return await self._start_tunnel(local_port=local_port, prefer_stable=prefer_stable)

    async def _start_tunnel(self, *, local_port: int, prefer_stable: bool) -> TunnelStatusInfo:
        if not 1 <= local_port <= 65535:
            raise DomainError("Invalid gameplay port.", code="INVALID_PORT")
        if not await self.health_check():
            self._status = TunnelStatusInfo(
                state="ERROR",
                error_message="OpenSSH client ('ssh') was not found on PATH.",
            )
            raise DomainError(
                "OpenSSH client ('ssh') is required for tunnl.gg.", code="SSH_NOT_FOUND"
            )

        if self._process is not None and self._process.returncode is None:
            return self._status

        self._stop_requested = False
        self._status = TunnelStatusInfo(state="STARTING")
        return await self._launch_once(local_port=local_port, prefer_stable=prefer_stable)

    async def _launch_once(self, *, local_port: int, prefer_stable: bool) -> TunnelStatusInfo:
        self._known_hosts_file.parent.mkdir(parents=True, exist_ok=True)
        self._known_hosts_file.write_text(_KNOWN_HOST, encoding="ascii")
        # OpenSSH parses this option itself, including when argv avoids a shell.
        known_hosts_path = (
            str(self._known_hosts_file.resolve()).replace("\\", "\\\\").replace('"', '\\"')
        )
        target = f"stable@{_TUNNEL_HOST}" if prefer_stable else _TUNNEL_HOST
        args = [
            "ssh",
            "-n",
            "-T",
            "-o",
            "ServerAliveInterval=30",
            "-o",
            "ExitOnForwardFailure=yes",
            "-o",
            "StrictHostKeyChecking=yes",
            "-o",
            f'UserKnownHostsFile="{known_hosts_path}"',
            "-o",
            "BatchMode=yes",
            "-o",
            "ServerAliveCountMax=3",
            "-R",
            f"80:localhost:{int(local_port)}",
            target,
            "output=json",
        ]

        proc = await asyncio.create_subprocess_exec(
            *args,
            stdin=asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
        )
        self._process = proc

        try:
            status = await asyncio.wait_for(self._read_startup_event(proc), timeout=20.0)
        except TimeoutError:
            await self._terminate_process()
            self._status = TunnelStatusInfo(
                state="ERROR", error_message="Timed out waiting for tunnl.gg initialization."
            )
            raise DomainError(
                "Timed out starting tunnl.gg tunnel.", code="TUNNEL_TIMEOUT"
            ) from None
        except BaseException:
            await self._terminate_process()
            raise

        self._status = status
        self._monitor_task = asyncio.create_task(
            self._monitor_process(proc, local_port=local_port, prefer_stable=prefer_stable)
        )
        return status

    async def _read_startup_event(self, proc: asyncio.subprocess.Process) -> TunnelStatusInfo:
        assert proc.stdout is not None
        diagnostics: deque[str] = deque(maxlen=5)
        while True:
            line_bytes = await proc.stdout.readline()
            if not line_bytes:
                err_msg = "\n".join(diagnostics)
                if proc.stderr is not None:
                    stderr = (await proc.stderr.read()).decode("utf-8", errors="replace").strip()
                    err_msg = stderr[-2560:] or err_msg
                self._status = TunnelStatusInfo(
                    state="ERROR",
                    error_message=err_msg or "tunnl.gg SSH connection closed before tunnel ready.",
                )
                raise DomainError(
                    self._status.error_message or "Tunnel failed to start.", code="TUNNEL_ERROR"
                )
            text = line_bytes.decode("utf-8", errors="replace")
            if text.strip():
                diagnostics.append(text.strip()[:512])
            event = parse_tunnl_json_line(text)
            if event is None or event.get("event") != "tunnel":
                continue
            url = validate_tunnl_https_url(str(event.get("url", "")))
            idle_raw = event.get("idle_timeout_seconds")
            max_raw = event.get("max_lifetime_seconds")
            return TunnelStatusInfo(
                state="RUNNING",
                public_url=url,
                subdomain=str(event.get("subdomain", "")),
                stable=bool(event.get("stable", False)),
                idle_timeout_seconds=int(idle_raw) if isinstance(idle_raw, int) else None,
                max_lifetime_seconds=int(max_raw) if isinstance(max_raw, int) else None,
            )

    async def _monitor_process(
        self,
        proc: asyncio.subprocess.Process,
        *,
        local_port: int,
        prefer_stable: bool,
    ) -> None:
        try:
            if proc.stdout is not None:
                while await proc.stdout.readline():
                    pass
            returncode = await proc.wait()
            if self._stop_requested:
                return
            logger.warning("tunnl.gg SSH process exited unexpectedly (code=%s)", returncode)
            for attempt in range(1, self._max_reconnects + 1):
                if self._stop_requested:
                    return
                self._status = TunnelStatusInfo(
                    state="RECONNECTING",
                    error_message=f"Reconnecting tunnel ({attempt}/{self._max_reconnects})...",
                )
                await asyncio.sleep(min(10, 2**attempt))
                try:
                    await self._launch_once(local_port=local_port, prefer_stable=prefer_stable)
                    return
                except Exception as exc:  # noqa: BLE001
                    logger.warning("Tunnel reconnect attempt %d failed: %s", attempt, exc)
            self._status = TunnelStatusInfo(
                state="ERROR", error_message="Tunnel disconnected and exceeded retry limit."
            )
        except asyncio.CancelledError:
            return

    async def _terminate_process(self) -> None:
        proc = self._process
        self._process = None
        if proc is not None and proc.returncode is None:
            proc.terminate()
            try:
                await asyncio.wait_for(proc.wait(), timeout=5.0)
            except TimeoutError:
                proc.kill()
                await proc.wait()

    async def stop_tunnel(self) -> TunnelStatusInfo:
        async with self._operation_lock:
            return await self._stop_tunnel()

    async def _stop_tunnel(self) -> TunnelStatusInfo:
        self._stop_requested = True
        if (
            self._monitor_task is not None
            and self._monitor_task is not asyncio.current_task()
            and not self._monitor_task.done()
        ):
            self._monitor_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._monitor_task
        self._monitor_task = None

        await self._terminate_process()
        self._status = TunnelStatusInfo(state="STOPPED")
        return self._status


class FakeTunnelProvider(TunnelProvider):
    """In-memory deterministic fake tunnel provider for automated tests."""

    def __init__(self, *, fake_url: str = "https://roamvane-test.tunnl.gg") -> None:
        self._fake_url = fake_url
        self._status = TunnelStatusInfo(state="STOPPED")

    async def health_check(self) -> bool:
        return True

    async def start_tunnel(self, *, local_port: int, prefer_stable: bool) -> TunnelStatusInfo:
        self._status = TunnelStatusInfo(
            state="RUNNING",
            public_url=self._fake_url,
            subdomain="roamvane-test",
            stable=prefer_stable,
            idle_timeout_seconds=7200,
            max_lifetime_seconds=86400,
        )
        return self._status

    async def stop_tunnel(self) -> TunnelStatusInfo:
        self._status = TunnelStatusInfo(state="STOPPED")
        return self._status

    async def get_status(self) -> TunnelStatusInfo:
        return self._status
