import { memo, useEffect, useRef, useState } from "react";
import { Compass, RotateCcw } from "lucide-react";
import type { MapsAdapterBundle, PanoramaController } from "@/shared/lib/maps/types";
import type { MovementMode } from "@/shared/types/game";
import { playStyleLabel } from "@/shared/lib/playStyles";
import { Badge, Button } from "@/shared/ui/Primitives";

interface StreetViewPaneProps {
  adapter: MapsAdapterBundle;
  panoId: string | null;
  heading: number;
  pitch: number;
  movementMode: MovementMode;
}

export const StreetViewPane = memo(function StreetViewPane({
  adapter,
  panoId,
  heading,
  pitch,
  movementMode,
}: StreetViewPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<PanoramaController | null>(null);
  const [liveHeading, setLiveHeading] = useState(heading);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ctrl = adapter.createPanoramaController();
    ctrl.mount(el);
    let frame: number | null = null;
    let latestHeading = 0;
    const unsub = ctrl.onPovChange((h) => {
      latestHeading = Math.round(h);
      if (frame !== null) return;
      frame = requestAnimationFrame(() => { frame = null; setLiveHeading(latestHeading); });
    });
    controllerRef.current = ctrl;
    return () => {
      unsub();
      if (frame !== null) cancelAnimationFrame(frame);
      ctrl.destroy();
      controllerRef.current = null;
    };
  }, [adapter]);

  useEffect(() => {
    if (!panoId || !controllerRef.current) return;
    controllerRef.current.setLocation({
      panoId,
      heading,
      pitch,
      movementMode,
    });
    setLiveHeading(Math.round(heading));
  }, [adapter, panoId, heading, pitch, movementMode]);

  const cardinal = (() => {
    const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    return dirs[Math.round(((liveHeading % 360) + 360) % 360 / 45) % 8] ?? "N";
  })();

  return (
    <div className="relative w-full h-full bg-navy-950">
      <div ref={containerRef} className="w-full h-full" data-testid="street-view-container" />

      <div className="pointer-events-none absolute bottom-12 left-4 flex items-center gap-2 z-10">
        <div className="pointer-events-auto flex items-center gap-2 rounded-lg bg-navy-950/85 px-3 py-1.5 text-xs text-slate-200 border border-slate-700 shadow">
          <Compass className="w-4 h-4 text-emerald-400" />
          <span className="font-mono font-semibold">
            {cardinal} ({Math.round(((liveHeading % 360) + 360) % 360)}°)
          </span>
        </div>
        <Badge tone="neutral" data-testid="play-style-indicator">{playStyleLabel(movementMode)}</Badge>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="pointer-events-auto"
          onClick={() => controllerRef.current?.resetToStart()}
          title="Return to starting panorama"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Start</span>
        </Button>
      </div>
    </div>
  );
});
