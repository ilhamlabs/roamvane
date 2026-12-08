import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Check, Copy, LogOut, RotateCcw, Sparkles, Trophy, Users } from "lucide-react";
import { useRoomStore } from "@/entities/room/store";
import { useSessionStore } from "@/entities/session/store";
import { useBrowserMapsKeyStore } from "@/entities/maps-key/store";
import { useRoomController } from "@/features/room-session/useRoomController";
import { useMapsRuntime } from "@/features/room-session/useMapsRuntime";
import { useSaveGuessSelection } from "@/features/room-session/useSaveGuessSelection";
import { publicApi } from "@/shared/api/client";
import { createDemoMapsBundle } from "@/shared/lib/maps/demoMapsAdapter";
import { createGoogleMapsBundle } from "@/shared/lib/maps/googleMapsAdapter";
import { clientMapsKey } from "@/shared/lib/maps/clientKey";
import { gameModeLabel } from "@/shared/lib/gameFeedback";
import { Celebration } from "@/shared/ui/Celebration";
import { Badge, Button, Card, cn, formatDistance } from "@/shared/ui/Primitives";
import { GuessingMapPane } from "@/widgets/guessing-map/GuessingMapPane";
import { RoundTimer } from "@/widgets/round-timer/RoundTimer";
import { Scoreboard } from "@/widgets/scoreboard/Scoreboard";
import { StreetViewPane } from "@/widgets/street-view/StreetViewPane";
import { RoundRecap } from "@/widgets/round-recap/RoundRecap";

export default function GamePage() {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();

  const bootstrap = useSessionStore((s) => s.bootstrap);
  const maps = useSessionStore((s) => s.maps);
  const playerId = useSessionStore((s) => s.playerId);
  const sessionToken = useSessionStore((s) => s.sessionToken);
  const browserKey = useBrowserMapsKeyStore((s) => s.apiKey);

  const room = useRoomStore((s) => s.room);
  const wsState = useRoomStore((s) => s.wsState);
  const pendingGuess = useRoomStore((s) => s.pendingGuess);
  const hasSubmittedGuess = useRoomStore((s) => s.hasSubmittedGuess);
  const lastRoundResult = useRoomStore((s) => s.lastRoundResult);
  const matchStandings = useRoomStore((s) => s.matchStandings);
  const errorBanner = useRoomStore((s) => s.errorBanner);
  const setPendingGuess = useRoomStore((s) => s.setPendingGuess);
  const setHasSubmittedGuess = useRoomStore((s) => s.setHasSubmittedGuess);
  const setRoom = useRoomStore((s) => s.setRoom);
  const setRoundResult = useRoomStore((s) => s.setRoundResult);
  const setErrorBanner = useRoomStore((s) => s.setErrorBanner);
  const resetMatchUi = useRoomStore((s) => s.resetMatchUi);

  const [showBoard, setShowBoard] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [copiedScore, setCopiedScore] = useState(false);

  useEffect(() => { setCopiedScore(false); }, [room?.match?.match_id]);

  const adapter = useMemo(
    () => (bootstrap?.demo_mode ? createDemoMapsBundle() : createGoogleMapsBundle()),
    [bootstrap?.demo_mode],
  );
  const { sendWs } = useRoomController(roomId, adapter);
  useSaveGuessSelection();
  const mapsReady = useMapsRuntime(adapter, bootstrap, sessionToken, setErrorBanner);
  const activeRoomId = room?.id;
  const activeRoundId = room?.match?.current_round?.round_id;

  const handleSubmitGuess = useCallback(async () => {
    if (!activeRoomId || !activeRoundId || !pendingGuess || hasSubmittedGuess || !sessionToken) return;
    try {
      const res = await publicApi.submitGuess(
        sessionToken,
        activeRoomId,
        activeRoundId,
        pendingGuess.lat,
        pendingGuess.lng,
      );
      setHasSubmittedGuess(true);
      setRoom(res.room);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to submit guess.");
    }
  }, [
    hasSubmittedGuess,
    pendingGuess,
    activeRoomId,
    activeRoundId,
    sessionToken,
    setErrorBanner,
    setHasSubmittedGuess,
    setRoom,
  ]);

  // Keyboard shortcut: Space submits guess when pinned
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && !e.repeat && room?.match?.status === "ROUND_ACTIVE" && pendingGuess && !hasSubmittedGuess) {
        const target = e.target as HTMLElement | null;
        if (target?.isContentEditable || target?.closest("input, textarea, select, button, a")) return;
        e.preventDefault();
        void handleSubmitGuess();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSubmitGuess, hasSubmittedGuess, pendingGuess, room?.match?.status]);

  async function handleNextRound() {
    if (!room || !sessionToken || advancing) return;
    setAdvancing(true);
    try {
      const updated = await publicApi.nextRound(sessionToken, room.id);
      setRoom(updated.room);
      setRoundResult(null);
      setPendingGuess(null);
      setHasSubmittedGuess(false);
    } catch (error) {
      setErrorBanner(error instanceof Error ? error.message : "Unable to advance round.");
    } finally { setAdvancing(false); }
  }

  async function handleExit() {
    if (room && sessionToken) {
      await publicApi.leaveRoom(sessionToken, room.id);
    }
    navigate("/");
  }

  async function handleReplay() {
    if (!room || !sessionToken || restarting) return;
    setRestarting(true);
    try {
      const updated = await publicApi.startMatch(sessionToken, room.id);
      resetMatchUi();
      setRoom(updated.room);
    } catch (error) {
      setErrorBanner(error instanceof Error ? error.message : "Couldn’t start another match.");
    } finally { setRestarting(false); }
  }

  async function copyScore() {
    if (!room) return;
    const score = room.players.find((player) => player.id === playerId)?.total_score ?? 0;
    const possible = ((room.match?.current_round?.round_index ?? 0) + 1) * 5000;
    const mapName = maps.find((map) => map.id === room.settings.map_id)?.name ?? room.settings.map_id;
    try {
      await navigator.clipboard.writeText(`🌍 Roamvane: ${score.toLocaleString()} / ${possible.toLocaleString()} points on ${mapName} · ${gameModeLabel[room.settings.mode]}. Your move!`);
      setCopiedScore(true);
    } catch { setErrorBanner("Couldn’t copy automatically. You can select your score above to copy it."); }
  }

  if (bootstrap && !bootstrap.demo_mode && !clientMapsKey(bootstrap, browserKey)) {
    return <Card className="mx-auto my-10 max-w-xl space-y-4">
      <h1 className="text-xl font-bold">Bring your Maps key to this game</h1>
      <p className="muted text-sm">Each player uses their own key, saved only in their browser.</p>
      <Link to={`/setup?returnTo=${encodeURIComponent(window.location.pathname)}`} className="inline-flex rounded-xl bg-acid px-4 py-3 text-sm font-bold text-navy-950">Add your Maps key</Link>
    </Card>;
  }

  if (!room || !room.match || !mapsReady) {
    return (
      <div className="h-[calc(100dvh-3.5rem)] flex items-center justify-center text-slate-400">
        {errorBanner ?? "Connecting to match..."}
      </div>
    );
  }

  const match = room.match;
  const curRound = match.current_round;
  const me = room.players.find((p) => p.id === playerId);
  const isHost = playerId === room.host_player_id;
  const isResults = match.status === "ROUND_RESULTS" || match.status === "MATCH_FINISHED";
  const myOutcome = lastRoundResult?.outcomes.find((outcome) => outcome.player_id === playerId);
  const possibleScore = ((curRound?.round_index ?? 0) + 1) * 5000;

  if (match.status === "ABANDONED" || match.status === "CANCELLED") {
    return <Card className="m-8 space-y-4"><h1>Match interrupted</h1>
      <p role="alert">{errorBanner ?? "The match could not continue."}</p>
      {isHost && <Button onClick={() => { void publicApi.startMatch(sessionToken!, room.id)
        .then((r) => { setErrorBanner(null); setRoom(r.room); })
        .catch((err: Error) => setErrorBanner(err.message)); }}>Restart match</Button>}
      <Button onClick={() => void handleExit()}>Return Home</Button></Card>;
  }

  const standings = matchStandings ?? [...room.players]
    .sort((a, b) => b.total_score - a.total_score)
    .map((p, index) => ({ rank: index + 1, player_id: p.id,
      display_name: p.display_name, total_score: p.total_score }));

  return (
    <div className="relative w-full h-[calc(100dvh-3.5rem)] overflow-hidden bg-navy-950">
      {/* Full-screen Street View */}
      <StreetViewPane
        adapter={adapter}
        panoId={curRound?.pano_id ?? null}
        heading={curRound?.heading ?? 0}
        pitch={curRound?.pitch ?? 0}
        movementMode={room.settings.movement_mode}
      />

      {/* Top HUD */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2">
        <div className="game-hud pointer-events-auto relative flex items-center gap-3 overflow-hidden rounded-xl px-3 py-2.5 text-sm">
          <span className="rounded-md bg-acid/15 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-acid" data-testid="round-indicator">
            Round {(curRound?.round_index ?? 0) + 1}
            {room.settings.mode !== "PRACTICE" ? ` / ${room.settings.round_count}` : ""}
          </span>
          <span className="font-mono font-bold text-acid" data-testid="player-score">
            {(me?.total_score ?? 0).toLocaleString()} pts
          </span>
          <span className="hidden sm:inline text-xs text-slate-400">{gameModeLabel[room.settings.mode]}</span>
          {room.settings.mode !== "PRACTICE" && <div className="absolute inset-x-0 bottom-0 h-0.5 bg-white/10" role="progressbar" aria-label="Match progress"
            aria-valuemin={0} aria-valuemax={room.settings.round_count} aria-valuenow={(curRound?.round_index ?? 0) + 1}>
            <div className="h-full bg-acid transition-[width] duration-300" style={{ width: `${((curRound?.round_index ?? 0) + 1) / room.settings.round_count * 100}%` }} />
          </div>}
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <RoundTimer
            deadlineEpochMs={curRound?.deadline_epoch_ms ?? null}
            durationSec={room.settings.round_duration_sec}
            paused={match.status !== "ROUND_ACTIVE"}
          />
          {room.is_multiplayer && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setShowBoard((v) => !v)}
              aria-label={showBoard ? "Hide scoreboard" : "Show scoreboard"}
            >
              <Users className="w-4 h-4" />
              <span>{room.players.length}</span>
            </Button>
          )}
          <Button size="sm" variant="secondary" aria-label="Exit match" onClick={() => void handleExit()}>
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Exit</span>
          </Button>
        </div>
      </div>

      {/* Status / Error Banners */}
      {(errorBanner || match.status === "PREPARING_ROUND") && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30">
          <Badge tone={errorBanner ? "rose" : "amber"}>
            {errorBanner ?? "Locating Street View panorama..."}
          </Badge>
        </div>
      )}

      {/* Multiplayer Scoreboard Drawer */}
      {showBoard && (
        <div className="absolute top-16 right-3 z-30 w-80 max-w-[92vw]">
          <Card className="p-3 bg-navy-950/95">
            <div className="flex items-center justify-between pb-2 text-xs text-slate-400">
              <span>Players · {wsState === "connected" ? "Connected" : "Reconnecting"}</span>
              <button
                type="button"
                onClick={() => sendWs("REQUEST_STATE_SYNC")}
                className="text-emerald-400 hover:underline"
              >
                Sync
              </button>
            </div>
            <Scoreboard
              players={room.players}
              teams={room.teams}
              mode={room.settings.mode}
              submittedPlayerIds={curRound?.submitted_player_ids ?? []}
              currentPlayerId={playerId}
            />
          </Card>
        </div>
      )}

      {/* Single Reusable Guessing / Results Map Container */}
      <div
        className={cn(
          "z-30 transition-all",
          isResults
            ? "absolute inset-0 bg-navy-950/85 backdrop-blur-sm flex items-center justify-center p-4"
            : "absolute bottom-4 right-4",
        )}
      >
        <div
          className={cn(
            isResults
              ? "result-sheet w-full max-w-3xl rounded-3xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-2xl sm:p-5 space-y-4 max-h-[calc(100dvh-5rem)] overflow-y-auto"
              : "",
          )}
          data-testid={match.status === "MATCH_FINISHED" ? "match-finished-screen" : isResults ? "round-results-panel" : undefined}
        >
          {match.status === "MATCH_FINISHED" && <div className="space-y-4">
            <div className="match-celebration relative overflow-hidden rounded-2xl p-5 text-center sm:p-6">
              <Celebration />
              <div className="relative z-10">
                <span className="passport-sticker mb-3 inline-flex rounded-xl bg-[#d7c3ff] p-2.5 text-[#37244e]"><Trophy className="h-5 w-5" /></span>
                <h1 className="text-2xl font-black tracking-tight">Match Complete!</h1>
                <p className="muted mt-1 text-xs">Good game, explorer. There’s always another pin.</p>
                <p className="score-pop mt-3 text-5xl font-black tabular-nums tracking-tighter text-[var(--accent)]" data-testid="final-score">{(me?.total_score ?? 0).toLocaleString()}</p>
                <p className="muted mt-1 text-xs">of {possibleScore.toLocaleString()} points · {gameModeLabel[room.settings.mode]}</p>
              </div>
            </div>
            {standings.map((standing) => <div key={standing.player_id} className={cn("flex items-center justify-between gap-3 rounded-xl border p-3 text-sm", standing.player_id === playerId ? "border-[var(--accent)] bg-[var(--play-selected)]" : "border-[var(--line)]")}>
              <span className="flex min-w-0 items-center gap-2"><span className="muted font-mono text-xs">#{standing.rank}</span><span className="truncate font-bold">{standing.display_name}{standing.player_id === playerId ? " · you" : ""}</span></span>
              <span className="shrink-0 font-mono font-bold text-[var(--accent)]">{standing.total_score.toLocaleString()} pts</span>
            </div>)}
            {errorBanner && <p role="alert" className="text-xs text-rose-600 dark:text-rose-300">{errorBanner}</p>}
            <div className="flex flex-wrap gap-2">
              {isHost ? <Button disabled={restarting} onClick={() => void handleReplay()} data-testid="play-again-btn"><RotateCcw className="h-4 w-4" />{restarting ? "Getting ready…" : room.is_multiplayer ? "Rematch" : "Play again"}</Button>
                : <p className="muted self-center text-xs">The host can start a rematch when everyone’s ready.</p>}
              <Button variant="secondary" onClick={() => void copyScore()}>{copiedScore ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copiedScore ? "Score copied!" : "Copy score"}</Button>
              <Button variant="ghost" onClick={() => void handleExit()}>Return Home</Button>
            </div>
          </div>}
          {isResults && lastRoundResult && (
            <div className="flex items-center justify-between">
              <div>
                <Badge tone="emerald">Round {lastRoundResult.round_index + 1} Results</Badge>
                <p className="muted mt-1 hidden text-xs sm:block">{match.status === "MATCH_FINISHED" ? "Your final pin, on the map." : "The moment of truth."}</p>
              </div>
              {isHost && match.status !== "MATCH_FINISHED" && (
                <Button disabled={advancing} onClick={() => void handleNextRound()} data-testid="next-round-btn">
                  <span>Next Round</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
              )}
            </div>
          )}

          {match.status === "ROUND_RESULTS" && myOutcome && <RoundRecap key={lastRoundResult?.round_id} outcome={myOutcome} />}

          <GuessingMapPane
            adapter={adapter}
            pendingGuess={pendingGuess}
            hasSubmitted={hasSubmittedGuess}
            autoSubmitOnTimeout={curRound?.deadline_epoch_ms != null}
            roundResult={isResults ? lastRoundResult : null}
            onSelectGuess={setPendingGuess}
            onSubmitGuess={handleSubmitGuess}
          />

          {isResults && lastRoundResult && (
            <div className="space-y-2">
              {lastRoundResult.outcomes.map((o) => (
                <div
                  key={o.player_id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--raised)] px-3 py-2 text-sm"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-semibold">{o.display_name}</span>
                    {o.eliminated_this_round && <Badge tone="rose">Eliminated</Badge>}
                  </div>
                  <div className="flex shrink-0 items-center gap-4">
                    <span className="muted">{formatDistance(o.distance_meters)}</span>
                    <span className="font-mono font-bold text-[var(--accent)]">+{o.score.toLocaleString()}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {hasSubmittedGuess && !isResults && <div className="game-hud pointer-events-none absolute bottom-4 left-4 hidden items-center gap-2 rounded-xl px-4 py-3 text-xs sm:flex" role="status">
        <Sparkles className="h-4 w-4 text-acid" /><span>Guess locked in. Waiting for the squad…</span>
      </div>}
    </div>
  );
}
