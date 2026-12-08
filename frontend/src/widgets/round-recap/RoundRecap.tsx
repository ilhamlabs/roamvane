import { MapPin, Sparkles } from "lucide-react";
import type { RoundOutcome } from "@/shared/types/game";
import { roundFeedback } from "@/shared/lib/gameFeedback";
import { Celebration } from "@/shared/ui/Celebration";
import { formatDistance } from "@/shared/ui/Primitives";

export function RoundRecap({ outcome }: { outcome: RoundOutcome }) {
  const feedback = roundFeedback(outcome.score, outcome.guess_coords !== null);
  return <section className="round-recap relative overflow-hidden rounded-2xl p-4 sm:p-5" aria-label="Your round result">
    {outcome.score >= 4500 && <Celebration />}
    <div className="relative z-10 flex items-start justify-between gap-4">
      <div>
        <p className="mb-1.5 inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-violet-700 dark:text-violet-300"><Sparkles className="h-3 w-3" />Your pin, revealed</p>
        <h2 className="text-xl font-black tracking-tight sm:text-2xl">{feedback.title}</h2>
        <p className="muted mt-1.5 max-w-sm text-xs leading-relaxed">{feedback.caption}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="score-pop text-3xl font-black tabular-nums tracking-tighter text-[var(--accent)] sm:text-4xl" data-testid="round-score-earned">+{outcome.score.toLocaleString()}</p>
        <p className="muted mt-1 text-[10px]">out of 5,000 points</p>
      </div>
    </div>
    <div className="relative mt-4 flex items-center gap-3">
      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold"><MapPin className="h-3.5 w-3.5 text-[var(--accent)]" />{formatDistance(outcome.distance_meters)}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--line)]" role="meter"
        aria-label="Round score" aria-valuemin={0} aria-valuemax={5000} aria-valuenow={outcome.score}>
        <div className="score-fill h-full rounded-full bg-[var(--accent)]" style={{ width: `${outcome.score / 50}%` }} />
      </div>
    </div>
  </section>;
}
