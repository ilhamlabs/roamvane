import { useMemo, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { Copy, Check, Play, QrCode, Users, LogOut } from "lucide-react";
import { useRoomStore } from "@/entities/room/store";
import { useSessionStore } from "@/entities/session/store";
import { useRoomController } from "@/features/room-session/useRoomController";
import { publicApi } from "@/shared/api/client";
import { createDemoMapsBundle } from "@/shared/lib/maps/demoMapsAdapter";
import { createGoogleMapsBundle } from "@/shared/lib/maps/googleMapsAdapter";
import { Badge, Button, Card } from "@/shared/ui/Primitives";

export default function LobbyPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const bootstrap = useSessionStore((s) => s.bootstrap);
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

  if (room?.match && room.match.status !== "LOBBY") {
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

  async function copyInvite() {
    if (!inviteUrl) return;
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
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

  if (!room) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center text-slate-400">
        Loading room lobby...
      </div>
    );
  }

  const me = room.players.find((p) => p.id === playerId);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 space-y-6">
      {error && <p role="alert" className="text-rose-400">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Badge tone="emerald">Room {room.code}</Badge>
            <Badge tone={wsState === "connected" ? "emerald" : "amber"}>WS: {wsState}</Badge>
          </div>
          <h1 className="mt-2 text-2xl font-bold">Multiplayer Lobby</h1>
        </div>
        <Button variant="ghost" onClick={() => void handleLeave()}>
          <LogOut className="w-4 h-4" /> Leave Room
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 space-y-4">
          <h2 className="font-semibold flex items-center gap-2">
            <Users className="w-5 h-5 text-emerald-400" /> Players ({room.players.length}/
            {room.settings.max_players})
          </h2>

          <div className="space-y-2">
            {room.players.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-navy-950/60 px-3 py-2 text-sm"
              >
                <div className="flex items-center gap-2">
                  <span className="font-medium">{p.display_name}</span>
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
          <div className="text-xs text-slate-400 space-y-1">
            <div>
              Mode: <strong className="text-slate-200">{room.settings.mode}</strong>
            </div>
            <div>
              Map: <strong className="text-slate-200">{room.settings.map_id}</strong>
            </div>
            <div>
              Movement: <strong className="text-slate-200">{room.settings.movement_mode}</strong>
            </div>
          </div>

          <div className="rounded-lg bg-navy-950 p-2.5 text-xs font-mono break-all border border-slate-800">
            {inviteUrl}
          </div>

          <Button variant="secondary" className="w-full" onClick={() => void copyInvite()}>
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? "Copied Invite Link!" : "Copy Invite Link"}</span>
          </Button>
        </Card>
      </div>
    </div>
  );
}
