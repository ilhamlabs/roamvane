import { useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2, MapPin, Send } from "lucide-react";
import type { MapController, MapsAdapterBundle } from "@/shared/lib/maps/types";
import type { LatLng, RoundResult } from "@/shared/types/game";
import { Button, cn } from "@/shared/ui/Primitives";

interface GuessingMapPaneProps {
  adapter: MapsAdapterBundle;
  pendingGuess: LatLng | null;
  hasSubmitted: boolean;
  roundResult: RoundResult | null;
  onSelectGuess: (coords: LatLng) => void;
  onSubmitGuess: () => void;
}

export function GuessingMapPane({
  adapter,
  pendingGuess,
  hasSubmitted,
  roundResult,
  onSelectGuess,
  onSubmitGuess,
}: GuessingMapPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<MapController | null>(null);
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const selectRef = useRef(onSelectGuess);
  selectRef.current = onSelectGuess;

  const isResults = roundResult !== null;
  const expanded = isResults || pinnedOpen || hovered;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ctrl = adapter.createMapController();
    ctrl.mount(el);
    const unsub = ctrl.onMapClick((coords) => selectRef.current(coords));
    controllerRef.current = ctrl;
    return () => {
      unsub();
      ctrl.destroy();
      controllerRef.current = null;
    };
  }, [adapter]);

  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    if (roundResult) {
      ctrl.showRoundResults(roundResult);
    } else {
      ctrl.clearResults();
      ctrl.setInteractive(!hasSubmitted);
      ctrl.setGuessMarker(pendingGuess);
    }
  }, [roundResult, pendingGuess, hasSubmitted]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      controllerRef.current?.triggerResize();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [expanded]);

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={cn(
        "flex flex-col rounded-xl border border-slate-700 bg-navy-950/95 shadow-2xl overflow-hidden transition-all duration-150",
        isResults
          ? "w-full h-72 sm:h-80"
          : expanded
            ? "w-[92vw] sm:w-[480px] h-[340px]"
            : "w-64 sm:w-72 h-44",
      )}
    >
      {!isResults && (
        <div className="flex items-center justify-between px-3 py-1.5 bg-navy-900 border-b border-slate-800 text-xs text-slate-300">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <MapPin className="w-3.5 h-3.5 text-amber-400" />
            {pendingGuess
              ? `${pendingGuess.lat.toFixed(2)}, ${pendingGuess.lng.toFixed(2)}`
              : "Click map to place pin"}
          </span>
          <button
            type="button"
            onClick={() => setPinnedOpen((v) => !v)}
            className="rounded p-1 hover:bg-navy-800 text-slate-400 hover:text-slate-100"
            aria-label={pinnedOpen ? "Minimize map" : "Expand map"}
          >
            {pinnedOpen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      )}

      <div ref={containerRef} className="flex-1 min-h-0 w-full" />

      {!isResults && (
        <div className="p-2 bg-navy-900 border-t border-slate-800">
          <Button
            type="button"
            variant="amber"
            className="w-full"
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
}
