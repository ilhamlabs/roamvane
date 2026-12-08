import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowDown, ArrowRight, BarChart3, Clock3, Compass, Flag, Globe2,
  Play, Plus, Settings, SlidersHorizontal, Target, Users, Wifi, Zap,
} from "lucide-react";
import { useSessionStore } from "@/entities/session/store";
import { useRoomStore } from "@/entities/room/store";
import { publicApi } from "@/shared/api/client";
import type { GameMode, MovementMode } from "@/shared/types/game";
import { GlobeArtwork } from "@/shared/ui/GlobeArtwork";
import { Badge, Button, Card, Input } from "@/shared/ui/Primitives";

export default function HomePage() {
  const navigate = useNavigate();
  const bootstrap = useSessionStore((s) => s.bootstrap);
  const maps = useSessionStore((s) => s.maps);
  const displayName = useSessionStore((s) => s.displayName);
  const setDisplayName = useSessionStore((s) => s.setDisplayName);
  const ensureSession = useSessionStore((s) => s.ensureSession);
  const setRoom = useRoomStore((s) => s.setRoom);
  const resetMatchUi = useRoomStore((s) => s.resetMatchUi);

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

      resetMatchUi();
      setRoom(created.room);
      if (opts.multiplayer) {
        navigate(`/lobby/${created.room.id}`);
      } else {
        const started = await publicApi.startMatch(token, created.room.id);
        setRoom(started.room);
        navigate(`/game/${created.room.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start game.");
    } finally {
      setBusy(false);
    }
  }

  const quickPlay = () => void launchGame({
    mode: "QUICK_PLAY", mapId: "world", duration: 45, rounds: 5, multiplayer: false,
  });

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-6 sm:px-8 sm:py-8">
      {bootstrap && !bootstrap.configured && (
        <Card className="flex flex-col items-start justify-between gap-4 border-amber-500/40 bg-amber-500/10 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-bold text-amber-700 dark:text-amber-300">First-Time Setup Required</h2>
            <p className="muted mt-1 text-sm">Connect Google Maps or enable Demo Mode to get your first game going.</p>
          </div>
          <Button onClick={() => {
            if (isAdminPort) navigate("/setup");
            else window.open(`http://127.0.0.1:${bootstrap.admin_port}/setup`, "_blank");
          }}>Open Setup Wizard <ArrowRight className="h-4 w-4" /></Button>
        </Card>
      )}

      <section className="hero-stage relative overflow-hidden rounded-3xl border border-white/10 p-6 sm:p-10 lg:min-h-[380px]" aria-labelledby="hero-title">
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[45%] lg:block">
          <GlobeArtwork />
        </div>
        <div className="relative max-w-[660px] lg:max-w-[58%]">
          <div className="mb-6 flex items-center gap-2 font-mono text-[10px] font-semibold tracking-[0.16em] text-acid">
            <span className="h-1.5 w-1.5 rounded-full bg-acid" />
            THE WHOLE PLANET. ZERO BORING ROUNDS.
          </div>
          <h1 id="hero-title" className="display-type text-[clamp(2.2rem,4.2vw,4rem)]">
            <span className="block">Explore anywhere.</span>
            <span className="block italic text-acid">Guess everywhere.</span>
          </h1>
          <p className="mt-5 max-w-md text-sm leading-relaxed text-slate-400 sm:text-base">
            A random place. A few clues. Your best guess.<br className="hidden sm:block" />
            Drop into the world and find out how close you can get.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-4">
            <Button size="lg" disabled={busy || !bootstrap?.configured} onClick={quickPlay} data-testid="quick-play-btn">
              <Zap className="h-4 w-4" fill="currentColor" /> Start Quick Play <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
            <a href="#how-to-play" className="inline-flex items-center gap-2 text-xs font-semibold text-slate-300 transition-colors hover:text-acid">
              New here? <span className="underline underline-offset-4">How to play</span> <ArrowDown className="h-3 w-3" />
            </a>
          </div>
          <div className="mt-7 flex flex-wrap gap-5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <span className="inline-flex items-center gap-1.5"><Flag className="h-3 w-3 text-acid" />5 rounds</span>
            <span className="inline-flex items-center gap-1.5"><Clock3 className="h-3 w-3 text-acid" />45 seconds each</span>
            <span className="inline-flex items-center gap-1.5"><Globe2 className="h-3 w-3 text-acid" />One whole world</span>
          </div>
        </div>
      </section>

      {error && <Card role="alert" className="border-rose-500/40 bg-rose-500/10 text-sm text-rose-600 dark:text-rose-300">{error}</Card>}

      <section aria-labelledby="modes-title" className="space-y-5">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="eyebrow mb-1.5">FIND YOUR NEXT OBSESSION</p>
            <h2 id="modes-title" className="text-2xl font-extrabold tracking-tight">Your world. Your game.</h2>
          </div>
          <div className="flex items-center gap-3">
            <div className="player-avatar h-11 w-11 text-sm">{displayName.slice(0, 2)}</div>
            <label htmlFor="explorer-name" className="flex-1 space-y-1 sm:w-44">
              <span className="eyebrow">Explorer name</span>
              <Input id="explorer-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={32}
                placeholder="Explorer" className="py-1.5 text-xs" />
            </label>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <Card className="mode-card group">
            <div className="mb-5 flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-acid/15 text-[var(--accent)]"><Compass className="h-6 w-6" /></div>
              <Badge tone="neutral">SOLO ADVENTURE</Badge>
            </div>
            <h3 className="text-xl font-extrabold tracking-tight">The classic drop.</h3>
            <p className="muted mb-6 mt-2 text-sm leading-relaxed">Five rounds. Take your time, trust your instincts, and chase that perfect score.</p>
            <Button variant="secondary" className="mt-auto w-full justify-between" disabled={busy || !bootstrap?.configured}
              onClick={() => void launchGame({ mode: "CLASSIC", mapId: "world", duration: 120, rounds: 5, multiplayer: false })}>
              Play Classic <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Button>
          </Card>
          <Card className="mode-card group">
            <div className="mb-5 flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-300"><Users className="h-6 w-6" /></div>
              <Badge tone="neutral">BETTER TOGETHER</Badge>
            </div>
            <h3 className="text-xl font-extrabold tracking-tight">Settle it with the squad.</h3>
            <p className="muted mb-6 mt-2 text-sm leading-relaxed">Your friends. Your lobby. Find out who actually knows their way around the world.</p>
            <div className="mt-auto flex gap-2">
              <Button variant="secondary" className="flex-1" disabled={busy || !bootstrap?.configured}
                onClick={() => void launchGame({
                  mode: ["CLASSIC", "QUICK_PLAY", "PRACTICE", "COUNTRY_CHALLENGE"].includes(selectedMode) ? "PRIVATE_CLASSIC" : selectedMode,
                  mapId: selectedMap, duration: roundDuration, rounds: roundCount, multiplayer: true,
                })} data-testid="create-room-btn"><Plus className="h-4 w-4" />Create Room</Button>
              <Button variant="ghost" onClick={() => navigate("/join")}>Join <ArrowRight className="h-3.5 w-3.5" /></Button>
            </div>
          </Card>
          <Card className="mode-card group">
            <div className="mb-5 flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-300"><Target className="h-6 w-6" /></div>
              <Badge tone="neutral">NO PRESSURE</Badge>
            </div>
            <h3 className="text-xl font-extrabold tracking-tight">Wander. Learn. Repeat.</h3>
            <p className="muted mb-6 mt-2 text-sm leading-relaxed">No clock, no rush. Explore at your own pace and turn those lucky guesses into skills.</p>
            <Button variant="secondary" className="mt-auto w-full justify-between" disabled={busy || !bootstrap?.configured}
              onClick={() => void launchGame({ mode: "PRACTICE", mapId: "world", duration: 0, rounds: 5, multiplayer: false })}>
              Enter Practice <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Button>
          </Card>
        </div>
      </section>

      <Card className="space-y-6 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <SlidersHorizontal className="h-5 w-5 text-[var(--accent)]" />
            <div>
              <h2 className="text-lg font-extrabold tracking-tight">Make it your game.</h2>
              <p className="muted mt-0.5 text-xs">Pick a place, set the rules, make your next match yours.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge tone={bootstrap?.demo_mode ? "amber" : bootstrap?.configured ? "emerald" : "neutral"}>
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              {bootstrap?.demo_mode ? "Demo Mode" : bootstrap?.configured ? "Street View ready" : "Setup needed"}
            </Badge>
            <Badge tone="neutral"><Wifi className="h-3 w-3" />{bootstrap?.tunnel_url ? "Online lobby" : bootstrap?.lan_enabled ? "LAN play" : "Local play"}</Badge>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-2">
            <span className="eyebrow">Game mode</span>
            <select value={selectedMode} onChange={(e) => {
              const mode = e.target.value as GameMode;
              setSelectedMode(mode);
              if (mode === "COUNTRY_CHALLENGE" && maps.find((m) => m.id === selectedMap)?.category !== "Country") setSelectedMap("germany");
            }} className="game-field">
              <option value="CLASSIC">Classic (Single Player)</option>
              <option value="COUNTRY_CHALLENGE">Country Challenge</option>
              <option value="PRACTICE">Practice (Untimed)</option>
              <option value="CHALLENGE">Seeded Challenge</option>
              <option value="PRIVATE_CLASSIC">Private Classic</option>
              <option value="DUELS">Duels (1v1 HP)</option>
              <option value="TEAM_DUELS">Team Duels</option>
              <option value="BATTLE_ROYALE">Battle Royale</option>
            </select>
          </label>
          <label className="space-y-2">
            <span className="eyebrow">Map region</span>
            <select value={selectedMap} onChange={(e) => setSelectedMap(e.target.value)} className="game-field">
              {maps.filter((m) => selectedMode !== "COUNTRY_CHALLENGE" || m.category === "Country").map((m) => (
                <option key={m.id} value={m.id}>{m.name} ({m.category})</option>
              ))}
            </select>
          </label>
          <label className="space-y-2">
            <span className="eyebrow">Movement rules</span>
            <select value={movementMode} onChange={(e) => setMovementMode(e.target.value as MovementMode)} className="game-field">
              <option value="MOVING">Moving (Standard)</option>
              <option value="NO_MOVE">No Move</option>
              <option value="NMPZ">No Move / Pan / Zoom</option>
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-2">
              <span className="eyebrow">Rounds</span>
              <Input type="number" min={1} max={20} value={roundCount} onChange={(e) => setRoundCount(Number(e.target.value) || 5)} />
            </label>
            <label className="space-y-2">
              <span className="eyebrow">Sec / round</span>
              <Input type="number" min={15} max={300} disabled={selectedMode === "PRACTICE"}
                value={selectedMode === "PRACTICE" ? 0 : roundDuration} onChange={(e) => setRoundDuration(Number(e.target.value) || 120)} />
            </label>
          </div>
        </div>
        {selectedMode === "CHALLENGE" && <label className="block max-w-xs space-y-2 text-sm">
          <span className="eyebrow">Challenge seed</span><Input type="number" value={seed} min={0} max={2147483647} onChange={(event) => setSeed(Number(event.target.value))} />
          <span className="muted text-xs">Share this seed and settings to play the same sequence. Live panorama availability can change.</span>
        </label>}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--line)] pt-5">
          <Button disabled={busy || !bootstrap?.configured} onClick={() => void launchGame({
            mode: selectedMode, mapId: selectedMap, duration: roundDuration, rounds: roundCount,
            multiplayer: ["PRIVATE_CLASSIC", "DUELS", "TEAM_DUELS", "BATTLE_ROYALE"].includes(selectedMode),
          })} data-testid="launch-custom-btn"><Play className="h-4 w-4" fill="currentColor" />Launch Match</Button>
          <div className="flex flex-wrap items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => navigate("/statistics")}><BarChart3 className="h-3.5 w-3.5" />Your stats &amp; maps</Button>
            <Button variant="ghost" size="sm" onClick={() => {
              if (isAdminPort) navigate("/settings");
              else if (bootstrap) window.open(`http://127.0.0.1:${bootstrap.admin_port}/settings`, "_blank");
            }}><Settings className="h-3.5 w-3.5" />Host settings</Button>
          </div>
        </div>
      </Card>

      <section id="how-to-play" aria-label="How to play" className="grid gap-5 pb-2 sm:grid-cols-3">
        {[
          { icon: Compass, title: "Look around.", text: "Road signs, landscapes, tiny details. Every place has a tell." },
          { icon: Target, title: "Trust your pin.", text: "Find your spot on the satellite map and lock in your guess." },
          { icon: Flag, title: "Run it back.", text: "See how close you got. Learn something. Play another round." },
        ].map(({ icon: Icon, title, text }, index) => (
          <div key={title} className="flex gap-3">
            <span className="muted pt-0.5 font-mono text-[10px]">0{index + 1}</span>
            <div>
              <h3 className="mb-1 flex items-center gap-2 text-sm font-bold"><Icon className="h-3.5 w-3.5 text-[var(--accent)]" />{title}</h3>
              <p className="muted max-w-xs text-xs leading-relaxed">{text}</p>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
