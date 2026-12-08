import type { LatLng, MovementMode, RoundResult } from "@/shared/types/game";
import type {
  MapController,
  MapsAdapterBundle,
  MapsSdkLoader,
  MapsValidationResult,
  PanoramaController,
  PanoramaResolver,
  ResolvedPanorama,
} from "./types";

declare global {
  interface Window {
    google?: {
      maps?: {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        [key: string]: any;
      };
    };
    gm_authFailure?: () => void;
    __roamvaneMapsReady?: () => void;
  }
}

let sdkLoadPromise: Promise<void> | null = null;
let loadedKey: string | null = null;
let authFailureDetected = false;

export function resetGoogleSdkLoaderForTests(): void {
  sdkLoadPromise = null;
  loadedKey = null;
  authFailureDetected = false;
}

export class GoogleMapsSdkLoader implements MapsSdkLoader {
  isLoaded(): boolean {
    return !authFailureDetected && Boolean(window.google?.maps?.Map && window.google?.maps?.StreetViewPanorama);
  }

  load(apiKey: string): Promise<void> {
    if (authFailureDetected) {
      return Promise.reject(new Error("Google Maps authentication failed. Correct the key restrictions and reload."));
    }
    if (this.isLoaded() && loadedKey === apiKey && !authFailureDetected) {
      return Promise.resolve();
    }
    if (sdkLoadPromise && loadedKey === apiKey) {
      return sdkLoadPromise;
    }
    if (loadedKey && loadedKey !== apiKey) {
      return Promise.reject(new Error("The Maps key changed. Reload this page before validating the new key."));
    }

    authFailureDetected = false;
    loadedKey = apiKey;

    sdkLoadPromise = new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error("Network timeout loading Google Maps. Reload to retry.")), 20_000);
      window.gm_authFailure = () => {
        window.clearTimeout(timeout);
        authFailureDetected = true;
        reject(
          new Error(
            "Google Maps authentication failed. Check API key, billing, Maps JavaScript API enablement, and HTTP referrer restrictions.",
          ),
        );
      };

      const existing = document.getElementById("roamvane-gmaps-sdk");
      if (existing) {
        existing.remove();
      }

      const script = document.createElement("script");
      script.id = "roamvane-gmaps-sdk";
      script.async = true;
      script.defer = true;
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
        apiKey,
      )}&loading=async&callback=__roamvaneMapsReady&v=weekly`;

      window.__roamvaneMapsReady = () => {
        window.clearTimeout(timeout);
        if (authFailureDetected) return;
        if (!window.google?.maps) {
          reject(new Error("Google Maps SDK loaded without google.maps namespace."));
          return;
        }
        resolve();
      };
      script.onload = () => {
        if (window.google?.maps?.Map && window.google?.maps?.StreetViewPanorama) {
          window.__roamvaneMapsReady?.();
        }
      };
      script.onerror = () => {
        window.clearTimeout(timeout);
        sdkLoadPromise = null;
        loadedKey = null;
        reject(new Error("Network failure while loading Google Maps JavaScript SDK."));
      };
      document.head.appendChild(script);
    });

    return sdkLoadPromise;
  }
}

export async function validateGoogleMapsKeyInBrowser(
  apiKey: string,
): Promise<MapsValidationResult> {
  const loader = new GoogleMapsSdkLoader();
  try {
    await loader.load(apiKey);
    const gm = window.google?.maps;
    if (!gm?.StreetViewService) {
      return {
        ok: false,
        errorCode: "API_NOT_ENABLED",
        message: "Maps JavaScript API loaded without StreetViewService.",
      };
    }
    const sv = new gm.StreetViewService();
    const result = await new Promise<MapsValidationResult>((resolve) => {
      const timeout = window.setTimeout(() => resolve({ ok: false, errorCode: "NETWORK_FAILURE",
        message: "Street View validation timed out. Check network and Google Cloud Console errors." }), 15_000);
      sv.getPanorama(
        { location: { lat: 48.8566, lng: 2.3522 }, radius: 500 },
        (_data: unknown, status: string) => {
          window.clearTimeout(timeout);
          if (authFailureDetected) {
            resolve({
              ok: false,
              errorCode: "INVALID_KEY",
              message:
                "Google Maps rejected the key (check billing, Maps JavaScript API, and HTTP referrer restrictions).",
            });
            return;
          }
          if (status === "OK") {
            resolve({
              ok: true,
              message: "Google Maps JavaScript API and Street View verified successfully.",
            });
          } else if (status === "OVER_QUERY_LIMIT") {
            resolve({
              ok: false,
              errorCode: "QUOTA_EXCEEDED",
              message: "Google Maps quota exceeded for this key.",
            });
          } else if (status === "REQUEST_DENIED") {
            resolve({
              ok: false,
              errorCode: "API_NOT_ENABLED",
              message: "Request denied. Ensure Maps JavaScript API and billing are enabled.",
            });
          } else {
            resolve({
              ok: false,
              errorCode: "STREET_VIEW_UNAVAILABLE",
              message: `Street View probe returned status: ${status}`,
            });
          }
        },
      );
    });
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to validate Google Maps key.";
    const code = message.toLowerCase().includes("network")
      ? "NETWORK_FAILURE"
      : "INVALID_KEY";
    return { ok: false, errorCode: code, message };
  }
}

export class GooglePanoramaResolver implements PanoramaResolver {
  async resolve(candidate: LatLng, radiusMeters = 5000, movementMode: MovementMode = "MOVING"): Promise<ResolvedPanorama | null> {
    const gm = window.google?.maps;
    if (!gm?.StreetViewService) return null;
    const service = new gm.StreetViewService();
    return new Promise((resolve) => {
      const timeout = window.setTimeout(() => resolve(null), 10_000);
      service.getPanorama(
        {
          location: candidate,
          radius: radiusMeters,
          preference: gm.StreetViewPreference?.NEAREST,
          sources: movementMode === "MOVING"
            ? [gm.StreetViewSource?.GOOGLE ?? "google", gm.StreetViewSource?.OUTDOOR ?? "outdoor"]
            : [gm.StreetViewSource?.OUTDOOR ?? "outdoor"],
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (data: any, status: string) => {
          window.clearTimeout(timeout);
          if (status === "OK" && data?.location?.pano && data?.location?.latLng) {
            // Moving games need a real route out of the starting panorama.
            if (movementMode === "MOVING" && (!Array.isArray(data.links)
              || !data.links.some((link: { pano?: string }) => link.pano && link.pano !== data.location.pano))) {
              resolve(null);
              return;
            }
            resolve({
              panoId: String(data.location.pano),
              actualCoords: {
                lat: Number(data.location.latLng.lat()),
                lng: Number(data.location.latLng.lng()),
              },
              heading: 0,
              pitch: 0,
            });
          } else {
            resolve(null);
          }
        },
      );
    });
  }
}

export class GooglePanoramaController implements PanoramaController {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private pano: any = null;
  private startState: { panoId: string; heading: number; pitch: number } | null = null;
  private currentMode: MovementMode = "MOVING";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private listeners: any[] = [];
  private povCallbacks = new Set<(heading: number, pitch: number) => void>();

  mount(container: HTMLElement): void {
    const gm = window.google?.maps;
    if (!gm?.StreetViewPanorama) return;
    if (this.pano) return;

    // Create at most one active StreetViewPanorama instance and reuse across rounds.
    this.pano = new gm.StreetViewPanorama(container, {
      addressControl: false,
      showRoadLabels: false,
      fullscreenControl: false,
      enableCloseButton: false,
      motionTracking: false,
      motionTrackingControl: false,
      panControl: true,
      zoomControl: true,
      linksControl: true,
      clickToGo: true,
    });

    const povListener = this.pano.addListener("pov_changed", () => {
      const pov = this.pano?.getPov?.();
      if (!pov) return;
      if (this.currentMode === "NMPZ" && this.startState) {
        if (
          Math.abs(pov.heading - this.startState.heading) > 0.1 ||
          Math.abs(pov.pitch - this.startState.pitch) > 0.1
        ) {
          this.pano.setPov({ heading: this.startState.heading, pitch: this.startState.pitch });
          return;
        }
      }
      for (const cb of this.povCallbacks) {
        cb(Number(pov.heading ?? 0), Number(pov.pitch ?? 0));
      }
    });
    this.listeners.push(povListener);

    const panoListener = this.pano.addListener("pano_changed", () => {
      if (this.currentMode !== "MOVING" && this.startState) {
        const cur = this.pano?.getPano?.();
        if (cur && cur !== this.startState.panoId) {
          this.pano.setPano(this.startState.panoId);
        }
      }
    });
    this.listeners.push(panoListener);
    this.listeners.push(this.pano.addListener("zoom_changed", () => {
      if (this.currentMode === "NMPZ" && this.pano.getZoom() !== 1) this.pano.setZoom(1);
    }));
  }

  setLocation(params: {
    panoId: string;
    heading: number;
    pitch: number;
    movementMode: MovementMode;
  }): void {
    this.startState = {
      panoId: params.panoId,
      heading: params.heading,
      pitch: params.pitch,
    };
    this.setMovementMode(params.movementMode);
    if (!this.pano) return;
    this.pano.setPano(params.panoId);
    this.pano.setPov({ heading: params.heading, pitch: params.pitch });
    this.pano.setZoom(1);
  }

  resetToStart(): void {
    if (!this.pano || !this.startState) return;
    this.pano.setPano(this.startState.panoId);
    this.pano.setPov({ heading: this.startState.heading, pitch: this.startState.pitch });
    this.pano.setZoom(1);
  }

  setMovementMode(mode: MovementMode): void {
    this.currentMode = mode;
    if (!this.pano) return;
    const allowMove = mode === "MOVING";
    const allowPanZoom = mode !== "NMPZ";
    this.pano.setOptions({
      linksControl: allowMove,
      clickToGo: allowMove,
      panControl: allowPanZoom,
      zoomControl: allowPanZoom,
      scrollwheel: allowPanZoom,
      disableDoubleClickZoom: !allowPanZoom,
      disableDefaultUI: !allowPanZoom,
      keyboardShortcuts: mode === "MOVING",
    });
  }

  onPovChange(cb: (heading: number, pitch: number) => void): () => void {
    this.povCallbacks.add(cb);
    return () => {
      this.povCallbacks.delete(cb);
    };
  }

  destroy(): void {
    const gm = window.google?.maps;
    if (gm?.event) {
      for (const l of this.listeners) {
        gm.event.removeListener(l);
      }
    }
    this.listeners = [];
    this.povCallbacks.clear();
    this.pano?.setVisible(false);
    this.pano = null;
  }
}

export class GoogleMapController implements MapController {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private map: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private guessMarker: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private resultOverlays: any[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private clickListener: any = null;
  private interactive = true;
  private guessPosition: LatLng | null = null;
  private resultRoundId: string | null = null;
  private gestureHandling: "cooperative" | "greedy" = "cooperative";
  private clickCallbacks = new Set<(coords: LatLng) => void>();

  mount(container: HTMLElement): void {
    const gm = window.google?.maps;
    if (!gm?.Map || this.map) return;

    this.map = new gm.Map(container, {
      center: { lat: 20, lng: 0 },
      zoom: 2,
      minZoom: 1,
      mapTypeId: "hybrid",
      streetViewControl: false,
      mapTypeControl: false,
      fullscreenControl: false,
      clickableIcons: false,
      gestureHandling: this.gestureHandling,
      tilt: 0,
      heading: 0,
      tiltInteractionEnabled: false,
      headingInteractionEnabled: false,
      rotateControl: false,
      cameraControl: false,
      zoomControl: true,
      disableDoubleClickZoom: true,
    });

    this.clickListener = this.map.addListener(
      "click",
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (e: any) => {
        if (!this.interactive || !e?.latLng) return;
        const coords = { lat: Number(e.latLng.lat()), lng: Number(e.latLng.lng()) };
        for (const cb of this.clickCallbacks) {
          cb(coords);
        }
      },
    );
  }

  setInteractive(enabled: boolean): void {
    this.interactive = enabled;
  }

  setGestureHandling(mode: "cooperative" | "greedy"): void {
    if (this.gestureHandling === mode) return;
    this.gestureHandling = mode;
    this.map?.setOptions({ gestureHandling: mode });
  }

  resetView(): void {
    this.map?.setCenter({ lat: 20, lng: 0 });
    this.map?.setZoom(2);
  }

  setGuessMarker(coords: LatLng | null): void {
    const gm = window.google?.maps;
    if (!gm?.Marker || !this.map) return;
    if (!coords) {
      this.guessPosition = null;
      if (this.guessMarker) {
        this.guessMarker.setMap(null);
        this.guessMarker = null;
      }
      return;
    }
    if (this.guessPosition?.lat === coords.lat && this.guessPosition.lng === coords.lng) return;
    this.guessPosition = { ...coords };
    if (!this.guessMarker) {
      this.guessMarker = new gm.Marker({
        position: coords,
        map: this.map,
        title: "Your Guess",
      });
    } else {
      this.guessMarker.setPosition(coords);
    }
  }

  showRoundResults(result: RoundResult): void {
    const gm = window.google?.maps;
    if (!gm || !this.map || this.resultRoundId === result.round_id) return;
    this.clearResults();
    this.resultRoundId = result.round_id;
    this.setInteractive(false);

    const bounds = new gm.LatLngBounds();
    bounds.extend(result.actual_coords);

    const actualMarker = new gm.Marker({
      position: result.actual_coords,
      map: this.map,
      title: "Actual Location",
      icon: {
        path: gm.SymbolPath.CIRCLE,
        scale: 9,
        fillColor: "#10b981",
        fillOpacity: 1,
        strokeColor: "#ffffff",
        strokeWeight: 2,
      },
    });
    this.resultOverlays.push(actualMarker);

    for (const outcome of result.outcomes) {
      if (!outcome.guess_coords) continue;
      bounds.extend(outcome.guess_coords);
      const marker = new gm.Marker({
        position: outcome.guess_coords,
        map: this.map,
        title: `${outcome.display_name} (${outcome.score} pts)`,
      });
      const line = new gm.Polyline({
        path: [outcome.guess_coords, result.actual_coords],
        geodesic: true,
        strokeColor: "#f59e0b",
        strokeOpacity: 0.85,
        strokeWeight: 2,
        map: this.map,
      });
      this.resultOverlays.push(marker, line);
    }
    this.map.fitBounds(bounds, 48);
  }

  clearResults(): void {
    for (const overlay of this.resultOverlays) {
      overlay.setMap(null);
    }
    this.resultOverlays = [];
    this.resultRoundId = null;
    this.setGuessMarker(null);
  }

  onMapClick(cb: (coords: LatLng) => void): () => void {
    this.clickCallbacks.add(cb);
    return () => {
      this.clickCallbacks.delete(cb);
    };
  }

  triggerResize(): void {
    const gm = window.google?.maps;
    if (gm?.event && this.map) {
      const center = this.map.getCenter?.();
      const zoom = this.map.getZoom?.();
      gm.event.trigger(this.map, "resize");
      if (center?.equals?.(this.map.getCenter?.()) === false) this.map.setCenter(center);
      if (zoom !== undefined && this.map.getZoom?.() !== zoom) this.map.setZoom(zoom);
    }
  }

  destroy(): void {
    const gm = window.google?.maps;
    if (gm?.event && this.clickListener) {
      gm.event.removeListener(this.clickListener);
    }
    this.clearResults();
    this.clickCallbacks.clear();
    this.map = null;
  }
}

export function createGoogleMapsBundle(): MapsAdapterBundle {
  return {
    loader: new GoogleMapsSdkLoader(),
    resolver: new GooglePanoramaResolver(),
    createPanoramaController: () => new GooglePanoramaController(),
    createMapController: () => new GoogleMapController(),
  };
}
