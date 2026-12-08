import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { cn } from "@/shared/ui/Primitives";

interface RoundTimerProps {
  deadlineEpochMs: number | null;
  durationSec: number;
  paused?: boolean;
}

export function RoundTimer({ deadlineEpochMs, durationSec, paused = false }: RoundTimerProps) {
  const [remainingSec, setRemainingSec] = useState<number>(() => {
    if (!deadlineEpochMs) return durationSec;
    return Math.max(0, Math.ceil((deadlineEpochMs - Date.now()) / 1000));
  });

  useEffect(() => {
    if (durationSec === 0 || !deadlineEpochMs || paused) {
      if (durationSec === 0) setRemainingSec(0);
      return;
    }
    const update = () => {
      const next = Math.max(0, Math.ceil((deadlineEpochMs - Date.now()) / 1000));
      setRemainingSec(next);
    };
    update();
    const id = window.setInterval(update, 500);
    return () => window.clearInterval(id);
  }, [deadlineEpochMs, durationSec, paused]);

  if (durationSec === 0) {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900/90 px-3 py-1.5 text-sm font-semibold text-emerald-300 border border-emerald-500/30">
        <Clock className="w-4 h-4" />
        <span>Untimed</span>
      </div>
    );
  }

  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const formatted = `${mins}:${secs.toString().padStart(2, "0")}`;
  const urgent = remainingSec <= 15;

  return (
    <div
      data-testid="round-timer"
      aria-live="polite"
      className={cn(
        "inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-mono font-bold tabular-nums border shadow-lg backdrop-blur-md",
        urgent
          ? "bg-amber-500 text-navy-950 border-amber-300"
          : "bg-navy-950/90 text-slate-100 border-white/10",
      )}
    >
      <Clock className="w-4 h-4" />
      <span>{formatted}</span>
    </div>
  );
}
