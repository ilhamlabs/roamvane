import { useEffect, useRef, useState } from "react";
import { Activity, Database, Globe, KeyRound, Moon, Sun, Trash2 } from "lucide-react";
import { useSessionStore } from "@/entities/session/store";
import { BrowserMapsKeyCard } from "@/features/browser-maps-key/BrowserMapsKeyCard";
import { adminApi } from "@/shared/api/client";
import type { AdminConfiguration, UsageSnapshot } from "@/shared/types/game";
import { Badge, Button, Card, Input } from "@/shared/ui/Primitives";

export default function SettingsPage() {
  const theme = useSessionStore((s) => s.theme);
  const setTheme = useSessionStore((s) => s.setTheme);
  const bootstrap = useSessionStore((s) => s.bootstrap);
  const listener = useSessionStore((s) => s.listener);

  const [adminToken, setAdminToken] = useState("");
  const [adminCfg, setAdminCfg] = useState<AdminConfiguration | null>(null);
  const [usage, setUsage] = useState<UsageSnapshot | null>(null);
  const [disclaimer, setDisclaimer] = useState("");
  const [newKey, setNewKey] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [adminErr, setAdminErr] = useState<string | null>(null);
  const networkPanelFocused = useRef(false);

  const isAdminPort =
    listener === "admin";

  async function runAction(action: () => Promise<void>) {
    setAdminErr(null);
    try { await action(); } catch (error) {
      setAdminErr(error instanceof Error ? error.message : "Unable to complete operation.");
    }
  }

  async function downloadBackup() {
    const blob = await adminApi.downloadBackup(adminToken || undefined);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = "roamvane-backup.sqlite"; link.click();
    URL.revokeObjectURL(url);
  }

  async function loadAdminState(tokenOverride?: string) {
    setAdminErr(null);
    try {
      const [cfg, usg] = await Promise.all([
        adminApi.getConfiguration(tokenOverride),
        adminApi.getUsage(tokenOverride),
      ]);
      setAdminCfg(cfg);
      setUsage(usg.usage);
      setDisclaimer(usg.disclaimer);
    } catch (err) {
      setAdminErr(err instanceof Error ? err.message : "Enter admin token to unlock.");
    }
  }

  useEffect(() => {
    if (isAdminPort) {
      void loadAdminState();
    }
  }, [isAdminPort]);

  useEffect(() => {
    if (!isAdminPort || !adminCfg || networkPanelFocused.current
      || window.location.hash !== "#multiplayer-networking") return;
    const panel = document.getElementById("multiplayer-networking");
    if (panel) {
      panel.scrollIntoView({ block: "start" });
      networkPanelFocused.current = true;
    }
  }, [adminCfg, isAdminPort]);

  async function unlockAdmin() {
    setAdminErr(null);
    try {
      await adminApi.createSession(adminToken.trim());
      await loadAdminState(adminToken.trim());
    } catch (err) {
      setAdminErr(err instanceof Error ? err.message : "Invalid token");
    }
  }

  async function startTunnel() {
    setStatusMsg(null);
    const res = await adminApi.startTunnel(true, adminCfg?.tunnel_prefer_stable, adminToken || undefined);
    setAdminCfg((c) => (c ? { ...c, tunnel: res.tunnel } : c));
    setStatusMsg(`Tunnel active: ${res.tunnel.public_url ?? res.tunnel.state}`);
  }

  async function stopTunnel() {
    const res = await adminApi.stopTunnel(adminToken || undefined);
    setAdminCfg((c) => (c ? { ...c, tunnel: res.tunnel } : c));
    setStatusMsg("Tunnel stopped.");
  }

  async function toggleLan() {
    if (!adminCfg) return;
    const next = !adminCfg.lan_enabled;
    const res = await adminApi.updateNetwork(
      {
        network_mode: next ? "lan" : "single_player",
        lan_enabled: next,
        tunnel_prefer_stable: adminCfg.tunnel_prefer_stable,
      },
      adminToken || undefined,
    );
    setAdminCfg({ ...adminCfg, lan_enabled: res.lan_enabled, network_mode: res.network_mode as AdminConfiguration["network_mode"] });
    setStatusMsg(next ? "LAN access enabled (restart server to bind 0.0.0.0)." : "LAN access disabled.");
  }

  async function updateKey() {
    await adminApi.updateMapsConfiguration(
      { maps_api_key: newKey.trim(), demo_mode: false, setup_completed: true },
      adminToken || undefined,
    );
    setNewKey("");
    await loadAdminState(adminToken || undefined);
    setStatusMsg("Google Maps API key updated.");
  }

  async function exportAll() {
    const data = await adminApi.exportData(adminToken || undefined);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "roamvane-export.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 space-y-6 sm:px-8 sm:py-10">
      <div>
        <p className="eyebrow mb-2">SET THINGS YOUR WAY</p>
        <h1 className="page-heading">{isAdminPort ? "Settings & Administration" : "Your settings"}</h1>
      </div>
      {adminErr && adminCfg && <p role="alert" className="text-rose-400">{adminErr}</p>}

      {/* Appearance */}
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-semibold">Theme Preference</h2>
          <p className="muted mt-1 text-xs">Light for day trips. Dark for late-night drops.</p>
        </div>
        <Button
          variant="secondary"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        >
          {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          <span>{theme === "dark" ? "Light Mode" : "Dark Mode"}</span>
        </Button>
      </Card>

      {!isAdminPort && <BrowserMapsKeyCard />}

      {!isAdminPort && bootstrap && !bootstrap.browser_keys_only && (
        <Card className="border-amber-500/40 bg-amber-500/10 flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm">
            Administration controls (API keys, usage limits, tunnl.gg, backups) are isolated to the
            local-only admin listener on port <code>{bootstrap.admin_port}</code>.
          </div>
          <Button
            variant="amber"
            onClick={() => window.open(`http://127.0.0.1:${bootstrap.admin_port}/settings`, "_blank")}
          >
            Open Local Admin
          </Button>
        </Card>
      )}

      {isAdminPort && !adminCfg && (
        <Card className="space-y-3">
          <h2 className="font-semibold flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-emerald-400" /> Unlock Local Admin
          </h2>
          {adminErr && <p className="text-xs text-amber-300">{adminErr}</p>}
          <div className="flex gap-2">
            <Input
              type="password"
              value={adminToken}
              onChange={(e) => setAdminToken(e.target.value)}
              placeholder="Paste token from data/admin.token"
            />
            <Button onClick={() => void unlockAdmin()}>Unlock</Button>
          </div>
        </Card>
      )}

      {statusMsg && (
        <Card className="border-emerald-500/40 bg-emerald-500/10 text-sm text-emerald-300">
          {statusMsg}
        </Card>
      )}

      {isAdminPort && adminCfg && (
        <>
          {/* API Key & Mode */}
          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-emerald-400" /> Google Maps Key &amp; Mode
              </h2>
              <Badge tone={adminCfg.demo_mode ? "amber" : "emerald"}>
                {adminCfg.demo_mode ? "Demo Mode" : adminCfg.masked_api_key ?? "No Key"}
              </Badge>
            </div>
            <div className="flex gap-2">
              <Input
                type="password"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder="Replace API Key (AIza...)"
              />
              <Button disabled={!newKey.trim()} onClick={() => void runAction(updateKey)}>
                Save Key
              </Button>
            </div>
          </Card>

          {/* API Usage Monitor */}
          {usage && (
            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold flex items-center gap-2">
                  <Activity className="w-4 h-4 text-amber-400" /> Estimated API Usage ({usage.usage_month})
                </h2>
                <Badge tone="neutral">Est. Cost: ${usage.estimated_cost_usd.toFixed(2)}</Badge>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg border border-slate-800 p-3">
                  <div className="text-xs text-slate-400">Dynamic Street View (Pro)</div>
                  <div className="text-lg font-bold">
                    {usage.monthly_street_view_loads} / {usage.street_view_monthly_cap}
                  </div>
                  <div className="text-xs text-slate-400">
                    Session: {usage.session_street_view_loads} • Today: {usage.daily_street_view_loads}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 p-3">
                  <div className="text-xs text-slate-400">Dynamic Maps (Essentials)</div>
                  <div className="text-lg font-bold">
                    {usage.monthly_maps_loads} / {usage.maps_monthly_cap}
                  </div>
                  <div className="text-xs text-slate-400">
                    Session: {usage.session_maps_loads} • Today: {usage.daily_maps_loads}
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-400">{disclaimer}</p>
              <a href="https://console.cloud.google.com/google/maps-apis/quotas" className="text-xs text-emerald-500 underline">Google Cloud Console quotas and billing</a>
              <form className="grid grid-cols-2 gap-3" onSubmit={(event) => {
                event.preventDefault();
                void runAction(async () => {
                  await adminApi.updateMapsConfiguration({
                    street_view_monthly_cap: adminCfg.street_view_monthly_cap,
                    dynamic_maps_monthly_cap: adminCfg.dynamic_maps_monthly_cap,
                    warning_threshold_pct: adminCfg.warning_threshold_pct,
                    cutoff_threshold_pct: adminCfg.cutoff_threshold_pct,
                    retention_days: adminCfg.retention_days,
                  }, adminToken || undefined);
                  await loadAdminState(adminToken || undefined);
                  setStatusMsg("Usage estimate limits saved.");
                });
              }}>
                {([
                  ["street_view_monthly_cap", "Street View monthly cap", 100, 10000000],
                  ["dynamic_maps_monthly_cap", "Maps monthly cap", 100, 10000000],
                  ["warning_threshold_pct", "Warning (%)", 10, 99],
                  ["cutoff_threshold_pct", "Stop new instances (%)", 10, 100],
                  ["retention_days", "Keep match history (days)", 1, 3650],
                ] as const).map(([field, label, min, max]) => <label key={field} className="text-xs space-y-1">
                  <span>{label}</span><Input type="number" min={min} max={max} required value={adminCfg[field]}
                    onChange={(event) => setAdminCfg({ ...adminCfg, [field]: Number(event.target.value) })} />
                </label>)}
                <Button type="submit" size="sm">Save usage limits</Button>
              </form>
            </Card>
          )}

          {/* LAN & tunnl.gg Tunnel */}
          <Card className="space-y-4 scroll-mt-20" id="multiplayer-networking">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold flex items-center gap-2">
                <Globe className="w-4 h-4 text-teal-400" /> Multiplayer Networking &amp; tunnl.gg
              </h2>
              <Badge tone={adminCfg.tunnel.state === "RUNNING" ? "emerald" : "neutral"}>
                Tunnel: {adminCfg.tunnel.state}
              </Badge>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button variant="secondary" onClick={() => void runAction(toggleLan)}>
                {adminCfg.lan_enabled ? "Disable LAN Access" : `Enable LAN (${adminCfg.lan_ip})`}
              </Button>
              {adminCfg.tunnel.state === "RUNNING" ? (
                <Button variant="danger" onClick={() => void runAction(stopTunnel)}>
                  Stop tunnl.gg Tunnel
                </Button>
              ) : (
                <Button
                  disabled={!adminCfg.ssh_available}
                  onClick={() => void runAction(startTunnel)}
                >
                  Start Public Tunnel (tunnl.gg)
                </Button>
              )}
            </div>
            {adminCfg.tunnel.public_url && (
              <div className="rounded-lg bg-navy-950 p-3 text-xs font-mono text-emerald-300">
                Public URL: {adminCfg.tunnel.public_url}
              </div>
            )}
            <p className="text-xs text-slate-400">
              Free tunnl.gg tunnels expose only gameplay port {adminCfg.public_port} and impose
              upstream idle/lifetime limits. Add stable tunnel domains to your Google Maps key
              referrer allowlist.
            </p>
          </Card>

          {/* Backup & Data */}
          <Card className="space-y-3">
            <h2 className="font-semibold flex items-center gap-2">
              <Database className="w-4 h-4 text-slate-400" /> Local Data &amp; Backup
            </h2>
            <div className="flex flex-wrap gap-3">
              <Button variant="secondary" onClick={() => void runAction(exportAll)}>
                Export JSON Statistics
              </Button>
              <Button variant="secondary" onClick={() => void runAction(downloadBackup)}>Download backup</Button>
              <label className="text-sm">Restore backup
                <input type="file" accept=".sqlite,.db" aria-label="Restore SQLite backup" onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file && window.confirm("Replace local settings and statistics with this backup?")) {
                    void runAction(async () => {
                      await adminApi.restoreBackup(file, adminToken || undefined);
                      await loadAdminState(adminToken || undefined);
                      setStatusMsg("Backup restored. Reload gameplay to reconnect.");
                    });
                  }
                }} />
              </label>
              <Button
                variant="danger"
                onClick={() => {
                  if (window.confirm("Delete local player history and custom maps, and close active rooms?")) {
                    void runAction(async () => {
                      await adminApi.deleteAllData(adminToken || undefined);
                      setStatusMsg("Local player history and custom maps deleted. Reload gameplay to create a new player.");
                    });
                  }
                }}
              >
                <Trash2 className="w-4 h-4" /> Delete Local Match Data
              </Button>
            </div>
            <p className="text-xs text-slate-400">Backups contain local settings and credentials. Store them privately.</p>
          </Card>
        </>
      )}
    </div>
  );
}
