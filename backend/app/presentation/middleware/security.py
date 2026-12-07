"""Security headers, host/origin checks, admin auth, rate limiting, and error mapping."""

from __future__ import annotations

import re
import secrets
from collections.abc import Awaitable, Callable
from urllib.parse import urlparse

from app.domain.exceptions import (
    DomainError,
    DuplicateGuessError,
    InvalidCoordinatesError,
    InvalidGameSettingsError,
    InvalidStateTransitionError,
    PlayerEliminatedError,
    PlayerNotFoundError,
    RoomFullError,
    RoundClosedError,
    UnauthorizedHostActionError,
)
from app.infrastructure.security.tokens import SlidingWindowRateLimiter, verify_admin_token
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import HTMLResponse, JSONResponse, Response
from starlette.middleware.base import RequestResponseEndpoint

_LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1", "testserver"}


def secure_html(document: str) -> HTMLResponse:
    """Nonce the app's own scripts and let Google's loader propagate that nonce."""
    nonce = secrets.token_urlsafe(24)
    document = re.sub(r"<(script|style|link)\b", rf'<\1 nonce="{nonce}"', document)
    document = document.replace("<head>", f'<head><style nonce="{nonce}"></style>', 1)
    policy = (
        "default-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; "
        "frame-ancestors 'self'; "
        f"script-src 'nonce-{nonce}' 'strict-dynamic' https: 'unsafe-eval' blob:; "
        f"style-src 'self' 'nonce-{nonce}' https://fonts.googleapis.com https://cdn.jsdelivr.net; "
        "style-src-attr 'unsafe-inline'; font-src 'self' https://fonts.gstatic.com data:; "
        "img-src 'self' data: blob: https://*.googleapis.com https://*.gstatic.com "
        "https://*.google.com https://*.googleusercontent.com https://*.ggpht.com; "
        "connect-src 'self' https://*.googleapis.com https://*.google.com "
        "https://*.gstatic.com data: blob:; frame-src https://*.google.com; worker-src 'self' blob:"
    )
    return HTMLResponse(
        document, headers={"Content-Security-Policy": policy, "Cache-Control": "no-store"}
    )


def request_hostname(authority: str) -> str:
    try:
        parsed = urlparse(f"//{authority}")
        if (
            parsed.path
            or parsed.query
            or parsed.fragment
            or parsed.username
            or parsed.password
            or any(character.isspace() for character in authority)
            or (parsed.port is not None and not 1 <= parsed.port <= 65535)
        ):
            return ""
        return (parsed.hostname or "").lower()
    except ValueError:
        return ""


def origin_allowed(origin: str | None, allowed: set[str]) -> bool:
    if origin is None:
        return True  # Non-browser clients still require session authorization.
    return origin in allowed


def install_public_guard(
    app: FastAPI,
    allowed_hosts: Callable[[], Awaitable[set[str]]],
    extra_origins: tuple[str, ...] = (),
) -> None:
    @app.middleware("http")
    async def _guard(request: Request, call_next: RequestResponseEndpoint) -> Response:
        authority = request.headers.get("host", "")
        host = request_hostname(authority)
        if host not in await allowed_hosts():
            return JSONResponse(
                status_code=403,
                content={"error": {"code": "FORBIDDEN_HOST", "message": "Host is not allowed."}},
            )
        allowed = {f"http://{authority}", f"https://{authority}", *extra_origins}
        if not origin_allowed(request.headers.get("origin"), allowed):
            return JSONResponse(
                status_code=403,
                content={
                    "error": {"code": "FORBIDDEN_ORIGIN", "message": "Origin is not allowed."}
                },
            )
        return await call_next(request)


def install_security_headers(app: FastAPI) -> None:
    @app.middleware("http")
    async def _add_headers(request: Request, call_next: RequestResponseEndpoint) -> Response:
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'self'; "
            "script-src 'self' https://maps.googleapis.com https://maps.gstatic.com; "
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
            "font-src 'self' https://fonts.gstatic.com data:; "
            "img-src 'self' data: blob: https://*.googleapis.com https://*.gstatic.com "
            "https://*.ggpht.com; "
            "connect-src 'self' ws: wss: https://*.googleapis.com https://*.gstatic.com; "
            "worker-src 'self' blob:;",
        )
        return response


def install_rate_limit(app: FastAPI, limiter: SlidingWindowRateLimiter) -> None:
    @app.middleware("http")
    async def _rate_limit(request: Request, call_next: RequestResponseEndpoint) -> Response:
        if request.method in ("POST", "PUT", "DELETE") and request.scope["path"].startswith(
            "/api/"
        ):
            client_ip = request.client.host if request.client else "unknown"
            if not limiter.allow(client_ip):
                return JSONResponse(
                    status_code=429,
                    content={"error": {"code": "RATE_LIMITED", "message": "Too many requests."}},
                )
        return await call_next(request)


def install_admin_guard(app: FastAPI, *, admin_token: str) -> None:
    @app.middleware("http")
    async def _admin_guard(request: Request, call_next: RequestResponseEndpoint) -> Response:
        authority = request.headers.get("host", "")
        host_header = request_hostname(authority)
        if host_header not in _LOCAL_HOSTS:
            return JSONResponse(
                status_code=403,
                content={"error": {"code": "FORBIDDEN_HOST", "message": "Loopback host required."}},
            )

        origin = request.headers.get("origin")
        if origin and origin not in {f"http://{authority}", f"https://{authority}"}:
            return JSONResponse(
                status_code=403,
                content={"error": {"code": "FORBIDDEN_ORIGIN", "message": "Invalid origin."}},
            )

        path = request.scope["path"]
        if (
            path.startswith("/api/v1/admin")
            and request.method in {"POST", "PUT", "DELETE"}
            and request.headers.get("x-roamvane-request") != "1"
            and not request.headers.get("x-admin-token")
        ):
            return JSONResponse(
                status_code=403,
                content={
                    "error": {
                        "code": "CSRF_REJECTED",
                        "message": "Custom request header required.",
                    }
                },
            )
        if path.startswith("/api/v1/admin") and path not in (
            "/api/v1/admin/health",
            "/api/v1/admin/auth/session",
        ):
            provided = request.headers.get("x-admin-token") or request.cookies.get(
                "roamvane_admin_session"
            )
            if not verify_admin_token(admin_token, provided):
                return JSONResponse(
                    status_code=401,
                    content={
                        "error": {
                            "code": "ADMIN_UNAUTHORIZED",
                            "message": "Valid local administration token required.",
                        }
                    },
                )
        return await call_next(request)


def install_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(RequestValidationError)
    async def _validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
        # Never echo supplied credentials or other input values in validation errors.
        fields = [".".join(str(part) for part in error["loc"]) for error in exc.errors()]
        return JSONResponse(
            status_code=422,
            content={
                "error": {
                    "code": "VALIDATION_ERROR",
                    "message": "Invalid request fields: " + ", ".join(fields),
                }
            },
        )

    @app.exception_handler(DomainError)
    async def _domain_error(_request: Request, exc: DomainError) -> JSONResponse:
        status = 400
        if isinstance(exc, UnauthorizedHostActionError):
            status = 403
        elif isinstance(exc, PlayerNotFoundError) or exc.code in (
            "ROOM_NOT_FOUND",
            "MATCH_NOT_FOUND",
        ):
            status = 404
        elif isinstance(
            exc,
            DuplicateGuessError
            | RoundClosedError
            | InvalidStateTransitionError
            | RoomFullError
            | PlayerEliminatedError,
        ):
            status = 409
        elif isinstance(exc, InvalidCoordinatesError | InvalidGameSettingsError):
            status = 422

        return JSONResponse(
            status_code=status,
            content={"error": {"code": exc.code, "message": str(exc)}},
        )

    @app.exception_handler(HTTPException)
    async def _http_error(_request: Request, exc: HTTPException) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"error": {"code": "HTTP_ERROR", "message": str(exc.detail)}},
        )
