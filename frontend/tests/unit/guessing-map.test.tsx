import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createGoogleMapsBundle, GoogleMapController } from "@/shared/lib/maps/googleMapsAdapter";
import type { LatLng, RoundResult } from "@/shared/types/game";
import { GuessingMapPane } from "@/widgets/guessing-map/GuessingMapPane";

const previousGoogle = window.google;

afterEach(() => {
  cleanup();
  window.google = previousGoogle;
});

it("keeps the viewed region and zoom when placing, moving, and submitting a guess", () => {
  // Model the SDK's viewport so camera resets are observable through the real adapter.
  const maps: MapSdk[] = [];
  const markers: MarkerSdk[] = [];

  class MapSdk {
    center: LatLng;
    zoom: number;
    gestureHandling = "cooperative";
    private click: ((event: { latLng: { lat(): number; lng(): number } }) => void) | null = null;

    constructor(_container: HTMLElement, options: { center: LatLng; zoom: number }) {
      this.center = options.center;
      this.zoom = options.zoom;
      maps.push(this);
    }

    addListener(_event: string, callback: NonNullable<MapSdk["click"]>) {
      this.click = callback;
      return {};
    }

    setCenter(center: LatLng) { this.center = center; }
    setZoom(zoom: number) { this.zoom = zoom; }
    setOptions(options: { gestureHandling: string }) { this.gestureHandling = options.gestureHandling; }
    clickAt(coords: LatLng) {
      this.click?.({ latLng: { lat: () => coords.lat, lng: () => coords.lng } });
    }
  }

  class MarkerSdk {
    position: LatLng;
    map: MapSdk | null;

    constructor(options: { position: LatLng; map: MapSdk }) {
      this.position = options.position;
      this.map = options.map;
      markers.push(this);
    }

    setPosition(coords: LatLng) { this.position = coords; }
    setMap(value: MapSdk | null) { this.map = value; }
  }

  window.google = { maps: { Map: MapSdk, Marker: MarkerSdk, event: { removeListener: vi.fn() } } };
  const adapter = createGoogleMapsBundle();

  function GuessingGame() {
    const [guess, setGuess] = useState<LatLng | null>(null);
    const [submitted, setSubmitted] = useState(false);
    return <GuessingMapPane adapter={adapter} pendingGuess={guess} hasSubmitted={submitted}
      roundResult={null} onSelectGuess={setGuess} onSubmitGuess={() => setSubmitted(true)} />;
  }

  render(<GuessingGame />);
  const map = maps[0]!;

  for (const { center, guess, zoom } of [
    { center: { lat: 45, lng: -125 }, guess: { lat: 44, lng: -123 }, zoom: 7 },
    { center: { lat: 37, lng: 140 }, guess: { lat: 36, lng: 139 }, zoom: 9 },
    { center: { lat: -20, lng: 178 }, guess: { lat: -18, lng: 179 }, zoom: 6 },
  ]) {
    map.setCenter(center);
    map.setZoom(zoom);
    act(() => map.clickAt(guess));

    expect(map.center).toEqual(center);
    expect(map.zoom).toBe(zoom);
    expect(markers.filter((marker) => marker.map === map)).toHaveLength(1);
    expect(markers.find((marker) => marker.map === map)?.position).toEqual(guess);
    expect(screen.getByText("Pin placed. Make it count.")).toBeVisible();
  }

  const selectedMarker = markers.find((marker) => marker.map === map)!;
  fireEvent.click(screen.getByRole("button", { name: "Expand map" }));
  expect(map.gestureHandling).toBe("greedy");
  fireEvent.keyDown(window, { key: "Escape" });
  expect(map.gestureHandling).toBe("cooperative");
  fireEvent.click(screen.getByRole("button", { name: "Expand map" }));
  fireEvent.click(screen.getByRole("button", { name: "Minimize map" }));
  fireEvent.click(screen.getByTestId("submit-guess-btn"));

  expect(map.center).toEqual({ lat: -20, lng: 178 });
  expect(map.zoom).toBe(6);
  expect(markers.find((marker) => marker.map === map)).toBe(selectedMarker);
  act(() => map.clickAt({ lat: 0, lng: 0 }));
  expect(selectedMarker.position).toEqual({ lat: -18, lng: 179 });
  expect(screen.getByTestId("submit-guess-btn")).toBeDisabled();
  expect(screen.getByText("Guess locked in")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Reset map view" }));
  expect(map.center).toEqual({ lat: 20, lng: 0 });
  expect(map.zoom).toBe(2);
  expect(selectedMarker.position).toEqual({ lat: -18, lng: 179 });
});

it("keeps results and pin updates from repeatedly redrawing or resetting the camera", () => {
  const map = { setCenter: vi.fn(), setZoom: vi.fn(), addListener: vi.fn(), fitBounds: vi.fn() };
  const marker = { setMap: vi.fn(), setPosition: vi.fn() };
  const makeMap = vi.fn(function () { return map; });
  const makeMarker = vi.fn(function () { return marker; });
  window.google = { maps: {
    Map: makeMap, Marker: makeMarker, SymbolPath: { CIRCLE: 0 },
    LatLngBounds: class { extend() {} }, event: { removeListener: vi.fn() },
  } };
  const controller = new GoogleMapController();
  controller.mount(document.createElement("div"));
  expect(makeMap).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
    mapTypeId: "hybrid", tilt: 0, heading: 0, gestureHandling: "cooperative",
    rotateControl: false, tiltInteractionEnabled: false, disableDoubleClickZoom: true,
  }));
  controller.setGuessMarker({ lat: 10, lng: 15 });
  controller.setGuessMarker({ lat: 10, lng: 15 });
  expect(makeMarker).toHaveBeenCalledOnce();
  expect(marker.setPosition).not.toHaveBeenCalled();
  controller.setGuessMarker({ lat: 11, lng: 16 });
  expect(marker.setPosition).toHaveBeenCalledOnce();
  const result: RoundResult = { round_id: "r1", round_index: 0, actual_coords: { lat: 20, lng: 30 }, pano_id: "pano", outcomes: [] };
  controller.showRoundResults(result);
  controller.showRoundResults({ ...result });
  expect(map.fitBounds).toHaveBeenCalledOnce();
  controller.clearResults();
  expect(map.setCenter).not.toHaveBeenCalled();
  expect(map.setZoom).not.toHaveBeenCalled();
  expect(marker.setMap).toHaveBeenCalledWith(null);
  controller.destroy();
});

it("restores the viewed region only if an SDK resize changed it", () => {
  const center = { equals: (other: unknown) => other === center };
  let currentCenter: unknown = center;
  let currentZoom = 8;
  const map = { addListener: vi.fn(), getCenter: () => currentCenter, getZoom: () => currentZoom,
    setCenter: vi.fn((value: unknown) => { currentCenter = value; }),
    setZoom: vi.fn((value: number) => { currentZoom = value; }) };
  const resize = vi.fn();
  window.google = { maps: { Map: vi.fn(function () { return map; }), event: { trigger: resize } } };
  const controller = new GoogleMapController();
  controller.mount(document.createElement("div"));
  controller.triggerResize();
  expect(map.setCenter).not.toHaveBeenCalled();
  expect(map.setZoom).not.toHaveBeenCalled();
  resize.mockImplementation(() => { currentCenter = {}; currentZoom = 2; });
  controller.triggerResize();
  expect(currentCenter).toBe(center);
  expect(currentZoom).toBe(8);
  expect(resize).toHaveBeenCalledTimes(2);
});
