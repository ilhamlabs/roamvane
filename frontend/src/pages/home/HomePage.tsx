import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Compass,
  Globe2,
  Play,
  PlusCircle,
  Settings,
  BarChart3,
  Users,
  Zap,
  ShieldCheck,
  Wifi,
} from "lucide-react";
import { useSessionStore } from "@/entities/session/store";
import { publicApi } from "@/shared/api/client";
import type { GameMode, MovementMode } from "@/shared/types/game";
import { Badge, Button, Card, Input } from "@/shared/ui/Primitives";

export default function HomePage() {
  const navigate = useNavigate();
  const bootstrap = useSessionStore((s) => s.bootstrap);
  const maps = useSessionStore((s) => s.maps);
  const displayName = useSessionStore((s) => s.displayName);
  const setDisplayName = useSessionStore((s) => s.setDisplayName);
  const ensureSession = useSessionStore((s) => s.ensureSession);

  const [selectedMode, setSelectedMode] = useState<GameMode>("CLASSIC");
  const [selectedMap, setSelectedMap] = useState("world");
  const [movementMode, setMovementMode] = useState<MovementMode>("MOVING");
  const [roundCount, setRoundCount] = useState(5);
  const [roundDuration, setRoundDuration] = useState(120);
  const [seed, setSeed] = useState(42);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAdminPort =
    bootstrap && window.location.port === String(bootstrap.admin_port);

  async function launchGame(opts: {
    mode: GameMode;
    mapId: string;
    duration: number;
    rounds: number;
    multiplayer: boolean;
  }) {
    setBusy(true);
    setError(null);
    try {
      const token = await ensureSession();
      const created = await publicApi.createRoom(token, {
        mode: opts.mode,
        map_id: opts.mapId,
        round_count: opts.rounds,
        round_duration_sec: opts.mode === "PRACTICE" ? 0 : opts.duration,
        movement_mode: movementMode,
        max_players: opts.multiplayer ? (opts.mode === "DUELS" ? 2 : 20) : 1,
        is_multiplayer: opts.multiplayer,
        seed: opts.mode === "CHALLENGE" ? seed : undefined,
      });

      if (opts.multiplayer) {
        navigate(`/lobby/${created.room.id}`);
      } else {
        await publicApi.startMatch(token, created.room.id);
        navigate(`/game/${created.room.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start game.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-8">
      {/* Unconfigured Banner */}
      {bootstrap && !bootstrap.configured && (
        <Card className="border-amber-500/50 bg-amber-500/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold text-amber-300">First-Time Setup Required</h2>
            <p className="text-sm text-slate-300">
              Configure your Google Maps JavaScript API key (or enable Demo Mode) on the local
              administration listener before starting Street View matches.
            </p>
          </div>
          <Button
            variant="amber"
            onClick={() => {
              if (isAdminPort) {
                navigate("/setup");
              } else {
                window.open(`http://127.0.0.1:${bootstrap.admin_port}/setup`, "_blank");
              }
            }}
          >
            Open Setup Wizard
          </Button>
        </Card>
      )}

      {/* Hero Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Badge tone={bootstrap?.demo_mode ? "amber" : "emerald"}>
              {bootstrap?.demo_mode ? "Demo Mode" : "Google Street View Ready"}
            </Badge>
            <Badge tone="neutral">
              <Wifi className="w-3 h-3" />
              {bootstrap?.tunnel_url
                ? "Public Tunnel Active"
                : bootstrap?.lan_enabled
                  ? "LAN Enabled"
                  : "Local Only"}
            </Badge>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">
            Explore anywhere. <span className="text-emerald-400">Guess everywhere.</span>
          </h1>
          <p className="text-slate-600 dark:text-slate-400 max-w-2xl text-sm sm:text-base">
            Self-hosted geography guessing powered by your own Google Maps API key. Zero central
            servers, local statistics, and private LAN or tunnl.gg multiplayer.
          </p>
        </div>

        <Card className="w-full md:w-72 space-y-2">
          <label className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Explorer Name
          </label>
          <Input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={32}
            placeholder="Explorer"
          />
        </Card>
      </div>

      {error && (
        <Card className="border-rose-500/50 bg-rose-500/10 text-sm text-rose-300">{error}</Card>
      )}

      {/* Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="flex flex-col justify-between gap-4 border-emerald-500/30">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-emerald-400 font-semibold">
              <Zap className="w-5 h-5" /> Quick Play
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Jump straight into 5 fast worldwide rounds (45s each).
            </p>
          </div>
          <Button
            size="lg"
            disabled={busy}
            onClick={() =>
              void launchGame({
                mode: "QUICK_PLAY",
                mapId: "world",
                duration: 45,
                rounds: 5,
                multiplayer: false,
              })
            }
            data-testid="quick-play-btn"
          >
            <Play className="w-4 h-4" /> Start Quick Play
          </Button>
        </Card>

        <Card className="flex flex-col justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-teal-400 font-semibold">
              <Users className="w-5 h-5" /> Host Multiplayer
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Create a private room for Classic, Duels, Team Duels, or Battle Royale.
            </p>
          </div>
          <Button
            variant="secondary"
            size="lg"
            disabled={busy}
            onClick={() =>
              void launchGame({
                mode:
                  selectedMode === "CLASSIC" ||
                  selectedMode === "QUICK_PLAY" ||
                  selectedMode === "PRACTICE" ||
                  selectedMode === "COUNTRY_CHALLENGE"
                    ? "PRIVATE_CLASSIC"
                    : selectedMode,
                mapId: selectedMap,
                duration: roundDuration,
                rounds: roundCount,
                multiplayer: true,
              })
            }
            data-testid="create-room-btn"
          >
            <PlusCircle className="w-4 h-4" /> Create Multiplayer Room
          </Button>
        </Card>

        <Card className="flex flex-col justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-amber-400 font-semibold">
              <Compass className="w-5 h-5" /> Join Room
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Enter a 6-character room code and invitation token from a host.
            </p>
          </div>
          <Button variant="amber" size="lg" onClick={() => navigate("/join")}>
            Join Multiplayer Room
          </Button>
        </Card>
      </div>

      {/* Match Customizer */}
      <Card className="space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Globe2 className="w-5 h-5 text-emerald-400" /> Custom Single-Player &amp; Mode Builder
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <label className="space-y-1.5 text-sm">
            <span className="text-slate-400 font-medium">Game Mode</span>
            <select
              value={selectedMode}
              onChange={(e) => {
                const mode = e.target.value as GameMode;
                setSelectedMode(mode);
                if (mode === "COUNTRY_CHALLENGE" && maps.find((m) => m.id === selectedMap)?.category !== "Country") {
                  setSelectedMap("germany");
                }
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-navy-950"
            >
              <option value="CLASSIC">Classic (Single Player)</option>
              <option value="COUNTRY_CHALLENGE">Country Challenge</option>
              <option value="PRACTICE">Practice (Untimed)</option>
              <option value="CHALLENGE">Seeded Challenge</option>
              <option value="PRIVATE_CLASSIC">Private Classic (Multiplayer)</option>
              <option value="DUELS">Duels (1v1 HP)</option>
              <option value="TEAM_DUELS">Team Duels</option>
              <option value="BATTLE_ROYALE">Battle Royale</option>
            </select>
          </label>

          <label className="space-y-1.5 text-sm">
            <span className="text-slate-400 font-medium">Map Region</span>
            <select
              value={selectedMap}
              onChange={(e) => setSelectedMap(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-navy-950"
            >
              {maps.filter((m) => selectedMode !== "COUNTRY_CHALLENGE" || m.category === "Country").map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.category})
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 text-sm">
            <span className="text-slate-400 font-medium">Movement Rules</span>
            <select
              value={movementMode}
              onChange={(e) => setMovementMode(e.target.value as MovementMode)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-navy-950"
            >
              <option value="MOVING">Moving (Standard)</option>
              <option value="NO_MOVE">No Move</option>
              <option value="NMPZ">NMPZ (No Move/Pan/Zoom)</option>
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1.5 text-sm">
              <span className="text-slate-400 font-medium">Rounds</span>
              <Input
                type="number"
                min={1}
                max={20}
                value={roundCount}
                onChange={(e) => setRoundCount(Number(e.target.value) || 5)}
              />
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="text-slate-400 font-medium">Sec/Round</span>
              <Input
                type="number"
                min={15}
                max={300}
                disabled={selectedMode === "PRACTICE"}
                value={selectedMode === "PRACTICE" ? 0 : roundDuration}
                onChange={(e) => setRoundDuration(Number(e.target.value) || 120)}
              />
            </label>
          </div>
        </div>

        {selectedMode === "CHALLENGE" && <label className="block max-w-xs space-y-2 text-sm">
          <span>Challenge seed</span><Input type="number" value={seed} min={0} max={2147483647}
            onChange={(event) => setSeed(Number(event.target.value))} />
          <span className="text-xs text-slate-400">Share this seed and the match settings for the same candidate sequence. Live panorama availability can change.</span>
        </label>}
        <div className="flex flex-wrap gap-3">
          <Button
            disabled={busy}
            onClick={() =>
              void launchGame({
                mode: selectedMode,
                mapId: selectedMap,
                duration: roundDuration,
                rounds: roundCount,
                multiplayer: ["PRIVATE_CLASSIC", "DUELS", "TEAM_DUELS", "BATTLE_ROYALE"].includes(
                  selectedMode,
                ),
              })
            }
            data-testid="launch-custom-btn"
          >
            <Play className="w-4 h-4" /> Launch Match
          </Button>
          <Button variant="secondary" onClick={() => navigate("/statistics")}>
            <BarChart3 className="w-4 h-4" /> Statistics &amp; Custom Maps
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              if (isAdminPort) {
                navigate("/settings");
              } else if (bootstrap) {
                window.open(`http://127.0.0.1:${bootstrap.admin_port}/settings`, "_blank");
              }
            }}
          >
            <Settings className="w-4 h-4" /> Local Admin &amp; API Usage
          </Button>
        </div>
      </Card>

      {/* Footer / Independence Disclaimer */}
      <footer className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-500 border-t border-slate-200 dark:border-slate-800 pt-4">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-500" />
          Roamvane (MIT License) — Independent project, not affiliated with Google LLC or GeoGuessr.
        </span>
        <span>Local Admin Listener: 127.0.0.1:{bootstrap?.admin_port ?? 3001}</span>
      </footer>
    </div>
  );
}
