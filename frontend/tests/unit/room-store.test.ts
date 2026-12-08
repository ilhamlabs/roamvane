import { afterEach, expect, it, vi } from "vitest";
import { useRoomStore } from "@/entities/room/store";
import type { RoomSnapshot, RoundResult } from "@/shared/types/game";

afterEach(() => {
  useRoomStore.getState().setRoom(null);
  useRoomStore.getState().resetMatchUi();
});

it("retains immutable results across duplicate HTTP and socket updates", () => {
  const result: RoundResult = { round_id: "round1", round_index: 0, actual_coords: { lat: 10, lng: 20 }, pano_id: "pano", outcomes: [] };
  const room = { id: "room", revision: 2, match: { current_round: { round_id: result.round_id, result } } } as RoomSnapshot;
  const store = useRoomStore.getState();
  store.setRoom(room);
  store.setRoundResult({ ...result });
  store.setRoom({ ...room, revision: 3, match: { ...room.match!, current_round: { ...room.match!.current_round!, result: { ...result } } } });
  expect(useRoomStore.getState().lastRoundResult).toBe(result);
  store.setRoom({ ...room, revision: 4, match: { ...room.match!, current_round: { ...room.match!.current_round!, round_id: "round2", result: undefined } } });
  expect(useRoomStore.getState().lastRoundResult).toBeNull();
});

it("does not notify subscribers for identical pin or submission updates", () => {
  const store = useRoomStore.getState();
  store.setPendingGuess({ lat: 10, lng: 20 });
  store.setHasSubmittedGuess(true);
  const listener = vi.fn();
  const unsubscribe = useRoomStore.subscribe(listener);
  try {
    store.setPendingGuess({ lat: 10, lng: 20 });
    store.setHasSubmittedGuess(true);
    expect(listener).not.toHaveBeenCalled();
    store.setPendingGuess({ lat: 11, lng: 20 });
    expect(listener).toHaveBeenCalledOnce();
  } finally { unsubscribe(); }
});

it("restores a player's saved pin without replacing a newer local selection", () => {
  const room = { id: "room", revision: 1, match: { status: "ROUND_ACTIVE", current_round: {
    round_id: "round", selected_guess: { lat: 10, lng: 20 },
  } } } as RoomSnapshot;
  const store = useRoomStore.getState();
  store.setRoom(room);
  expect(useRoomStore.getState().pendingGuess).toEqual({ lat: 10, lng: 20 });
  store.setPendingGuess({ lat: 30, lng: 40 });
  store.setRoom({ ...room, revision: 2 });
  expect(useRoomStore.getState().pendingGuess).toEqual({ lat: 30, lng: 40 });
});
