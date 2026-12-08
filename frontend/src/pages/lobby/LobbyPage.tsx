import { useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { Copy, Check, ExternalLink, Globe, Play, QrCode, Users, LogOut } from "lucide-react";
import { useRoomStore } from "@/entities/room/store";
import { useSessionStore } from "@/entities/session/store";
import { useRoomController } from "@/features/room-session/useRoomController";
import { publicApi } from "@/shared/api/client";
import { playStyleLabel } from "@/shared/lib/playStyles";
import { gameModeLabel } from "@/shared/lib/gameFeedback";
import { createDemoMapsBundle } from "@/shared/lib/maps/demoMapsAdapter";
import { createGoogleMapsBundle } from "@/shared/lib/maps/googleMapsAdapter";
import { Badge, Button, Card } from "@/shared/ui/Primitives";

export default function LobbyPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const bootstrap = useSessionStore((s) => s.bootstrap);
  const refreshBootstrap = useSessionStore((s) => s.refreshBootstrap);
  const maps = useSessionStore((s) => s.maps);
  const playerId = useSessionStore((s) => s.playerId);
  const sessionToken = useSessionStore((s) => s.sessionToken);
  const room = useRoomStore((s) => s.room);
  const wsState = useRoomStore((s) => s.wsState);
  const error = useRoomStore((s) => s.errorBanner);
  const setError = useRoomStore((s) => s.setErrorBanner);

  const adapter = useMemo(
    () => (bootstrap?.demo_mode ? createDemoMapsBundle() : createGoogleMapsBundle()),
    [bootstrap?.demo_mode],
  );
  const { sendWs } = useRoomController(roomId, adapter);

  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let refreshing = false;
    async function refresh() {
      if (refreshing) return;
      refreshing = true;
      try { await refreshBootstrap(); }
      catch { /* Retry on focus or the next poll if the server is temporarily unreachable. */ }
      finally { refreshing = false; }
    }
    void refresh();
    const interval = window.setInterval(() => void refresh(), 5000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [refreshBootstrap]);

  useEffect(() => { setCopied(false); }, [bootstrap?.tunnel_url, bootstrap?.lan_url]);

  if (room && room.id === roomId && room.match && room.match.status !== "LOBBY") {
    return <Navigate to={`/game/${room.id}`} replace />;
  }

  const isHost = Boolean(room && playerId && room.host_player_id === playerId);
  const basePublicUrl =
    bootstrap?.tunnel_url ||
    bootstrap?.lan_url ||
    `${window.location.protocol}//${window.location.host}`;
  const inviteUrl = room
    ? `${basePublicUrl}/join/${room.code}?t=${encodeURIComponent(room.invite_token)}`
    : "";
  const inviteHostname = new URL(basePublicUrl).hostname;
  const localOnly = inviteHostname === "localhost" || inviteHostname.endsWith(".localhost")
    || inviteHostname.startsWith("127.") || inviteHostname === "[::1]";
  const lanOnly = !localOnly && !bootstrap?.tunnel_url && Boolean(bootstrap?.lan_url);
  const networkSettingsUrl = `http://127.0.0.1:${bootstrap?.admin_port ?? 3001}/settings#multiplayer-networking`;

  async function copyInvite() {
    if (!inviteUrl || localOnly) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { setError("Couldn’t copy the invitation. Select and copy the link above."); }
  }

  async function handleStart() {
    if (!room || !sessionToken) return;
    try {
      await publicApi.startMatch(sessionToken, room.id);
      navigate(`/game/${room.id}`);
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to start match."); }
  }

  async function handleLeave() {
    if (room && sessionToken) {
      await publicApi.leaveRoom(sessionToken, room.id);
    }
    navigate("/");
  }

  if (!room || room.id !== roomId) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center text-slate-400">
        Loading room lobby...
      </div>
    );
  }

  const me = room.players.find((p) => p.id === playerId);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 space-y-6 sm:px-8 sm:py-10">
      {error && <p role="alert" className="text-rose-400">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow mb-3">YOUR SQUAD. YOUR CORNER OF THE WORLD.</p>
          <div className="flex items-center gap-2">
            <Badge tone="emerald">Room {room.code}</Badge>
            <Badge tone={wsState === "connected" ? "emerald" : "amber"}>{wsState === "connected" ? "Lobby online" : "Connecting"}</Badge>
          </div>
          <h1 className="page-heading mt-3">Multiplayer Lobby</h1>
          <p className="muted mt-2 text-sm">Get everyone in. Ready up. Let the guessing begin.</p>
        </div>
        <Button variant="ghost" onClick={() => void handleLeave()}>
          <LogOut className="w-4 h-4" /> Leave Room
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 space-y-5 sm:p-6">
          <h2 className="font-semibold flex items-center gap-2">
            <Users className="w-5 h-5 text-[var(--accent)]" /> Players ({room.players.length}/
            {room.settings.max_players})
          </h2>
          <p className="muted text-xs leading-relaxed">{room.players.length === 1
            ? localOnly ? "Set up your invite, then bring your people in." : "Waiting for your people. The full invite link gets them in."
            : "The crew is here. Time for some wildly confident guesses."}</p>

          <div className="space-y-2">
            {room.players.map((p, index) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--raised)] px-4 py-3 text-sm"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="player-avatar mr-1 h-9 w-9 text-xs" style={{ background: ["#cefa69", "#d7c3ff", "#ffbed5", "#ffc66d"][index % 4] }}>{p.display_name.slice(0, 2)}</span>
                  <span className="truncate font-medium">{p.display_name}</span>
                  {p.is_host && <Badge tone="emerald">Host</Badge>}
                </div>
                <div className="flex items-center gap-2"><Badge tone={p.is_ready ? "emerald" : "neutral"}>
                  {p.is_ready ? "Ready" : "Waiting"}
                </Badge>
                  {isHost && !p.is_host && <Button size="sm" variant="danger"
                    aria-label={`Remove ${p.display_name}`}
                    onClick={() => sendWs("KICK_PLAYER", { player_id: p.id })}>Remove</Button>}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            {!isHost && me && (
              <Button
                variant="secondary"
                onClick={() => sendWs("PLAYER_READY", { ready: !me.is_ready })}
              >
                {me.is_ready ? "Mark Not Ready" : "Ready Up"}
              </Button>
            )}
            {isHost && (
              <Button size="lg" onClick={() => void handleStart()} data-testid="lobby-start-btn">
                <Play className="w-4 h-4" /> Start Match
              </Button>
            )}
          </div>
        </Card>

        <Card className="space-y-4">
          <h2 className="font-semibold flex items-center gap-2">
            <QrCode className="w-5 h-5 text-amber-400" /> Invite Friends
          </h2>
          <Badge tone={localOnly ? "amber" : "emerald"}>
            <Globe className="h-3 w-3" />{localOnly ? "Local only" : lanOnly ? "Same Wi-Fi / LAN" : "Online invite ready"}
          </Badge>
          {localOnly && <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-relaxed" role="status">
            <p className="font-bold">Friends can’t join a localhost link.</p>
            <p className="muted mt-2">{isHost ? "Open network settings and start a public tunnl.gg tunnel for online play. For friends on the same Wi-Fi, enable LAN access and restart the app." : "Ask the host to start tunnl.gg for online play or enable LAN access for the same Wi-Fi."}</p>
            {isHost && <a href={networkSettingsUrl} target="_blank" rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 font-bold text-[var(--accent)] underline">
              Open network settings<ExternalLink className="h-3 w-3" />
            </a>}
          </div>}
          {!localOnly && <p className="muted text-xs leading-relaxed">{lanOnly
            ? "Share this link with friends on your local network. For online friends, start tunnl.gg in local administration."
            : "Share this link with your friends. Keep this app running while you play."}</p>}
          <div className="rounded-xl border border-acid/20 bg-acid/10 px-4 py-5 text-center">
            <p className="eyebrow mb-2">YOUR ROOM CODE</p>
            <p className="font-mono text-3xl font-black tracking-[0.2em] text-[var(--accent)]">{room.code}</p>
          </div>
          <div className="muted text-xs space-y-2">
            <div>
              Mode: <strong className="text-[var(--ink)]">{gameModeLabel[room.settings.mode]}</strong>
            </div>
            <div>
              Map: <strong className="text-[var(--ink)]">{maps.find((map) => map.id === room.settings.map_id)?.name ?? room.settings.map_id}</strong>
            </div>
            <div>
              Play style: <strong className="text-[var(--ink)]">{playStyleLabel(room.settings.movement_mode)}</strong>
            </div>
          </div>

          <div className="rounded-xl bg-[var(--raised)] p-3 text-xs font-mono break-all border border-[var(--line)]" data-testid="room-invite-url">
            {inviteUrl}
          </div>

          <Button variant="secondary" className="w-full" disabled={localOnly} onClick={() => void copyInvite()}>
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? "Copied Invite Link!" : "Copy Invite Link"}</span>
          </Button>
        </Card>
      </div>
    </div>
  );
}
