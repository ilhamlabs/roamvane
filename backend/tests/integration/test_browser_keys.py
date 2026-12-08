"""Public hosting must never serve or persist visitors' Google credentials."""

from dataclasses import replace

from app.bootstrap import AppContainer, create_admin_app, create_public_app
from fastapi.testclient import TestClient


def test_browser_only_bootstrap_never_returns_a_configured_host_key(
    container: AppContainer,
) -> None:
    admin = TestClient(create_admin_app(container))
    host_key = "AIzaSySyntheticLegacyHostKey1234567890"
    configured = admin.put(
        "/api/v1/admin/maps/configuration",
        headers={"X-Admin-Token": container.admin_token},
        json={"maps_api_key": host_key, "demo_mode": False, "setup_completed": True},
    )
    assert configured.status_code == 200
    container.settings = replace(container.settings, browser_keys_only=True)
    public = TestClient(create_public_app(container))
    response = public.get("/api/v1/bootstrap")
    assert response.status_code == 200
    assert response.json()["browser_keys_only"] is True
    assert response.json()["maps_api_key"] is None
    assert host_key not in response.text
    assert public.get("/api/v1/admin/configuration").status_code == 404


def test_browser_only_installation_is_ready_without_a_shared_key(container: AppContainer) -> None:
    container.settings = replace(container.settings, browser_keys_only=True)
    admin = TestClient(create_admin_app(container))
    headers = {"X-Admin-Token": container.admin_token}
    cleared = admin.put(
        "/api/v1/admin/maps/configuration",
        headers=headers,
        json={"clear_key": True, "demo_mode": False},
    )
    assert cleared.status_code == 200
    public = TestClient(create_public_app(container))
    assert public.get("/api/v1/health").json()["configured"] is True
    assert public.get("/api/v1/bootstrap").json()["maps_api_key"] is None
    rejected = admin.put(
        "/api/v1/admin/maps/configuration",
        headers=headers,
        json={"maps_api_key": "AIzaSySyntheticBrowserKey1234567890"},
    )
    assert rejected.status_code == 400
    assert admin.get("/api/v1/admin/configuration", headers=headers).json()["has_api_key"] is False

    session = public.post("/api/v1/sessions", json={"display_name": "Browser player"}).json()
    reserve = public.post(
        "/api/v1/usage/reserve",
        headers={"Authorization": f"Bearer {session['session_token']}"},
        json={"sku": "dynamic_street_view", "count": 1},
    )
    assert reserve.status_code == 200
    assert reserve.json()["allowed"] is True
    assert reserve.json()["monthly_used"] == 0
