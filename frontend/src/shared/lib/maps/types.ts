import type { LatLng, MovementMode, RoundResult } from "@/shared/types/game";

export interface ResolvedPanorama {
  panoId: string;
  actualCoords: LatLng;
  heading: number;
  pitch: number;
}

export interface MapsValidationResult {
  ok: boolean;
  errorCode?:
    | "INVALID_KEY"
    | "API_NOT_ENABLED"
    | "BILLING_NOT_ENABLED"
    | "REFERER_NOT_ALLOWED"
    | "QUOTA_EXCEEDED"
    | "NETWORK_FAILURE"
    | "STREET_VIEW_UNAVAILABLE";
  message: string;
}

export interface MapsSdkLoader {
  load(apiKey: string): Promise<void>;
  isLoaded(): boolean;
}

export interface PanoramaResolver {
  resolve(candidate: LatLng, radiusMeters?: number, movementMode?: MovementMode): Promise<ResolvedPanorama | null>;
}

export interface PanoramaController {
  mount(container: HTMLElement): void;
  setLocation(params: {
    panoId: string;
    heading: number;
    pitch: number;
    movementMode: MovementMode;
  }): void;
  resetToStart(): void;
  setMovementMode(mode: MovementMode): void;
  onPovChange(cb: (heading: number, pitch: number) => void): () => void;
  destroy(): void;
}

export interface MapController {
  mount(container: HTMLElement): void;
  setInteractive(enabled: boolean): void;
  setGestureHandling(mode: "cooperative" | "greedy"): void;
  resetView(): void;
  setGuessMarker(coords: LatLng | null): void;
  showRoundResults(result: RoundResult): void;
  clearResults(): void;
  onMapClick(cb: (coords: LatLng) => void): () => void;
  triggerResize(): void;
  destroy(): void;
}

export interface MapsAdapterBundle {
  loader: MapsSdkLoader;
  resolver: PanoramaResolver;
  createPanoramaController(): PanoramaController;
  createMapController(): MapController;
}
