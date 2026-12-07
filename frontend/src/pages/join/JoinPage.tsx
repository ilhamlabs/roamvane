import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Compass } from "lucide-react";
import { useRoomStore } from "@/entities/room/store";
import { useSessionStore } from "@/entities/session/store";
import { publicApi } from "@/shared/api/client";
import { Button, Card, Input } from "@/shared/ui/Primitives";

export default function JoinPage() {
  const { code: paramCode } = useParams<{ code?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const displayName = useSessionStore((s) => s.displayName);
  const setDisplayName = useSessionStore((s) => s.setDisplayName);
  const setSession = useSessionStore((s) => s.setSession);
  const sessionToken = useSessionStore((s) => s.sessionToken);
  const setRoom = useRoomStore((s) => s.setRoom);

  const [code, setCode] = useState(paramCode ?? "");
  const [inviteToken, setInviteToken] = useState(searchParams.get("t") ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await publicApi.joinRoom(
        code.trim().toUpperCase(),
        { invite_token: inviteToken.trim(), display_name: displayName },
        sessionToken,
      );
      setSession({
        sessionToken: res.session_token,
        reconnectToken: res.reconnect_token,
        playerId: res.player_id,
        displayName,
      });
      setRoom(res.room);
      navigate(`/lobby/${res.room.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to join room.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <Card className="space-y-5">
        <div className="flex items-center gap-2">
          <Compass className="w-6 h-6 text-emerald-400" />
          <h1 className="text-xl font-bold">Join Multiplayer Room</h1>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleJoin(e)} className="space-y-4">
          <label className="block space-y-1 text-sm">
            <span className="text-slate-400">Your Name</span>
            <Input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
            />
          </label>

          <label className="block space-y-1 text-sm">
            <span className="text-slate-400">Room Code</span>
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="ABC234"
              maxLength={6}
              required
            />
          </label>

          <label className="block space-y-1 text-sm">
            <span className="text-slate-400">Invitation Token</span>
            <Input
              value={inviteToken}
              onChange={(e) => setInviteToken(e.target.value)}
              placeholder="Paste token from invite URL"
              required
            />
          </label>

          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Joining..." : "Join Room"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
