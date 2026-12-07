import { CheckCircle2, Heart, ShieldAlert, Wifi, WifiOff } from "lucide-react";
import type { GameMode, PlayerInfo, TeamInfo } from "@/shared/types/game";
import { Badge } from "@/shared/ui/Primitives";

interface ScoreboardProps {
  players: PlayerInfo[];
  teams: TeamInfo[];
  mode: GameMode;
  submittedPlayerIds: string[];
  currentPlayerId: string | null;
}

export function Scoreboard({
  players,
  teams,
  mode,
  submittedPlayerIds,
  currentPlayerId,
}: ScoreboardProps) {
  const isDuel = mode === "DUELS" || mode === "TEAM_DUELS";
  const sorted = [...players].sort((a, b) => b.total_score - a.total_score);

  return (
    <div className="space-y-2" data-testid="scoreboard">
      {mode === "TEAM_DUELS" && teams.length > 0 && (
        <div className="grid grid-cols-2 gap-2 pb-2">
          {teams.map((t) => (
            <div
              key={t.id}
              className="rounded-lg border border-slate-700 bg-navy-950/80 p-2 text-xs"
            >
              <div className="flex items-center justify-between font-semibold">
                <span>{t.name}</span>
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <Heart className="w-3.5 h-3.5" /> {t.health}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {sorted.map((player) => {
        const guessed = submittedPlayerIds.includes(player.id);
        const isMe = player.id === currentPlayerId;
        return (
          <div
            key={player.id}
            className="flex items-center justify-between rounded-lg border border-slate-200 bg-white/90 px-3 py-2 text-sm dark:border-slate-800 dark:bg-navy-900/90"
          >
            <div className="flex items-center gap-2 min-w-0">
              {player.connected ? (
                <Wifi className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              )}
              <span className="truncate font-medium">
                {player.display_name}
                {isMe ? " (You)" : ""}
              </span>
              {player.is_host && <Badge tone="emerald">Host</Badge>}
              {player.eliminated && (
                <Badge tone="rose">
                  <ShieldAlert className="w-3 h-3" /> Out
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {guessed && (
                <span title="Guess submitted" className="text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                </span>
              )}
              {isDuel && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400">
                  <Heart className="w-3.5 h-3.5" />
                  {player.health}
                </span>
              )}
              <span className="font-mono font-semibold text-emerald-500">
                {player.total_score.toLocaleString()}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
