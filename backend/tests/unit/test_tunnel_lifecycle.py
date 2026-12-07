"""Exercise the real subprocess adapter with an in-process SSH double."""

import asyncio
from pathlib import Path

import pytest
from app.domain.exceptions import DomainError
from app.infrastructure.tunneling.tunnl_gg import TunnlGGAdapter


class FakeProcess:
    def __init__(self, startup: bytes) -> None:
        self.stdout = asyncio.StreamReader()
        self.stdout.feed_data(startup)
        self.stderr = None
        self.returncode: int | None = None
        self.exited = asyncio.Event()
        self.terminated = False

    def terminate(self) -> None:
        self.terminated = True
        self.returncode = 0
        self.stdout.feed_eof()
        self.exited.set()

    def kill(self) -> None:
        self.terminate()

    async def wait(self) -> int:
        await self.exited.wait()
        return 0


async def test_tunnel_pins_host_and_reaps_process(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    proc = FakeProcess(b'{"event":"tunnel","url":"https://synthetic.tunnl.gg"}\n')
    arguments: list[str] = []

    async def spawn(*args: str, **kwargs: object) -> FakeProcess:
        arguments.extend(args)
        assert kwargs["stderr"] == asyncio.subprocess.STDOUT
        return proc

    monkeypatch.setattr("shutil.which", lambda _: "ssh")
    monkeypatch.setattr("asyncio.create_subprocess_exec", spawn)
    adapter = TunnlGGAdapter(known_hosts_file=tmp_path / "known_hosts")
    status = await adapter.start_tunnel(local_port=3000, prefer_stable=False)
    assert status.public_url == "https://synthetic.tunnl.gg"
    assert "StrictHostKeyChecking=yes" in arguments
    assert "80:localhost:3000" in arguments
    assert not any("3001" in arg for arg in arguments)
    assert "BatchMode=yes" in arguments
    assert (tmp_path / "known_hosts").read_text().startswith("proxy.tunnl.gg ssh-ed25519 ")
    await adapter.stop_tunnel()
    assert proc.terminated
    assert (await adapter.get_status()).state == "STOPPED"


async def test_failed_start_reaps_ssh(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    proc = FakeProcess(b'{"event":"tunnel","url":"http://attacker.example"}\n')

    async def spawn(*_args: str, **_kwargs: object) -> FakeProcess:
        return proc

    monkeypatch.setattr("shutil.which", lambda _: "ssh")
    monkeypatch.setattr("asyncio.create_subprocess_exec", spawn)
    adapter = TunnlGGAdapter(known_hosts_file=tmp_path / "known_hosts")
    with pytest.raises(DomainError):
        await adapter.start_tunnel(local_port=3000, prefer_stable=False)
    assert proc.terminated
