import type { MovementMode } from "@/shared/types/game";

export const PLAY_STYLES = [
  { mode: "MOVING", label: "Street View", description: "Move along connected streets. Pan and zoom freely." },
  { mode: "NO_MOVE", label: "360° panorama", description: "Look around and zoom, but stay in one place." },
  { mode: "NMPZ", label: "Locked view", description: "One view. No moving, panning, or zooming." },
] satisfies { mode: MovementMode; label: string; description: string }[];

export function playStyleLabel(mode: MovementMode): string {
  return PLAY_STYLES.find((style) => style.mode === mode)!.label;
}
