import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, Link2, LoaderCircle, Sparkles, Users } from "lucide-react";
import { useRoomStore } from "@/entities/room/store";
import { useSessionStore } from "@/entities/session/store";
import { useBrowserMapsKeyStore } from "@/entities/maps-key/store";
import { clientMapsKey } from "@/shared/lib/maps/clientKey";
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
  const bootstrap = useSessionStore((s) => s.bootstrap);
  const browserKey = useBrowserMapsKeyStore((s) => s.apiKey);
  const needsKey = Boolean(bootstrap && !bootstrap.demo_mode && !clientMapsKey(bootstrap, browserKey));

  const hasInvite = Boolean(paramCode && searchParams.get("t"));
  const [inviteLink, setInviteLink] = useState(hasInvite ? window.location.href : "");
  const [editingInvite, setEditingInvite] = useState(!hasInvite);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      let invitation: URL;
      try {
        invitation = new URL(inviteLink.trim());
      } catch {
        throw new Error("Paste the full invite link your friend shared with you.");
      }
      const code = invitation.pathname.match(/^\/join\/([a-z0-9]{6})\/?$/i)?.[1];
      const inviteToken = invitation.searchParams.get("t");
      if (!code || !inviteToken?.trim() || !["http:", "https:"].includes(invitation.protocol)) {
        throw new Error("That invite is incomplete. Ask your friend to copy a new invite link from their lobby.");
      }
      if (needsKey) {
        const returnTo = `/join/${code.toUpperCase()}?t=${encodeURIComponent(inviteToken.trim())}`;
        navigate(`/setup?returnTo=${encodeURIComponent(returnTo)}`);
        return;
      }
      const res = await publicApi.joinRoom(
        code.toUpperCase(),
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
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-8 lg:py-16">
      <Link to="/" className="muted mb-8 inline-flex items-center gap-2 text-xs font-semibold hover:text-[var(--accent)]"><ArrowLeft className="h-3.5 w-3.5" />Back to play</Link>
      <div className="grid items-center gap-8 md:grid-cols-2 lg:gap-12">
        <div>
          <div className="passport-sticker mb-6 inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-[#d7c3ff] text-[#37244e]"><Users className="h-8 w-8" /></div>
          <h1 className="display-type text-4xl sm:text-5xl">Same planet.<br /><span className="text-[var(--accent)]">Your people.</span></h1>
          <p className="muted mt-4 max-w-sm text-sm leading-relaxed">Bring your friends. Bring your wildly confident guesses. The next round is better together.</p>
          <div className="muted mt-5 flex items-center gap-2 text-xs"><Sparkles className="h-4 w-4" />One link. A whole world of friendly rivalry.</div>
        </div>
        <Card className="play-launcher space-y-5 rounded-[1.75rem] p-6 sm:p-7">
          <div>
            <p className="eyebrow mb-2">YOU'RE INVITED</p>
            <h2 className="text-2xl font-black tracking-tight">Join the crew.</h2>
            <p className="muted mt-2 text-xs">Pick your name and hop in.</p>
          </div>

          {error && (
            <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <form onSubmit={(e) => void handleJoin(e)} className="space-y-4">
            <label className="block space-y-1 text-sm">
              <span className="eyebrow">Your Name</span>
              <Input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={32}
                required
              />
            </label>

            {editingInvite ? <div className="space-y-2 text-sm">
              <label htmlFor="invite-link" className="eyebrow inline-flex items-center gap-1.5"><Link2 className="h-3 w-3" />Invite link</label>
              <Input id="invite-link" aria-describedby="invite-help" type="text" inputMode="url" autoComplete="off" spellCheck={false}
                value={inviteLink} onChange={(e) => setInviteLink(e.target.value)}
                placeholder="Paste your friend’s invite link" required />
              <p id="invite-help" className="muted text-xs">Your friend can copy it from their lobby.</p>
            </div> : <div className="rounded-xl border border-[var(--accent)] bg-[var(--play-selected)] p-4">
              <div className="flex items-center gap-2 text-sm font-bold"><Check className="h-4 w-4 text-[var(--accent)]" />Invite ready</div>
              <p className="muted mt-1 text-xs">You’re joining room <strong className="font-mono text-[var(--ink)]">{paramCode?.toUpperCase()}</strong></p>
              <button type="button" className="muted mt-3 text-xs underline underline-offset-4" onClick={() => setEditingInvite(true)}>Use a different invite</button>
            </div>}

            <Button type="submit" size="lg" className="start-adventure w-full" disabled={busy}>
              {busy ? <><LoaderCircle className="h-4 w-4 animate-spin" />Joining…</> : <>{needsKey ? "Add your Maps key to join" : "Join Room"}<ArrowRight className="h-4 w-4" /></>}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
