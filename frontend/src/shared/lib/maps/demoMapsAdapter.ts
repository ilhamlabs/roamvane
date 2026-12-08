import type { LatLng, MovementMode, RoundResult } from "@/shared/types/game";
import type {
  MapController,
  MapsAdapterBundle,
  MapsSdkLoader,
  PanoramaController,
  PanoramaResolver,
  ResolvedPanorama,
} from "./types";

class DemoMapsLoader implements MapsSdkLoader {
  private loaded = false;
  async load(): Promise<void> {
    this.loaded = true;
  }
  isLoaded(): boolean {
    return this.loaded;
  }
}

class DemoPanoramaResolver implements PanoramaResolver {
  async resolve(candidate: LatLng): Promise<ResolvedPanorama> {
    return {
      panoId: `demo:${candidate.lat.toFixed(4)}:${candidate.lng.toFixed(4)}`,
      actualCoords: candidate,
      heading: Math.abs(Math.round((candidate.lat * 17 + candidate.lng * 31) % 360)),
      pitch: 0,
    };
  }
}

function hashCoordSeed(panoId: string): { lat: number; lng: number } {
  const parts = panoId.split(":");
  if (parts.length >= 3) {
    const lat = Number(parts[1]);
    const lng = Number(parts[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return { lat, lng };
    }
  }
  return { lat: 48.8566, lng: 2.3522 };
}

class DemoPanoramaController implements PanoramaController {
  private container: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private stepButton: HTMLButtonElement | null = null;
  private startState: { panoId: string; heading: number; pitch: number } | null = null;
  private heading = 0;
  private pitch = 0;
  private stepOffset = 0;
  private mode: MovementMode = "MOVING";
  private dragging = false;
  private lastX = 0;
  private povCallbacks = new Set<(h: number, p: number) => void>();

  mount(container: HTMLElement): void {
    this.container = container;
    container.innerHTML = "";
    const wrapper = document.createElement("div");
    wrapper.className = "relative w-full h-full select-none overflow-hidden bg-navy-950";

    const canvas = document.createElement("canvas");
    canvas.className = "w-full h-full block cursor-grab active:cursor-grabbing";
    canvas.setAttribute("data-testid", "demo-panorama-canvas");
    wrapper.appendChild(canvas);

    const badge = document.createElement("div");
    badge.className =
      "pointer-events-none absolute top-16 left-4 rounded-md bg-amber-500/90 px-2.5 py-1 text-xs font-semibold text-navy-950 shadow";
    badge.textContent = "Demo world · Add a Maps key for real Street View";
    wrapper.appendChild(badge);

    const stepBtn = document.createElement("button");
    stepBtn.type = "button";
    stepBtn.className =
      "absolute bottom-24 left-1/2 -translate-x-1/2 rounded-full bg-slate-900/80 px-4 py-1.5 text-xs font-medium text-emerald-300 border border-emerald-500/40 hover:bg-slate-800";
    stepBtn.textContent = "Move Forward (Demo)";
    stepBtn.onclick = () => {
      if (this.mode !== "MOVING") return;
      this.stepOffset += 1;
      this.draw();
    };
    wrapper.appendChild(stepBtn);
    this.stepButton = stepBtn;

    canvas.addEventListener("pointerdown", (e) => {
      if (this.mode === "NMPZ") return;
      this.dragging = true;
      this.lastX = e.clientX;
    });
    window.addEventListener("pointermove", this.handleMove);
    window.addEventListener("pointerup", this.handleUp);

    container.appendChild(wrapper);
    this.canvas = canvas;
    this.draw();
  }

  private handleMove = (e: PointerEvent): void => {
    if (!this.dragging || this.mode === "NMPZ") return;
    const dx = e.clientX - this.lastX;
    this.lastX = e.clientX;
    this.heading = (this.heading - dx * 0.35 + 360) % 360;
    for (const cb of this.povCallbacks) cb(this.heading, this.pitch);
    this.draw();
  };

  private handleUp = (): void => {
    this.dragging = false;
  };

  setLocation(params: {
    panoId: string;
    heading: number;
    pitch: number;
    movementMode: MovementMode;
  }): void {
    this.startState = { panoId: params.panoId, heading: params.heading, pitch: params.pitch };
    this.heading = params.heading;
    this.pitch = params.pitch;
    this.stepOffset = 0;
    this.mode = params.movementMode;
    this.draw();
  }

  resetToStart(): void {
    if (!this.startState) return;
    this.heading = this.startState.heading;
    this.pitch = this.startState.pitch;
    this.stepOffset = 0;
    for (const cb of this.povCallbacks) cb(this.heading, this.pitch);
    this.draw();
  }

  setMovementMode(mode: MovementMode): void {
    this.mode = mode;
    this.draw();
  }

  onPovChange(cb: (heading: number, pitch: number) => void): () => void {
    this.povCallbacks.add(cb);
    return () => this.povCallbacks.delete(cb);
  }

  private draw(): void {
    if (this.stepButton) this.stepButton.hidden = this.mode !== "MOVING";
    const canvas = this.canvas;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width || 960));
    const h = Math.max(240, Math.floor(rect.height || 640));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { lat, lng } = hashCoordSeed(this.startState?.panoId ?? "");
    const absLat = Math.abs(lat);
    const skyTop = absLat > 55 ? "#172554" : "#0c4a6e";
    const skyBottom = absLat < 25 ? "#38bdf8" : "#7dd3fc";

    const grad = ctx.createLinearGradient(0, 0, 0, h * 0.56);
    grad.addColorStop(0, skyTop);
    grad.addColorStop(1, skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h * 0.56);

    const groundGrad = ctx.createLinearGradient(0, h * 0.56, 0, h);
    groundGrad.addColorStop(0, absLat < 22 ? "#ca8a04" : "#14532d");
    groundGrad.addColorStop(1, "#0f172a");
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, h * 0.56, w, h * 0.44);

    // Horizon skyline silhouettes modulated by heading + location seed
    ctx.fillStyle = "#0f172a";
    const shift = (this.heading / 360) * w;
    for (let i = -2; i < 14; i++) {
      const x = ((i * 110 - shift + w * 2) % (w + 120)) - 60;
      const buildingH = 26 + Math.abs(Math.sin(i * 1.9 + lat + lng)) * 78;
      ctx.fillRect(x, h * 0.56 - buildingH, 52, buildingH);
    }

    // Road perspective
    ctx.fillStyle = "#334155";
    ctx.beginPath();
    ctx.moveTo(w * 0.46, h * 0.56);
    ctx.lineTo(w * 0.54, h * 0.56);
    ctx.lineTo(w * 0.78, h);
    ctx.lineTo(w * 0.22, h);
    ctx.closePath();
    ctx.fill();

    // Signpost clue (hemisphere & climate hint without revealing exact answer)
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(w * 0.06, h * 0.44, 230, 58);
    ctx.strokeStyle = "#10b981";
    ctx.strokeRect(w * 0.06, h * 0.44, 230, 58);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "600 13px sans-serif";
    const hemi = lat >= 0 ? "Northern Hemisphere" : "Southern Hemisphere";
    const sunDir = lat >= 0 ? "Sun leans South" : "Sun leans North";
    ctx.fillText(`Demo Horizon • ${hemi}`, w * 0.06 + 12, h * 0.44 + 24);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "12px sans-serif";
    ctx.fillText(`${sunDir} • Step ${this.stepOffset} • ${this.mode}`, w * 0.06 + 12, h * 0.44 + 44);
  }

  destroy(): void {
    window.removeEventListener("pointermove", this.handleMove);
    window.removeEventListener("pointerup", this.handleUp);
    if (this.container) this.container.innerHTML = "";
    this.canvas = null;
    this.stepButton = null;
  }
}

class DemoMapController implements MapController {
  private container: HTMLElement | null = null;
  private svg: SVGSVGElement | null = null;
  private interactive = true;
  private guess: LatLng | null = null;
  private result: RoundResult | null = null;
  private clickCallbacks = new Set<(coords: LatLng) => void>();

  mount(container: HTMLElement): void {
    this.container = container;
    container.innerHTML = "";
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 360 180");
    svg.setAttribute("class", "w-full h-full bg-slate-900 select-none cursor-crosshair");
    svg.setAttribute("data-testid", "demo-guessing-map");

    svg.addEventListener("click", (e) => {
      if (!this.interactive) return;
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      // Include the SVG's letterboxing when translating a tap to map coordinates.
      const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
      if (point.x < 0 || point.x > 360 || point.y < 0 || point.y > 180) return;
      const lng = point.x - 180;
      const lat = Math.max(-85, Math.min(85, 90 - point.y));
      for (const cb of this.clickCallbacks) {
        cb({ lat: Number(lat.toFixed(4)), lng: Number(lng.toFixed(4)) });
      }
    });

    container.appendChild(svg);
    this.svg = svg;
    this.render();
  }

  setInteractive(enabled: boolean): void {
    this.interactive = enabled;
  }

  setGestureHandling(): void {
    // The schematic SVG has no scroll or drag navigation to configure.
  }

  resetView(): void {
    // The responsive schematic always displays the same world view.
  }

  setGuessMarker(coords: LatLng | null): void {
    if (this.guess?.lat === coords?.lat && this.guess?.lng === coords?.lng) return;
    this.guess = coords;
    this.render();
  }

  showRoundResults(result: RoundResult): void {
    if (this.result?.round_id === result.round_id) return;
    this.result = result;
    this.interactive = false;
    this.render();
  }

  clearResults(): void {
    this.result = null;
    this.guess = null;
    this.render();
  }

  onMapClick(cb: (coords: LatLng) => void): () => void {
    this.clickCallbacks.add(cb);
    return () => this.clickCallbacks.delete(cb);
  }

  triggerResize(): void {
    // SVG's viewBox responds to layout changes without rebuilding its contents.
  }

  private toXY(c: LatLng): { x: number; y: number } {
    return { x: c.lng + 180, y: 90 - c.lat };
  }

  private render(): void {
    if (!this.svg) return;
    const svgNS = "http://www.w3.org/2000/svg";
    this.svg.innerHTML = "";

    // Ocean & graticule
    const bg = document.createElementNS(svgNS, "rect");
    bg.setAttribute("width", "360");
    bg.setAttribute("height", "180");
    bg.setAttribute("fill", "#0c1b33");
    this.svg.appendChild(bg);

    // Simplified schematic continents
    const landmasses = [
      "M 35,35 L 115,30 L 120,65 L 85,82 L 45,75 Z", // North America
      "M 95,90 L 130,95 L 122,148 L 100,152 Z", // South America
      "M 168,35 L 215,32 L 212,62 L 170,65 Z", // Europe
      "M 168,68 L 218,70 L 222,125 L 185,132 L 165,98 Z", // Africa
      "M 218,30 L 310,32 L 315,92 L 245,96 L 220,65 Z", // Asia
      "M 280,115 L 332,115 L 335,148 L 282,148 Z", // Oceania
    ];
    for (const d of landmasses) {
      const path = document.createElementNS(svgNS, "path");
      path.setAttribute("d", d);
      path.setAttribute("fill", "#1e3a5f");
      path.setAttribute("stroke", "#335c8a");
      path.setAttribute("stroke-width", "0.7");
      this.svg.appendChild(path);
    }

    if (this.result) {
      const actualPt = this.toXY(this.result.actual_coords);
      for (const o of this.result.outcomes) {
        if (!o.guess_coords) continue;
        const gpt = this.toXY(o.guess_coords);
        const line = document.createElementNS(svgNS, "line");
        line.setAttribute("x1", String(gpt.x));
        line.setAttribute("y1", String(gpt.y));
        line.setAttribute("x2", String(actualPt.x));
        line.setAttribute("y2", String(actualPt.y));
        line.setAttribute("stroke", "#f59e0b");
        line.setAttribute("stroke-width", "1.5");
        line.setAttribute("stroke-dasharray", "3 2");
        this.svg.appendChild(line);

        const gdot = document.createElementNS(svgNS, "circle");
        gdot.setAttribute("cx", String(gpt.x));
        gdot.setAttribute("cy", String(gpt.y));
        gdot.setAttribute("r", "3.5");
        gdot.setAttribute("fill", "#f59e0b");
        this.svg.appendChild(gdot);
      }
      const adot = document.createElementNS(svgNS, "circle");
      adot.setAttribute("cx", String(actualPt.x));
      adot.setAttribute("cy", String(actualPt.y));
      adot.setAttribute("r", "4.5");
      adot.setAttribute("fill", "#10b981");
      adot.setAttribute("stroke", "#ffffff");
      adot.setAttribute("stroke-width", "1");
      this.svg.appendChild(adot);
      return;
    }

    if (this.guess) {
      const pt = this.toXY(this.guess);
      const pin = document.createElementNS(svgNS, "circle");
      pin.setAttribute("cx", String(pt.x));
      pin.setAttribute("cy", String(pt.y));
      pin.setAttribute("r", "4");
      pin.setAttribute("fill", "#f59e0b");
      pin.setAttribute("stroke", "#ffffff");
      pin.setAttribute("stroke-width", "1.2");
      this.svg.appendChild(pin);
    }
  }

  destroy(): void {
    if (this.container) this.container.innerHTML = "";
    this.svg = null;
    this.clickCallbacks.clear();
  }
}

export function createDemoMapsBundle(): MapsAdapterBundle {
  return {
    loader: new DemoMapsLoader(),
    resolver: new DemoPanoramaResolver(),
    createPanoramaController: () => new DemoPanoramaController(),
    createMapController: () => new DemoMapController(),
  };
}
