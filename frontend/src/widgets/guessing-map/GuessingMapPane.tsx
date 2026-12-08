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
  const [mapSize, setMapSize] = useState<"compact" | "preview" | "expanded">("compact");
  const selectRef = useRef(onSelectGuess);
  selectRef.current = onSelectGuess;

  const isResults = roundResult !== null;
  const expanded = mapSize === "expanded";

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ctrl = adapter.createMapController();
    ctrl.mount(el);
    const unsub = ctrl.onMapClick((coords) => selectRef.current(coords));
    controllerRef.current = ctrl;
    const resizeObserver = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => ctrl.triggerResize());
    resizeObserver?.observe(el);
    return () => {
      resizeObserver?.disconnect();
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
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") {
          setMapSize((size) => size === "compact" ? "preview" : size);
        }
      }}
      onPointerLeave={() => setMapSize((size) => size === "preview" ? "compact" : size)}
      className={cn(
        "flex flex-col rounded-2xl border border-white/15 bg-navy-950/95 shadow-2xl overflow-hidden transition-[width,height] duration-150",
        isResults
          ? "w-full h-72 sm:h-80"
          : expanded
            ? "w-[min(960px,calc(100vw-2rem))] h-[min(640px,calc(100dvh-8rem))]"
            : mapSize === "preview"
              ? "w-[min(480px,calc(100vw-2rem))] h-[min(340px,calc(100dvh-8rem))]"
              : "w-64 sm:w-72 h-44 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-8rem)]",
      )}
    >
      {!isResults && (
        <div className="flex shrink-0 items-center justify-between px-3 py-2 bg-navy-900 border-b border-white/10 text-xs text-slate-300">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <MapPin className="w-3.5 h-3.5 text-acid" />
            {pendingGuess
              ? `${pendingGuess.lat.toFixed(2)}, ${pendingGuess.lng.toFixed(2)}`
              : "Click map to place pin"}
          </span>
          <button
            type="button"
            onClick={() => setMapSize((size) => size === "expanded" ? "compact" : "expanded")}
            className="rounded p-1 hover:bg-navy-800 text-slate-400 hover:text-acid"
            aria-label={expanded ? "Minimize map" : "Expand map"}
            aria-expanded={expanded}
          >
            {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      )}

      <div ref={containerRef} className="flex-1 min-h-0 w-full" />

      {!isResults && (
        <div className="shrink-0 p-2 bg-navy-900 border-t border-slate-800">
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
