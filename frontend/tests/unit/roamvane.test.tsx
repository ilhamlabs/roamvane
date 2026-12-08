import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import SetupWizardPage from "@/pages/setup/SetupWizardPage";
import { createDemoMapsBundle } from "@/shared/lib/maps/demoMapsAdapter";
import { GoogleMapsSdkLoader, resetGoogleSdkLoaderForTests } from "@/shared/lib/maps/googleMapsAdapter";
import { GuessingMapPane } from "@/widgets/guessing-map/GuessingMapPane";
import { RoundTimer } from "@/widgets/round-timer/RoundTimer";
import { StreetViewPane } from "@/widgets/street-view/StreetViewPane";
import { useMapsRuntime } from "@/features/room-session/useMapsRuntime";
import { publicApi } from "@/shared/api/client";
import type { BootstrapConfig } from "@/shared/types/game";
import type { RoomSnapshot } from "@/shared/types/game";
import { useRoomStore } from "@/entities/room/store";

describe("Roamvane Frontend Core", () => {
  it("renders RoundTimer from deadline and supports untimed mode", () => {
    const future = Date.now() + 65_000;
    const { rerender } = render(<RoundTimer deadlineEpochMs={future} durationSec={90} />);
    expect(screen.getByTestId("round-timer").textContent).toMatch(/1:0[45]/);

    rerender(<RoundTimer deadlineEpochMs={null} durationSec={0} />);
    expect(screen.getByText("Untimed")).toBeInTheDocument();
  });

  it("mounts Demo StreetViewPane and reuses PanoramaController across rounds", () => {
    const adapter = createDemoMapsBundle();
    const { rerender } = render(
      <StreetViewPane
        adapter={adapter}
        panoId="demo:48.8566:2.3522"
        heading={90}
        pitch={0}
        movementMode="NO_MOVE"
      />,
    );
    expect(screen.getByTestId("demo-panorama-canvas")).toBeInTheDocument();
    expect(screen.getByTestId("play-style-indicator")).toHaveTextContent("360° panorama");

    rerender(
      <StreetViewPane
        adapter={adapter}
        panoId="demo:35.6762:139.6503"
        heading={180}
        pitch={0}
        movementMode="NMPZ"
      />,
    );
    expect(screen.getByTestId("play-style-indicator")).toHaveTextContent("Locked view");
  });

  it("places a guess marker and submits guess on GuessingMapPane, then shows results", () => {
    const adapter = createDemoMapsBundle();
    const onSelect = vi.fn();
    const onSubmit = vi.fn();

    const { rerender } = render(
      <GuessingMapPane
        adapter={adapter}
        pendingGuess={null}
        hasSubmitted={false}
        roundResult={null}
        onSelectGuess={onSelect}
        onSubmitGuess={onSubmit}
      />,
    );

    const submitBtn = screen.getByTestId("submit-guess-btn");
    expect(submitBtn).toBeDisabled();

    rerender(
      <GuessingMapPane
        adapter={adapter}
        pendingGuess={{ lat: 48.85, lng: 2.35 }}
        hasSubmitted={false}
        roundResult={null}
        onSelectGuess={onSelect}
        onSubmitGuess={onSubmit}
      />,
    );
    expect(submitBtn).not.toBeDisabled();
    fireEvent.click(submitBtn);
    expect(onSubmit).toHaveBeenCalledTimes(1);

    rerender(
      <GuessingMapPane
        adapter={adapter}
        pendingGuess={{ lat: 48.85, lng: 2.35 }}
        hasSubmitted={true}
        roundResult={{
          round_id: "r1",
          round_index: 0,
          actual_coords: { lat: 48.8566, lng: 2.3522 },
          pano_id: "demo:48.8566:2.3522",
          outcomes: [
            {
              player_id: "p1",
              display_name: "Explorer",
              guess_coords: { lat: 48.85, lng: 2.35 },
              distance_meters: 750,
              score: 4998,
              team_id: null,
              damage_taken: 0,
              eliminated_this_round: false,
              remaining_health: null,
            },
          ],
        }}
        onSelectGuess={onSelect}
        onSubmitGuess={onSubmit}
      />,
    );
    expect(screen.getByTestId("demo-guessing-map")).toBeInTheDocument();
  });

  it("steps through SetupWizardPage including Demo Mode option", () => {
    render(
      <MemoryRouter>
        <SetupWizardPage />
      </MemoryRouter>,
    );
    expect(screen.getByText(/1. Welcome to Roamvane/i)).toBeInTheDocument();
    fireEvent.click(screen.getByText("Continue"));
    expect(screen.getByText(/2. Google Maps JavaScript API Setup/i)).toBeInTheDocument();
  });

  it("loads Google Maps SDK script exactly once per document for a key", async () => {
    resetGoogleSdkLoaderForTests();
    const loader = new GoogleMapsSdkLoader();
    const p1 = loader.load("AIzaSyTestKey123");
    const p2 = loader.load("AIzaSyTestKey123");
    expect(p1).toBe(p2);
    const scripts = document.querySelectorAll("#roamvane-gmaps-sdk");
    expect(scripts.length).toBe(1);
    window.google = { maps: { Map: class {}, StreetViewPanorama: class {} } };
    scripts[0]?.dispatchEvent(new Event("load"));
    await p1;
    expect(loader.isLoaded()).toBe(true);
  });

  it("reserves both SDK objects for every client before reporting Maps ready", async () => {
    const adapter = createDemoMapsBundle();
    let finishLoading: () => void = () => {};
    adapter.loader.load = vi.fn(() => new Promise<void>((resolve) => { finishLoading = resolve; }));
    const reserve = vi.spyOn(publicApi, "reserveUsage").mockResolvedValue({ allowed: true,
      demo_mode: false, warning_triggered: false, cutoff_reached: false, monthly_used: 1, monthly_cap: 100 });
    const config = { demo_mode: false, maps_api_key: "synthetic-key" } as BootstrapConfig;
    const error = vi.fn();
    const { result } = renderHook(() => useMapsRuntime(adapter, config, "guest-token", error));
    await waitFor(() => expect(adapter.loader.load).toHaveBeenCalledOnce());
    expect(reserve.mock.calls.map((call) => call[1])).toEqual(["dynamic_maps", "dynamic_street_view"]);
    expect(result.current).toBe(false);
    finishLoading();
    await waitFor(() => expect(result.current).toBe(true));
    expect(error).not.toHaveBeenCalled();
    reserve.mockRestore();
  });

  it("retains the guessing controller when callback identity changes", () => {
    const adapter = createDemoMapsBundle();
    const create = vi.spyOn(adapter, "createMapController");
    const props = { adapter, pendingGuess: null, hasSubmitted: false, roundResult: null,
      onSelectGuess: vi.fn(), onSubmitGuess: vi.fn() };
    const { rerender } = render(<GuessingMapPane {...props} />);
    rerender(<GuessingMapPane {...props} onSelectGuess={vi.fn()} />);
    expect(create).toHaveBeenCalledOnce();
  });

  it("ignores a delayed room response from an earlier revision", () => {
    const latest = { id: "room", revision: 9, match: null } as RoomSnapshot;
    useRoomStore.getState().setRoom(latest);
    useRoomStore.getState().setRoom({ ...latest, revision: 8 });
    expect(useRoomStore.getState().room?.revision).toBe(9);
    useRoomStore.getState().setRoom(null);
  });
});
