import { memo, useEffect, useRef, useState } from "react";
import { Globe2, Maximize2, Minimize2, MapPin, Send } from "lucide-react";
import type { MapController, MapsAdapterBundle } from "@/shared/lib/maps/types";
import type { LatLng, RoundResult } from "@/shared/types/game";
import { Button, cn } from "@/shared/ui/Primitives";
import { observeMapSize } from "@/shared/lib/maps/observeMapSize";

interface GuessingMapPaneProps {
  adapter: MapsAdapterBundle;
  pendingGuess: LatLng | null;
  hasSubmitted: boolean;
  autoSubmitOnTimeout?: boolean;
  roundResult: RoundResult | null;
  onSelectGuess: (coords: LatLng) => void;
  onSubmitGuess: () => void;
}

export const GuessingMapPane = memo(function GuessingMapPane({
  adapter,
  pendingGuess,
  hasSubmitted,
  autoSubmitOnTimeout = false,
  roundResult,
  onSelectGuess,
  onSubmitGuess,
}: GuessingMapPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<MapController | null>(null);
  const [expanded, setExpanded] = useState(false);
  const selectRef = useRef(onSelectGuess);
  selectRef.current = onSelectGuess;

  const isResults = roundResult !== null;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ctrl = adapter.createMapController();
    ctrl.mount(el);
    const unsub = ctrl.onMapClick((coords) => selectRef.current(coords));
    controllerRef.current = ctrl;
    const stopObserving = observeMapSize(el, () => ctrl.triggerResize());
    return () => {
      stopObserving();
      unsub();
      ctrl.destroy();
      controllerRef.current = null;
    };
  }, [adapter]);

  useEffect(() => {
    controllerRef.current?.setGestureHandling(expanded && !isResults ? "greedy" : "cooperative");
  }, [adapter, expanded, isResults]);

  useEffect(() => {
    if (!expanded || isResults) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); setExpanded(false); }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [expanded, isResults]);

  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    if (roundResult) {
      ctrl.showRoundResults(roundResult);
    } else {
      ctrl.clearResults();
    }
  }, [adapter, roundResult]);

  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl || roundResult) return;
    // Pin and submission updates must preserve the player's pan and zoom.
    ctrl.setInteractive(!hasSubmitted);
    ctrl.setGuessMarker(pendingGuess);
  }, [adapter, roundResult, pendingGuess, hasSubmitted]);

  return (
    <div
      data-testid="guessing-map-pane"
      className={cn(
        "flex flex-col rounded-2xl border border-white/15 bg-navy-950/95 shadow-2xl overflow-hidden",
        isResults
          ? "w-full h-72 sm:h-80"
          : expanded
            ? "w-[min(960px,calc(100vw-2rem))] h-[min(640px,calc(100dvh-8rem))]"
            : "w-[min(336px,calc(100vw-2rem))] h-[min(248px,calc(100dvh-8rem))]",
      )}
    >
      {!isResults && (
        <div className="flex h-11 shrink-0 items-center gap-2 px-3 bg-navy-900 border-b border-white/10 text-xs text-slate-300">
          <span className="inline-flex min-w-0 flex-1 items-center gap-1.5 font-medium">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-acid" />
            <span className="truncate">{hasSubmitted ? "Guess locked in" : pendingGuess
              ? autoSubmitOnTimeout ? "Pin counts when time runs out." : "Pin placed. Make it count."
              : "Tap the map. Drop your pin."}</span>
          </span>
          <button type="button" aria-label="Reset map view" title="Reset map view without moving your pin"
            onClick={() => controllerRef.current?.resetView()}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-navy-800 hover:text-acid">
            <Globe2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-navy-800 text-slate-400 hover:text-acid"
            aria-label={expanded ? "Minimize map" : "Expand map"}
            aria-expanded={expanded}
          >
            {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      )}

      <div ref={containerRef} className="flex-1 min-h-0 w-full" />

      {!isResults && (
        <div className="flex h-16 shrink-0 items-center p-2 bg-navy-900 border-t border-slate-800">
          <Button
            type="button"
            variant="amber"
            className="w-full whitespace-nowrap"
            disabled={!pendingGuess || hasSubmitted}
            onClick={onSubmitGuess}
            data-testid="submit-guess-btn"
          >
            <Send className="w-4 h-4" />
            <span>{hasSubmitted ? "Guess Submitted" : "Submit Guess"}</span>
          </Button>
        </div>
      )}
    </div>
  );
});
