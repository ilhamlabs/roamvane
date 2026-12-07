"""Roamvane single-process entry point running public and admin listeners."""

from __future__ import annotations

import asyncio
import contextlib
import logging
import signal
from collections.abc import Iterator
from types import FrameType

import uvicorn

from app.bootstrap import build_container, create_admin_app, create_public_app
from app.shared.logging import configure_logging
from app.shared.settings import ProcessSettings

logger = logging.getLogger("roamvane.main")


class ListenerServer(uvicorn.Server):
    @contextlib.contextmanager
    def capture_signals(self) -> Iterator[None]:
        # Both listeners share one process-level shutdown handler.
        yield


async def serve_both() -> None:
    settings = ProcessSettings.from_env()
    configure_logging(settings.log_level)
    container = build_container(settings)
    servers: list[ListenerServer] = []
    tasks: list[asyncio.Task[None]] = []
    previous_handlers: dict[signal.Signals, object] = {}
    try:
        await container.startup()

        cfg = await container.admin_use_cases.get_configuration()
        public_bind_host = "0.0.0.0" if cfg.lan_enabled else settings.public_host  # noqa: S104

        public_app = create_public_app(container, manage_lifecycle=False)
        admin_app = create_admin_app(container, manage_lifecycle=False)

        public_server = ListenerServer(
            uvicorn.Config(
                public_app,
                host=public_bind_host,
                port=settings.public_port,
                log_level=settings.log_level.lower(),
                access_log=False,
                proxy_headers=False,
                ws_max_size=16 * 1024,
                limit_concurrency=1000,
            )
        )
        admin_server = ListenerServer(
            uvicorn.Config(
                admin_app,
                host=settings.admin_host,
                port=settings.admin_port,
                log_level=settings.log_level.lower(),
                access_log=False,
                proxy_headers=False,
                ws_max_size=16 * 1024,
                limit_concurrency=1000,
            )
        )

        print(
            "\n==================================================\n"
            " Roamvane is running!\n"
            f" Gameplay UI:        http://localhost:{settings.public_port}\n"
            f" Local Admin & Setup: http://127.0.0.1:{settings.admin_port}/setup\n"
            f" Admin credential:   {settings.data_dir / 'admin.token'}\n"
            "==================================================\n",
            flush=True,
        )

        servers.extend([public_server, admin_server])

        def request_shutdown(_signum: int, _frame: FrameType | None) -> None:
            for server in servers:
                server.should_exit = True

        for signum in (signal.SIGINT, signal.SIGTERM):
            previous_handlers[signum] = signal.signal(signum, request_shutdown)

        async def run_listener(server: ListenerServer) -> None:
            try:
                await server.serve()
            except SystemExit as exc:
                raise RuntimeError("A listener could not start; check port availability.") from exc

        tasks.extend(asyncio.create_task(run_listener(server)) for server in servers)
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for server in servers:
            server.should_exit = True
        await asyncio.gather(*tasks)
        for task in done:
            task.result()

    finally:
        for server in servers:
            server.should_exit = True
        await asyncio.gather(*tasks, return_exceptions=True)
        for signum, handler in previous_handlers.items():
            signal.signal(signum, handler)  # type: ignore[arg-type]
        await container.shutdown()


def main() -> None:
    with contextlib.suppress(KeyboardInterrupt):
        asyncio.run(serve_both())


if __name__ == "__main__":
    main()
