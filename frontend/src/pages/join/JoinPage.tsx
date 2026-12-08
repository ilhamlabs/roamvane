import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Gamepad2, Users } from "lucide-react";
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
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-8 lg:py-16">
      <Link to="/" className="muted mb-8 inline-flex items-center gap-2 text-xs font-semibold hover:text-[var(--accent)]"><ArrowLeft className="h-3.5 w-3.5" />Back to play</Link>
      <div className="grid items-center gap-10 md:grid-cols-2 lg:gap-16">
        <div>
          <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-500 dark:text-violet-300"><Users className="h-8 w-8" /></div>
          <p className="eyebrow mb-4">MORE FRIENDS. MORE WILD GUESSES.</p>
          <h1 className="display-type text-4xl sm:text-5xl">Good guesses.<br /><span className="text-[var(--accent)]">Better company.</span></h1>
          <p className="muted mt-5 max-w-sm text-sm leading-relaxed">Got an invite? Grab your spot, bring your best geography instincts, and let the friendly rivalry begin.</p>
          <div className="muted mt-6 flex items-center gap-2 text-xs"><Gamepad2 className="h-4 w-4" />Private rooms. Just your people.</div>
        </div>
        <Card className="space-y-5 p-6 sm:p-8">
          <div>
            <p className="eyebrow mb-2">YOU'RE INVITED</p>
            <h2 className="text-xl font-extrabold tracking-tight">Join Multiplayer Room</h2>
            <p className="muted mt-2 text-xs">Your invite link fills in the details for you.</p>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-300">
              {error}
            </div>
          )}

          <form onSubmit={(e) => void handleJoin(e)} className="space-y-4">
            <label className="block space-y-1 text-sm">
              <span className="eyebrow">Your Name</span>
              <Input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
            </label>

            <label className="block space-y-1 text-sm">
              <span className="eyebrow">Room Code</span>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="ABC234"
                maxLength={6}
                className="font-mono font-bold tracking-[0.2em]"
                required
              />
            </label>

            <label className="block space-y-1 text-sm">
              <span className="eyebrow">Invitation Token</span>
              <Input
                value={inviteToken}
                onChange={(e) => setInviteToken(e.target.value)}
                placeholder="Paste token from invite URL"
                required
              />
            </label>

            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Joining..." : "Join Room"}<ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
