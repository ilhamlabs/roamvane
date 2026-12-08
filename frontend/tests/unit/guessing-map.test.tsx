import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createGoogleMapsBundle } from "@/shared/lib/maps/googleMapsAdapter";
import type { LatLng } from "@/shared/types/game";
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
  fireEvent.click(screen.getByRole("button", { name: "Minimize map" }));
  fireEvent.click(screen.getByTestId("submit-guess-btn"));

  expect(map.center).toEqual({ lat: -20, lng: 178 });
  expect(map.zoom).toBe(6);
  expect(markers.find((marker) => marker.map === map)).toBe(selectedMarker);
  act(() => map.clickAt({ lat: 0, lng: 0 }));
  expect(selectedMarker.position).toEqual({ lat: -18, lng: 179 });
  expect(screen.getByTestId("submit-guess-btn")).toBeDisabled();
  expect(screen.getByText("Guess locked in")).toBeVisible();
});
