import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useRoomStore } from "@/entities/room/store";
import { useSessionStore } from "@/entities/session/store";
import { useRoomController } from "@/features/room-session/useRoomController";
import { publicApi } from "@/shared/api/client";
import { createDemoMapsBundle } from "@/shared/lib/maps/demoMapsAdapter";
import type { BootstrapConfig, RoomSnapshot } from "@/shared/types/game";
import type { WsMessage } from "@/shared/api/wsProtocol";

const socket = vi.hoisted(() => ({ onMessage: null as ((message: WsMessage) => void) | null }));

vi.mock("@/shared/api/wsClient", () => ({
  RoomWebSocketClient: class {
    constructor(options: { onMessage: (message: WsMessage) => void }) { socket.onMessage = options.onMessage; }
    connect() {}
    disconnect() {}
  },
}));

const previousSession = useSessionStore.getState();
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useSessionStore.setState(previousSession);
  useRoomStore.getState().setRoom(null);
  useRoomStore.getState().resetMatchUi();
  socket.onMessage = null;
});

it("retries a rejected isolated panorama even when a small map returns the same candidate", async () => {
  const room: RoomSnapshot = {
    id: "room", revision: 1, host_player_id: "host", code: "ABC234", invite_token: "invite",
    is_multiplayer: false, players: [], teams: [], settings: { movement_mode: "MOVING", mode: "CLASSIC",
      map_id: "world", round_count: 5, round_duration_sec: 45, max_players: 20, auto_advance: false, score_scale_km: 2000, starting_health: 6000 },
    match: { match_id: "match", current_round_index: 0, status: "PREPARING_ROUND", current_round: {
      round_id: "round", pano_id: null, candidate_coords: { lat: 35, lng: 139 }, submitted_player_ids: [],
      round_index: 0, heading: 0, pitch: 0, deadline_epoch_ms: null, is_closed: false,
    } },
  };
  const active = { ...room, revision: 3, match: { ...room.match!, status: "ROUND_ACTIVE" as const } };
  useRoomStore.getState().setRoom(room);
  useSessionStore.setState({ playerId: "host", sessionToken: "test-session", reconnectToken: null,
    bootstrap: { demo_mode: true } as BootstrapConfig });
  vi.spyOn(publicApi, "getRoom").mockResolvedValue({ room });
  const retry = vi.spyOn(publicApi, "retryRoundCandidate").mockResolvedValue({ room: { ...room, revision: 2 } });
  const prepare = vi.spyOn(publicApi, "prepareRound").mockResolvedValue({ room: active });
  const adapter = createDemoMapsBundle();
  const resolve = vi.spyOn(adapter.resolver, "resolve")
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ panoId: "connected", actualCoords: { lat: 35, lng: 139 }, heading: 0, pitch: 0 });
  renderHook(() => useRoomController("room", adapter));

  await waitFor(() => expect(prepare).toHaveBeenCalledOnce());
  expect(retry).toHaveBeenCalledOnce();
  expect(resolve).toHaveBeenCalledTimes(2);
  expect(resolve).toHaveBeenLastCalledWith({ lat: 35, lng: 139 }, 5000, "MOVING");
  expect(useRoomStore.getState().room?.match?.status).toBe("ROUND_ACTIVE");
});

it("coalesces room refresh bursts and ignores a pending response after leaving the room", async () => {
  const room = { id: "room", revision: 1, match: null, host_player_id: "host" } as RoomSnapshot;
  useSessionStore.setState({ playerId: "guest", sessionToken: "test-session", reconnectToken: null,
    bootstrap: { demo_mode: true } as BootstrapConfig });
  let first: (value: { room: RoomSnapshot }) => void = () => {};
  let second: (value: { room: RoomSnapshot }) => void = () => {};
  let third: (value: { room: RoomSnapshot }) => void = () => {};
  const fetchRoom = vi.spyOn(publicApi, "getRoom")
    .mockImplementationOnce(() => new Promise((resolve) => { first = resolve; }))
    .mockImplementationOnce(() => new Promise((resolve) => { second = resolve; }))
    .mockImplementationOnce(() => new Promise((resolve) => { third = resolve; }));
  const adapter = createDemoMapsBundle();
  const { unmount } = renderHook(() => useRoomController("room", adapter));
  const message = (type: string) => act(() => socket.onMessage?.({ v: 1, room_id: "room", type, payload: {} }));
  message("MATCH_STARTED");
  message("ROUND_PREPARING");
  message("ROUND_STARTED");
  expect(fetchRoom).toHaveBeenCalledOnce();
  await act(async () => first({ room }));
  await waitFor(() => expect(fetchRoom).toHaveBeenCalledTimes(2));
  await act(async () => second({ room: { ...room, revision: 4 } }));
  expect(useRoomStore.getState().room?.revision).toBe(4);
  expect(fetchRoom).toHaveBeenCalledTimes(2);
  message("ROUND_RESULTS");
  expect(fetchRoom).toHaveBeenCalledTimes(3);
  unmount();
  await act(async () => third({ room: { ...room, revision: 5 } }));
  expect(useRoomStore.getState().room?.revision).toBe(4);
});
