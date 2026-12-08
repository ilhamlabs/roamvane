import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight, Check, ChevronDown, Clock3, Compass, Flag, Footprints, Globe2,
  Dice5, LoaderCircle, Play, Rotate3d, ScanEye, SlidersHorizontal, Sparkles, Target, Users, Zap,
} from "lucide-react";
import { useSessionStore } from "@/entities/session/store";
import { useRoomStore } from "@/entities/room/store";
import { useBrowserMapsKeyStore } from "@/entities/maps-key/store";
import { publicApi } from "@/shared/api/client";
import type { GameMode, MovementMode } from "@/shared/types/game";
import { PLAY_STYLES } from "@/shared/lib/playStyles";
import { readPlaySetup, savePlaySetup, type PlaySetup } from "@/shared/lib/playSetup";
import { clientMapsKey } from "@/shared/lib/maps/clientKey";
import { GlobeArtwork } from "@/shared/ui/GlobeArtwork";
import { Badge, Button, Card, Input, cn } from "@/shared/ui/Primitives";

const SOLO_MODES: { mode: GameMode; label: string; detail: string; icon: typeof Zap }[] = [
  { mode: "QUICK_PLAY", label: "Quick Play", detail: "45s · a little chaos", icon: Zap },
  { mode: "CLASSIC", label: "Classic", detail: "2 min · find your clues", icon: Compass },
  { mode: "PRACTICE", label: "Practice", detail: "No timer · just vibes", icon: Target },
];
const SOLO_FORMATS: { mode: GameMode; label: string }[] = [
  { mode: "QUICK_PLAY", label: "Quick Play" },
  { mode: "CLASSIC", label: "Classic" },
  { mode: "PRACTICE", label: "Practice" },
  { mode: "COUNTRY_CHALLENGE", label: "Country Challenge" },
  { mode: "CHALLENGE", label: "Seeded Challenge" },
];
const ROOM_FORMATS: { mode: GameMode; label: string }[] = [
  { mode: "PRIVATE_CLASSIC", label: "Private Classic" },
  { mode: "DUELS", label: "Duels (1v1 HP)" },
  { mode: "TEAM_DUELS", label: "Team Duels" },
  { mode: "BATTLE_ROYALE", label: "Battle Royale" },
];

export default function HomePage() {
  const navigate = useNavigate();
  const bootstrap = useSessionStore((s) => s.bootstrap);
  const maps = useSessionStore((s) => s.maps);
  const displayName = useSessionStore((s) => s.displayName);
  const setDisplayName = useSessionStore((s) => s.setDisplayName);
  const ensureSession = useSessionStore((s) => s.ensureSession);
  const setRoom = useRoomStore((s) => s.setRoom);
  const resetMatchUi = useRoomStore((s) => s.resetMatchUi);
  const browserKey = useBrowserMapsKeyStore((s) => s.apiKey);
  const needsKey = Boolean(bootstrap && !bootstrap.demo_mode && !clientMapsKey(bootstrap, browserKey));

  const [savedSetup] = useState(readPlaySetup);
  const [withFriends, setWithFriends] = useState(savedSetup.withFriends);
  const [soloMode, setSoloMode] = useState<GameMode>(savedSetup.soloMode);
  const [roomMode, setRoomMode] = useState<GameMode>(savedSetup.roomMode);
  const [selectedMap, setSelectedMap] = useState(savedSetup.selectedMap);
  const [movementMode, setMovementMode] = useState<MovementMode>(savedSetup.movementMode);
  const [roundCount, setRoundCount] = useState(savedSetup.roundCount);
  const [roundDuration, setRoundDuration] = useState(savedSetup.roundDuration);
  const [seed, setSeed] = useState(savedSetup.seed);
  const [shuffled, setShuffled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedMode = withFriends ? roomMode : soloMode;
  const formats = withFriends ? ROOM_FORMATS : SOLO_FORMATS;
  const formatLabel = formats.find(({ mode }) => mode === selectedMode)?.label;
  const countries = maps.filter((map) => map.category === "Country" && map.candidate_count > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  const regions = maps.filter((map) => map.id !== "world" && map.category !== "Country");
  const selectedCountry = countries.some((map) => map.id === selectedMap);
  const mapScope = selectedMap === "world" ? "worldwide" : selectedCountry ? "country" : "region";
  const selectedMapName = maps.find((map) => map.id === selectedMap)?.name ?? "Worldwide";

  useEffect(() => {
    savePlaySetup({ withFriends, soloMode, roomMode, selectedMap, movementMode, roundCount, roundDuration, seed } as PlaySetup);
  }, [withFriends, soloMode, roomMode, selectedMap, movementMode, roundCount, roundDuration, seed]);

  useEffect(() => {
    if (maps.length > 0 && !maps.some((map) => map.id === selectedMap)) {
      setSelectedMap("world");
      if (soloMode === "COUNTRY_CHALLENGE") setSoloMode("CLASSIC");
    }
  }, [maps, selectedMap, soloMode]);

  function shuffleDestination() {
    const pool = maps.filter((map) => map.candidate_count > 0 && map.id !== selectedMap
      && (map.id === "world" || map.category === "Country"));
    const next = pool[Math.floor(Math.random() * pool.length)];
    if (!next) return;
    setSelectedMap(next.id);
    if (next.category !== "Country" && soloMode === "COUNTRY_CHALLENGE") setSoloMode("CLASSIC");
    setShuffled(true);
  }

  function chooseScope(scope: "worldwide" | "country" | "region") {
    if (scope === "country") {
      setSelectedMap(countries.find((map) => map.id === "germany")?.id ?? countries[0]?.id ?? "world");
    } else {
      setSelectedMap(scope === "worldwide" ? "world" : regions[0]?.id ?? "world");
      if (soloMode === "COUNTRY_CHALLENGE") setSoloMode("CLASSIC");
    }
  }

  function chooseMode(mode: GameMode) {
    if (withFriends) setRoomMode(mode);
    else setSoloMode(mode);
    setRoundCount(5);
    setRoundDuration(mode === "QUICK_PLAY" ? 45 : 120);
    if (mode === "COUNTRY_CHALLENGE" && !selectedCountry) chooseScope("country");
  }

  function chooseCompany(friends: boolean) {
    setWithFriends(friends);
    setRoundDuration(!friends && soloMode === "QUICK_PLAY" ? 45 : 120);
  }

  const isAdminPort = bootstrap && window.location.port === String(bootstrap.admin_port);

  async function launchGame() {
    if (needsKey) { navigate("/setup"); return; }
    setBusy(true);
    setError(null);
    try {
      const token = await ensureSession();
      const created = await publicApi.createRoom(token, {
        mode: selectedMode,
        map_id: selectedMap,
        round_count: roundCount,
        round_duration_sec: selectedMode === "PRACTICE" ? 0 : roundDuration,
        movement_mode: movementMode,
        max_players: withFriends ? (selectedMode === "DUELS" ? 2 : 20) : 1,
        is_multiplayer: withFriends,
        seed: selectedMode === "CHALLENGE" ? seed : undefined,
      });
      resetMatchUi();
      setRoom(created.room);
      if (withFriends) {
        navigate(`/lobby/${created.room.id}`);
      } else {
        const started = await publicApi.startMatch(token, created.room.id);
        setRoom(started.room);
        navigate(`/game/${created.room.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't start your game. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="home-screen mx-auto max-w-7xl space-y-6 px-4 py-5 sm:px-8 sm:py-8">
      {bootstrap && !bootstrap.configured && (
        <Card className="flex flex-col items-start justify-between gap-4 border-amber-500/40 bg-amber-500/10 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-bold text-amber-700 dark:text-amber-300">One stop before your first drop</h2>
            <p className="muted mt-1 text-sm">Connect Google Maps or try Demo Mode to start playing.</p>
          </div>
          <Button onClick={() => {
            if (isAdminPort) navigate("/setup");
            else window.open(`http://127.0.0.1:${bootstrap.admin_port}/setup`, "_blank");
          }}>Open Setup Wizard <ArrowRight className="h-4 w-4" /></Button>
        </Card>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[0.85fr_1.15fr] lg:gap-7">
        <section className="hero-stage playground-hero relative overflow-hidden rounded-[1.75rem] p-6 sm:p-8 lg:sticky lg:top-20" aria-labelledby="hero-title">
          <div className="pointer-events-none absolute -right-14 top-5 h-52 w-60 opacity-30 sm:hidden"><GlobeArtwork /></div>
          <div className="relative z-10">
            <span className="passport-sticker inline-flex items-center gap-2 rounded-full bg-[#d7c3ff] px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-[#37244e]">
              <Sparkles className="h-3.5 w-3.5" /> No passport required
            </span>
            <h1 id="hero-title" className="display-type mt-5 text-[clamp(2.5rem,4.1vw,3.75rem)]">
              Big world.<br /><span className="italic text-acid">Wild guesses.</span>
            </h1>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-slate-300">
              Get dropped somewhere on Earth.<br className="hidden sm:block" /> Look for clues. Pin your best guess.
            </p>
          </div>
          <div className="relative -mx-4 -mb-5 -mt-2 hidden h-[300px] sm:block lg:h-[320px]">
            <GlobeArtwork />
          </div>
          <a href="#how-to-play" className="relative z-10 mt-5 inline-flex items-center gap-2 text-xs font-semibold text-slate-300 underline decoration-white/30 underline-offset-4 hover:text-acid lg:mt-0">
            First time? Here’s the 10-second guide <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </section>

        <form id="play-settings" className="surface play-launcher overflow-hidden rounded-[1.75rem] p-5 sm:p-6"
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy && bootstrap?.configured) void launchGame();
          }}>
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <p className="eyebrow mb-1">PICK YOUR ADVENTURE</p>
              <h2 className="text-2xl font-black tracking-tight">Ready to roam?</h2>
              <p className="muted mt-1 text-[11px]">Your last setup stays on this browser.</p>
            </div>
            {bootstrap?.demo_mode && <Badge tone="amber" className="shrink-0 whitespace-nowrap">Demo Mode</Badge>}
          </div>

          <fieldset className="company-switch mb-5 grid grid-cols-2 gap-1 rounded-2xl p-1" aria-label="Play with">
            {[
              { friends: false, label: "Solo", icon: Compass },
              { friends: true, label: "With friends", icon: Users },
            ].map(({ friends, label, icon: Icon }) => (
              <label key={label} className={cn("company-choice relative flex cursor-pointer items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold transition-all focus-within:ring-2 focus-within:ring-[var(--accent)]", withFriends === friends && "is-selected")}>
                <input type="radio" name="company" checked={withFriends === friends} onChange={() => chooseCompany(friends)} className="sr-only" />
                <Icon className="h-4 w-4" />{label}
              </label>
            ))}
          </fieldset>

          {withFriends ? (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-violet-500/10 px-4 py-3 text-xs">
              <span className="font-semibold">Your room. Your favorite people.</span>
              <Link to="/join" className="inline-flex items-center gap-1 font-bold text-violet-700 underline underline-offset-4 dark:text-violet-300">Got an invite? Join <ArrowRight className="h-3 w-3" /></Link>
            </div>
          ) : (
            <fieldset className="mb-5" aria-label="Game pace">
              <legend className="sr-only">Game pace</legend>
              <div className="grid grid-cols-3 gap-2">
                {SOLO_MODES.map(({ mode, label, detail, icon: Icon }) => (
                  <label key={mode} className={cn("pace-choice relative cursor-pointer rounded-xl border p-3 transition-all focus-within:ring-2 focus-within:ring-[var(--accent)]", soloMode === mode && "is-selected")}>
                    <input type="radio" name="game-pace" checked={soloMode === mode} onChange={() => chooseMode(mode)} className="sr-only" />
                    <Icon className="mb-2 h-5 w-5" />
                    <span className="block text-xs font-extrabold sm:text-sm">{label}</span>
                    <span className="muted mt-1 hidden text-[10px] sm:block">{detail}</span>
                    {soloMode === mode && <Check className="absolute right-2 top-2 h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <fieldset className="mb-5">
            <legend className="mb-2.5 flex items-center gap-2 text-xs font-bold"><Globe2 className="h-4 w-4 text-[var(--accent)]" />Where to play</legend>
            <button type="button" className="shuffle-button mb-3 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[var(--line)] px-2.5 py-1.5 text-[11px] font-bold"
              onClick={shuffleDestination} disabled={maps.length < 2}><Dice5 className="h-3.5 w-3.5" />Surprise me</button>
            <div className="flex flex-wrap gap-2">
              {[
                { value: "worldwide", title: "Worldwide", disabled: false },
                { value: "country", title: "Specific country", disabled: countries.length === 0 },
                { value: "region", title: "Regions & custom", disabled: regions.length === 0 },
              ].map(({ value, title, disabled }) => (
                <label key={value} className={cn("scope-choice inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-semibold transition-colors focus-within:ring-2 focus-within:ring-[var(--accent)]", mapScope === value && "is-selected", disabled && "cursor-not-allowed opacity-50")}>
                  <input type="radio" name="map-scope" value={value} checked={mapScope === value} disabled={disabled}
                    onChange={() => chooseScope(value as "worldwide" | "country" | "region")} className="sr-only" />
                  {mapScope === value && <Check className="h-3 w-3" aria-hidden="true" />}{title}
                </label>
              ))}
            </div>
            {mapScope === "country" && <label className="mt-3 block">
              <span className="sr-only">Country</span>
              <select className="game-field" value={selectedMap} onChange={(event) => setSelectedMap(event.target.value)}>
                {countries.map((map) => <option key={map.id} value={map.id}>{map.name}</option>)}
              </select>
            </label>}
            {mapScope === "region" && <label className="mt-3 block">
              <span className="sr-only">Region or custom map</span>
              <select className="game-field" value={selectedMap} onChange={(event) => setSelectedMap(event.target.value)}>
                {regions.map((map) => <option key={map.id} value={map.id}>{map.name}</option>)}
              </select>
            </label>}
            {shuffled && <p className="mt-2 text-[11px] font-semibold text-[var(--accent)]" role="status">Next stop: {selectedMapName}</p>}
          </fieldset>

          <fieldset>
            <legend className="mb-2.5 flex items-center gap-2 text-xs font-bold"><Footprints className="h-4 w-4 text-[var(--accent)]" />How to explore</legend>
            <div className="grid grid-cols-3 gap-2">
              {PLAY_STYLES.map(({ mode, label, description }) => {
                const Icon = { MOVING: Footprints, NO_MOVE: Rotate3d, NMPZ: ScanEye }[mode];
                const hint = { MOVING: "Walk & look around", NO_MOVE: "Look around, stay put", NMPZ: "One view. Good luck!" }[mode];
                return <label key={mode} title={description} className={cn("explore-choice relative cursor-pointer rounded-xl border p-3 transition-colors focus-within:ring-2 focus-within:ring-[var(--accent)]", movementMode === mode && "is-selected")}>
                  <input type="radio" name="play-style" value={mode} checked={movementMode === mode} onChange={() => setMovementMode(mode)} className="sr-only" />
                  <Icon className="mb-2 h-5 w-5" />
                  <span className="block text-[11px] font-extrabold sm:text-xs">{label}</span>
                  <span className="muted mt-1 hidden text-[10px] leading-relaxed sm:block">{hint}</span>
                  {movementMode === mode && <Check className="absolute right-2 top-2 h-3.5 w-3.5 text-violet-700 dark:text-violet-300" aria-hidden="true" />}
                </label>;
              })}
            </div>
            <p className="muted mt-2.5 min-h-4 text-[11px]" aria-live="polite">{PLAY_STYLES.find(({ mode }) => mode === movementMode)?.description}</p>
          </fieldset>

          <details className="game-options group mt-4 border-t border-[var(--line)]">
            <summary className="flex cursor-pointer list-none items-center gap-2 py-4 text-xs font-semibold">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--muted)]" /><span>More game options</span>
              <span className="muted ml-auto text-[10px]">{formatLabel}</span>
              <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
            </summary>
            <div className="space-y-4 pb-5">
              <label className="block space-y-1.5">
                <span className="eyebrow">Game mode</span>
                <select value={selectedMode} onChange={(event) => chooseMode(event.target.value as GameMode)} className="game-field">
                  {formats.map(({ mode, label }) => <option key={mode} value={mode}>{label}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1.5">
                  <span className="eyebrow">Rounds</span>
                  <Input type="number" min={1} max={20} value={roundCount} onChange={(event) => setRoundCount(Number(event.target.value) || 5)} />
                </label>
                <label className="space-y-1.5">
                  <span className="eyebrow">Seconds per round</span>
                  <Input type="number" min={15} max={300} disabled={selectedMode === "PRACTICE"}
                    value={selectedMode === "PRACTICE" ? 0 : roundDuration} onChange={(event) => setRoundDuration(Number(event.target.value) || 120)} />
                </label>
              </div>
              {selectedMode === "CHALLENGE" && <div className="space-y-1.5">
                <label htmlFor="challenge-seed" className="eyebrow">Challenge seed</label>
                <Input id="challenge-seed" aria-describedby="seed-help" type="number" value={seed} min={0} max={2147483647} onChange={(event) => setSeed(Number(event.target.value))} />
                <p id="seed-help" className="muted text-xs">Same seed and settings, same sequence. Panorama availability can change.</p>
              </div>}
              <label className="block space-y-1.5">
                <span className="eyebrow">Explorer name</span>
                <Input value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={32} placeholder="Explorer" />
              </label>
            </div>
          </details>

          {error && <div role="alert" className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-300">{error}</div>}
          <div className="launch-actions">
          <Button type="submit" size="lg" className="start-adventure w-full py-3.5 text-base" disabled={busy || !bootstrap?.configured}
            data-testid="start-game-btn">
            {busy ? <><LoaderCircle className="h-5 w-5 animate-spin" />Getting your game ready…</> : <>
              {withFriends ? <Users className="h-5 w-5" /> : <Play className="h-4 w-4" fill="currentColor" />}
              {needsKey ? "Add your Maps key" : withFriends ? "Create Room" : "Let's play"}<ArrowRight className="ml-auto h-5 w-5" />
            </>}
          </Button>
          {needsKey && <p className="setup-hint muted mt-3 text-center text-xs">One quick setup. Your key stays in this browser.</p>}
          <div className="muted mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px]" aria-live="polite">
            <span className="inline-flex items-center gap-1.5"><Flag className="h-3 w-3" />{roundCount} {roundCount === 1 ? "round" : "rounds"}</span>
            <span className="inline-flex items-center gap-1.5"><Clock3 className="h-3 w-3" />{selectedMode === "PRACTICE" ? "No timer. No pressure." : `${roundDuration}s per round`}</span>
            <span className="max-w-40 truncate">{selectedMapName}</span>
          </div>
          </div>
        </form>
      </div>

      <section id="how-to-play" aria-label="How to play" className="grid gap-3 sm:grid-cols-3">
        {[
          { icon: ScanEye, title: "Spot the clues.", text: "Road signs. Mountains. That one suspicious palm tree.", color: "bg-[#d7c3ff] text-[#37244e]" },
          { icon: Target, title: "Drop your pin.", text: "Pick a spot on the map. Trust your geography brain.", color: "bg-[#cefa69] text-[#243314]" },
          { icon: Flag, title: "Chase the score.", text: "Closer guesses, more points. There’s always another round.", color: "bg-[#ffbed5] text-[#68243e]" },
        ].map(({ icon: Icon, title, text, color }, index) => (
          <div key={title} className="howto-step flex items-start gap-3 rounded-2xl px-3 py-4 sm:px-4">
            <span className={cn("flex h-10 w-10 shrink-0 -rotate-6 items-center justify-center rounded-xl", color)}><Icon className="h-5 w-5" /></span>
            <div>
              <h3 className="text-xs font-extrabold"><span className="muted mr-1.5 font-mono text-[10px]">0{index + 1}</span>{title}</h3>
              <p className="muted mt-1 text-[11px] leading-relaxed">{text}</p>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
