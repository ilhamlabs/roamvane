import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useRoomStore } from "@/entities/room/store";
import { useSessionStore } from "@/entities/session/store";
import { useSaveGuessSelection } from "@/features/room-session/useSaveGuessSelection";
import { ApiError, publicApi } from "@/shared/api/client";
import type { RoomSnapshot } from "@/shared/types/game";

const previousSession = useSessionStore.getState();
const room: RoomSnapshot = { id: "room", revision: 1, code: "ABC234", invite_token: "invite", host_player_id: "host",
  is_multiplayer: false, players: [], teams: [], settings: { mode: "CLASSIC", map_id: "world", round_count: 5,
    round_duration_sec: 45, movement_mode: "MOVING", max_players: 20, auto_advance: false, score_scale_km: 2000, starting_health: 6000 },
  match: { match_id: "match", status: "ROUND_ACTIVE", current_round_index: 0, current_round: {
    round_id: "round", round_index: 0, pano_id: "pano", heading: 0, pitch: 0, deadline_epoch_ms: null,
    submitted_player_ids: [], is_closed: false,
  } } };

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useSessionStore.setState(previousSession);
  useRoomStore.getState().setRoom(null);
  useRoomStore.getState().resetMatchUi();
});

function start() {
  useSessionStore.setState({ sessionToken: "player-token" });
  useRoomStore.getState().setRoom(room);
  return renderHook(() => useSaveGuessSelection());
}

it("saves the first pin immediately and coalesces rapid moves into the latest pin", async () => {
  let finish: (value: unknown) => void = () => {};
  const save = vi.spyOn(publicApi, "saveGuessSelection")
    .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
    .mockResolvedValue({});
  start();
  const store = useRoomStore.getState();
  expect(save).not.toHaveBeenCalled();
  act(() => store.setPendingGuess({ lat: 10, lng: 20 }));
  expect(save).toHaveBeenCalledWith("player-token", "room", "round", 10, 20);
  act(() => {
    store.setPendingGuess({ lat: 30, lng: 40 });
    store.setPendingGuess({ lat: 50, lng: 60 });
  });
  expect(save).toHaveBeenCalledOnce();
  await act(async () => finish({}));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save).toHaveBeenLastCalledWith("player-token", "room", "round", 50, 60);
  expect(useRoomStore.getState().pendingGuess).toEqual({ lat: 50, lng: 60 });
  expect(useRoomStore.getState().hasSubmittedGuess).toBe(false);
});

it("drops queued pin updates after a manual lock and ignores the draft's late rejection", async () => {
  let reject: (error: Error) => void = () => {};
  const save = vi.spyOn(publicApi, "saveGuessSelection")
    .mockImplementation(() => new Promise((_resolve, fail) => { reject = fail; }));
  start();
  act(() => {
    const store = useRoomStore.getState();
    store.setPendingGuess({ lat: 10, lng: 20 });
    store.setPendingGuess({ lat: 30, lng: 40 });
    store.setHasSubmittedGuess(true);
  });
  await act(async () => reject(new ApiError("Already locked", 409, "DUPLICATE_GUESS")));
  expect(save).toHaveBeenCalledOnce();
  expect(useRoomStore.getState().errorBanner).toBeNull();
});

it("does not save queued pins or show stale errors after leaving the round", async () => {
  let reject: (error: Error) => void = () => {};
  const save = vi.spyOn(publicApi, "saveGuessSelection")
    .mockImplementation(() => new Promise((_resolve, fail) => { reject = fail; }));
  const { unmount } = start();
  act(() => {
    useRoomStore.getState().setPendingGuess({ lat: 10, lng: 20 });
    useRoomStore.getState().setPendingGuess({ lat: 30, lng: 40 });
  });
  unmount();
  await act(async () => reject(new Error("Offline")));
  expect(save).toHaveBeenCalledOnce();
  expect(useRoomStore.getState().errorBanner).toBeNull();
});

it("reports failed saves and clears that warning after the next pin saves", async () => {
  vi.spyOn(publicApi, "saveGuessSelection").mockRejectedValueOnce(new Error("Offline")).mockResolvedValue({});
  start();
  act(() => useRoomStore.getState().setPendingGuess({ lat: 10, lng: 20 }));
  await waitFor(() => expect(useRoomStore.getState().errorBanner).toMatch(/Couldn’t save your pin/));
  act(() => useRoomStore.getState().setPendingGuess({ lat: 30, lng: 40 }));
  await waitFor(() => expect(useRoomStore.getState().errorBanner).toBeNull());
});
