"""Administration, configuration, API usage metering, and tunnelling use cases."""

from __future__ import annotations

import asyncio
import re
from dataclasses import replace
from typing import Any

from app.application.ports import (
    AppConfiguration,
    Clock,
    ConfigurationRepository,
    StatisticsRepository,
    TunnelProvider,
    TunnelStatusInfo,
    UsageSnapshot,
)
from app.domain.exceptions import DomainError

_KEY_FORMAT_RE = re.compile(r"^AIza[0-9A-Za-z_-]{20,60}$")


def mask_api_key(api_key: str | None) -> str | None:
    if not api_key:
        return None
    if len(api_key) <= 8:
        return "*" * len(api_key)
    return f"{api_key[:6]}...{api_key[-4:]}"


class AdminUseCases:
    """Handles local configuration, usage reservation, tunnel control, and data lifecycle."""

    def __init__(
        self,
        *,
        config_repo: ConfigurationRepository,
        stats_repo: StatisticsRepository,
        tunnel_provider: TunnelProvider,
        clock: Clock,
    ) -> None:
        self._configs = config_repo
        self._stats = stats_repo
        self._tunnel = tunnel_provider
        self._clock = clock
        self._usage_lock = asyncio.Lock()
        self._session_maps_loads = 0
        self._session_street_view_loads = 0

    async def get_configuration(self) -> AppConfiguration:
        return await self._configs.load()

    async def configure_maps(
        self,
        *,
        maps_api_key: str | None = None,
        clear_key: bool = False,
        demo_mode: bool | None = None,
        street_view_monthly_cap: int | None = None,
        dynamic_maps_monthly_cap: int | None = None,
        warning_threshold_pct: int | None = None,
        cutoff_threshold_pct: int | None = None,
        setup_completed: bool | None = None,
        retention_days: int | None = None,
    ) -> AppConfiguration:
        current = await self._configs.load()
        if retention_days is not None and not 1 <= retention_days <= 3650:
            raise DomainError(
                "Retention must be between 1 and 3650 days.", code="INVALID_RETENTION"
            )
        next_key = (
            None
            if clear_key
            else (maps_api_key.strip() if maps_api_key is not None else current.maps_api_key)
        )
        next_demo = demo_mode if demo_mode is not None else current.demo_mode
        if next_key == "":
            next_key = None
        if next_key and not self.validate_key_format(next_key)[0]:
            raise DomainError("Invalid Google Maps key format.", code="INVALID_MAPS_KEY")

        sv_cap = (
            max(100, street_view_monthly_cap)
            if street_view_monthly_cap is not None
            else current.street_view_monthly_cap
        )
        dm_cap = (
            max(100, dynamic_maps_monthly_cap)
            if dynamic_maps_monthly_cap is not None
            else current.dynamic_maps_monthly_cap
        )
        warn_pct = (
            min(99, max(10, warning_threshold_pct))
            if warning_threshold_pct is not None
            else current.warning_threshold_pct
        )
        cut_pct = (
            min(100, max(warn_pct, cutoff_threshold_pct))
            if cutoff_threshold_pct is not None
            else current.cutoff_threshold_pct
        )
        if warn_pct > cut_pct:
            raise DomainError(
                "Warning threshold must not exceed the cutoff.", code="INVALID_THRESHOLDS"
            )
        if setup_completed and not next_demo and not next_key:
            raise DomainError(
                "Configure a Maps key or enable demo mode.", code="MAPS_NOT_CONFIGURED"
            )
        completed = (
            setup_completed
            if setup_completed is not None
            else (current.setup_completed or bool(next_key) or next_demo)
        )

        updated = replace(
            current,
            maps_api_key=next_key,
            demo_mode=next_demo,
            street_view_monthly_cap=sv_cap,
            dynamic_maps_monthly_cap=dm_cap,
            warning_threshold_pct=warn_pct,
            cutoff_threshold_pct=cut_pct,
            setup_completed=completed,
            retention_days=retention_days if retention_days is not None else current.retention_days,
        )
        await self._configs.save(updated)
        if retention_days is not None:
            await self._stats.prune_history(retention_days)
        return updated

    async def update_network(
        self,
        *,
        network_mode: str,
        lan_enabled: bool,
        tunnel_prefer_stable: bool = False,
    ) -> AppConfiguration:
        if network_mode not in ("single_player", "lan", "tunnl_gg"):
            raise DomainError("Unsupported network_mode.", code="INVALID_NETWORK_MODE")
        current = await self._configs.load()
        updated = replace(
            current,
            network_mode=network_mode,
            lan_enabled=lan_enabled,
            tunnel_prefer_stable=tunnel_prefer_stable,
        )
        await self._configs.save(updated)
        return updated

    @staticmethod
    def validate_key_format(api_key: str) -> tuple[bool, str]:
        cleaned = api_key.strip()
        if not cleaned:
            return False, "API key cannot be empty."
        if not _KEY_FORMAT_RE.match(cleaned):
            return (
                False,
                "Key format does not match a standard Google Maps browser API key (AIza...).",
            )
        return (
            True,
            "Key format valid. Browser SDK initialization verifies billing and referrers.",
        )

    async def reserve_usage(self, *, sku: str, count: int = 1) -> dict[str, Any]:
        if count < 1 or count > 10:
            raise DomainError("Reservation count must be between 1 and 10.", code="INVALID_COUNT")
        if sku not in ("dynamic_maps", "dynamic_street_view"):
            raise DomainError("Invalid SKU for usage reservation.", code="INVALID_SKU")
        async with self._usage_lock:
            cfg = await self._configs.load()
            if cfg.demo_mode:
                return {
                    "allowed": True,
                    "demo_mode": True,
                    "warning_triggered": False,
                    "cutoff_reached": False,
                    "monthly_used": 0,
                    "monthly_cap": 0,
                }
            today = self._clock.today_iso()
            month = self._clock.month_iso()
            totals = await self._stats.get_usage_totals(usage_date=today, usage_month=month)
            monthly_key = f"monthly_{sku}"
            cap = (
                cfg.dynamic_maps_monthly_cap
                if sku == "dynamic_maps"
                else cfg.street_view_monthly_cap
            )
            current_monthly = totals.get(monthly_key, 0)
            cutoff_limit = int(cap * (cfg.cutoff_threshold_pct / 100.0))
            warning_limit = int(cap * (cfg.warning_threshold_pct / 100.0))

            if current_monthly + count > cutoff_limit:
                return {
                    "allowed": False,
                    "demo_mode": False,
                    "warning_triggered": True,
                    "cutoff_reached": True,
                    "monthly_used": current_monthly,
                    "monthly_cap": cap,
                }

            new_daily = await self._stats.record_usage_reservation(
                usage_date=today, sku=sku, delta=count
            )
            if sku == "dynamic_maps":
                self._session_maps_loads += count
            else:
                self._session_street_view_loads += count

            new_monthly = current_monthly + count
            return {
                "allowed": True,
                "demo_mode": False,
                "warning_triggered": new_monthly >= warning_limit,
                "cutoff_reached": False,
                "daily_used": new_daily,
                "monthly_used": new_monthly,
                "monthly_cap": cap,
            }

    async def get_usage_snapshot(self) -> UsageSnapshot:
        cfg = await self._configs.load()
        today = self._clock.today_iso()
        month = self._clock.month_iso()
        totals = await self._stats.get_usage_totals(usage_date=today, usage_month=month)

        m_maps = totals.get("monthly_dynamic_maps", 0)
        m_sv = totals.get("monthly_dynamic_street_view", 0)
        billable_maps = max(0, m_maps - 10_000)
        billable_sv = max(0, m_sv - 5_000)
        est_cost = round((billable_maps / 1000.0) * 7.0 + (billable_sv / 1000.0) * 14.0, 2)

        return UsageSnapshot(
            usage_month=month,
            session_maps_loads=self._session_maps_loads,
            session_street_view_loads=self._session_street_view_loads,
            daily_maps_loads=totals.get("daily_dynamic_maps", 0),
            daily_street_view_loads=totals.get("daily_dynamic_street_view", 0),
            monthly_maps_loads=m_maps,
            monthly_street_view_loads=m_sv,
            maps_monthly_cap=cfg.dynamic_maps_monthly_cap,
            street_view_monthly_cap=cfg.street_view_monthly_cap,
            warning_threshold_pct=cfg.warning_threshold_pct,
            cutoff_threshold_pct=cfg.cutoff_threshold_pct,
            estimated_cost_usd=est_cost,
        )

    async def start_tunnel(
        self, *, host_approved: bool, prefer_stable: bool | None = None
    ) -> TunnelStatusInfo:
        if not host_approved:
            raise DomainError(
                "Explicit host approval is required before starting a public tunnel.",
                code="HOST_APPROVAL_REQUIRED",
            )
        cfg = await self._configs.load()
        stable = cfg.tunnel_prefer_stable if prefer_stable is None else prefer_stable
        return await self._tunnel.start_tunnel(local_port=cfg.public_port, prefer_stable=stable)

    async def stop_tunnel(self) -> TunnelStatusInfo:
        return await self._tunnel.stop_tunnel()

    async def get_tunnel_status(self) -> TunnelStatusInfo:
        return await self._tunnel.get_status()

    async def export_data(self) -> dict[str, Any]:
        return await self._stats.export_all()

    async def delete_all_data(self) -> None:
        await self._stats.delete_all_player_data()
