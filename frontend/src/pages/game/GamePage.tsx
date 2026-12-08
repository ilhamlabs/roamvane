import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, LogOut, Trophy, Users } from "lucide-react";
import { useRoomStore } from "@/entities/room/store";
import { useSessionStore } from "@/entities/session/store";
import { useBrowserMapsKeyStore } from "@/entities/maps-key/store";
import { useRoomController } from "@/features/room-session/useRoomController";
import { useMapsRuntime } from "@/features/room-session/useMapsRuntime";
import { publicApi } from "@/shared/api/client";
import { createDemoMapsBundle } from "@/shared/lib/maps/demoMapsAdapter";
import { createGoogleMapsBundle } from "@/shared/lib/maps/googleMapsAdapter";
import { clientMapsKey } from "@/shared/lib/maps/clientKey";
import { Badge, Button, Card, cn, formatDistance } from "@/shared/ui/Primitives";
import { GuessingMapPane } from "@/widgets/guessing-map/GuessingMapPane";
import { RoundTimer } from "@/widgets/round-timer/RoundTimer";
import { Scoreboard } from "@/widgets/scoreboard/Scoreboard";
import { StreetViewPane } from "@/widgets/street-view/StreetViewPane";

export default function GamePage() {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();

  const bootstrap = useSessionStore((s) => s.bootstrap);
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

  const [showBoard, setShowBoard] = useState(false);
  const [advancing, setAdvancing] = useState(false);

  const adapter = useMemo(
    () => (bootstrap?.demo_mode ? createDemoMapsBundle() : createGoogleMapsBundle()),
    [bootstrap?.demo_mode],
  );
  const { sendWs } = useRoomController(roomId, adapter);
  const mapsReady = useMapsRuntime(adapter, bootstrap, sessionToken, setErrorBanner);

  const handleSubmitGuess = useCallback(async () => {
    if (!room?.match?.current_round || !pendingGuess || hasSubmittedGuess || !sessionToken) return;
    try {
      const res = await publicApi.submitGuess(
        sessionToken,
        room.id,
        room.match.current_round.round_id,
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
    room,
    sessionToken,
    setErrorBanner,
    setHasSubmittedGuess,
    setRoom,
  ]);

  // Keyboard shortcut: Space submits guess when pinned
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && room?.match?.status === "ROUND_ACTIVE" && pendingGuess && !hasSubmittedGuess) {
        if (document.activeElement?.tagName === "INPUT") return;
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
        <div className="game-hud pointer-events-auto flex items-center gap-3 rounded-xl px-3 py-2 text-sm">
          <span className="rounded-md bg-acid/15 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-acid" data-testid="round-indicator">
            Round {(curRound?.round_index ?? 0) + 1}
            {room.settings.mode !== "PRACTICE" ? ` / ${room.settings.round_count}` : ""}
          </span>
          <span className="font-mono font-bold text-acid" data-testid="player-score">
            {(me?.total_score ?? 0).toLocaleString()} pts
          </span>
          <span className="hidden sm:inline text-xs text-slate-400">{room.settings.mode}</span>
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
            >
              <Users className="w-4 h-4" />
              <span>{room.players.length}</span>
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => void handleExit()}>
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
              ? "w-full max-w-3xl rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-navy-900/95 space-y-4 max-h-[90vh] overflow-y-auto"
              : "",
          )}
          data-testid={match.status === "MATCH_FINISHED" ? "match-finished-screen" : isResults ? "round-results-panel" : undefined}
        >
          {match.status === "MATCH_FINISHED" && <div className="space-y-4">
            <h1 className="flex items-center gap-2 text-2xl font-bold"><Trophy className="text-amber-400" />Match Complete!</h1>
            {standings.map((standing) => <div key={standing.player_id} className="flex justify-between">
              <span>#{standing.rank} {standing.display_name}</span>
              <span className="font-mono text-emerald-400">{standing.total_score.toLocaleString()} pts</span>
            </div>)}
            <Button onClick={() => void handleExit()}>Return Home</Button>
          </div>}
          {isResults && lastRoundResult && (
            <div className="flex items-center justify-between">
              <div>
                <Badge tone="emerald">Round {lastRoundResult.round_index + 1} Results</Badge>
                <h2 className="mt-1 text-xl font-bold">Actual Location Revealed</h2>
              </div>
              {isHost && match.status !== "MATCH_FINISHED" && (
                <Button disabled={advancing} onClick={() => void handleNextRound()} data-testid="next-round-btn">
                  <span>Next Round</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
              )}
            </div>
          )}

          <GuessingMapPane
            adapter={adapter}
            pendingGuess={pendingGuess}
            hasSubmitted={hasSubmittedGuess}
            roundResult={isResults ? lastRoundResult : null}
            onSelectGuess={setPendingGuess}
            onSubmitGuess={() => void handleSubmitGuess()}
          />

          {isResults && lastRoundResult && (
            <div className="space-y-2">
              {lastRoundResult.outcomes.map((o) => (
                <div
                  key={o.player_id}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-navy-950/70 px-3 py-2 text-sm"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{o.display_name}</span>
                    {o.eliminated_this_round && <Badge tone="rose">Eliminated</Badge>}
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="text-slate-400">{formatDistance(o.distance_meters)}</span>
                    <span className="font-mono font-bold text-emerald-400">+{o.score}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
