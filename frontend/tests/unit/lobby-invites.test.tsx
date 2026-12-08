import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { useRoomStore } from "@/entities/room/store";
import { useSessionStore } from "@/entities/session/store";
import LobbyPage from "@/pages/lobby/LobbyPage";
import { publicApi } from "@/shared/api/client";
import type { BootstrapConfig, RoomSnapshot } from "@/shared/types/game";

vi.mock("@/features/room-session/useRoomController", () => ({
  useRoomController: () => ({ sendWs: vi.fn() }),
}));

const previousSession = useSessionStore.getState();
const previousRoom = useRoomStore.getState();
const local: BootstrapConfig = {
  configured: true, demo_mode: true, browser_keys_only: true, maps_api_key: null,
  network_mode: "single_player", lan_enabled: false, lan_url: null, tunnel_url: null,
  admin_port: 3001, game_modes: [], movement_modes: [],
};
const room: RoomSnapshot = {
  id: "room-1", code: "ABC234", revision: 1, invite_token: "synthetic-invitation", host_player_id: "host",
  is_multiplayer: true, match: null, teams: [],
  settings: { mode: "PRIVATE_CLASSIC", map_id: "world", round_count: 5, round_duration_sec: 120,
    movement_mode: "MOVING", max_players: 20, auto_advance: false, score_scale_km: 2000, starting_health: 6000 },
  players: [{ id: "host", display_name: "Host", is_host: true, is_ready: true, connected: true,
    team_id: null, health: 6000, eliminated: false, total_score: 0 }],
};

function showLobby(bootstrap = local, playerId = "host") {
  useSessionStore.setState({ bootstrap, playerId, sessionToken: "synthetic-session", maps: [] });
  useRoomStore.setState({ room, wsState: "connected", errorBanner: null });
  return render(<MemoryRouter initialEntries={["/lobby/room-1"]}>
    <Routes><Route path="/lobby/:roomId" element={<LobbyPage />} /></Routes>
  </MemoryRouter>);
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  useSessionStore.setState(previousSession);
  useRoomStore.setState(previousRoom);
});

describe("Multiplayer invitation reachability", () => {
  it("explains that localhost is not shareable and directs the host to local network settings", async () => {
    vi.spyOn(publicApi, "getBootstrap").mockResolvedValue(local);
    showLobby();
    expect(screen.getByText("Local only")).toBeVisible();
    expect(screen.getByText("Friends can’t join a localhost link.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Copy Invite Link" })).toBeDisabled();
    expect(screen.getByRole("link", { name: /Open network settings/ })).toHaveAttribute(
      "href", "http://127.0.0.1:3001/settings#multiplayer-networking",
    );
    await waitFor(() => expect(publicApi.getBootstrap).toHaveBeenCalledOnce());
  });

  it("refreshes the invitation when a tunnel starts, changes address, and stops without losing the room", async () => {
    vi.useFakeTimers();
    const fetch = vi.spyOn(publicApi, "getBootstrap").mockResolvedValue(local);
    await act(async () => { showLobby(); });
    for (const address of ["https://first.tunnl.gg", "https://reconnected.tunnl.gg"]) {
      fetch.mockResolvedValue({ ...local, tunnel_url: address });
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
      expect(screen.getByTestId("room-invite-url")).toHaveTextContent(`${address}/join/ABC234?t=synthetic-invitation`);
      expect(screen.getByText("Online invite ready")).toBeVisible();
      expect(screen.getByRole("button", { name: "Copy Invite Link" })).toBeEnabled();
      expect(useRoomStore.getState().room?.id).toBe("room-1");
    }
    fetch.mockResolvedValue(local);
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByText("Local only")).toBeVisible();
    expect(screen.getByRole("button", { name: "Copy Invite Link" })).toBeDisabled();
    expect(screen.getByTestId("room-invite-url")).not.toHaveTextContent("tunnl.gg");
  });

  it("updates on focus and identifies LAN invitations as local-network links", async () => {
    const fetch = vi.spyOn(publicApi, "getBootstrap").mockResolvedValue(local);
    showLobby();
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    fetch.mockResolvedValue({ ...local, lan_enabled: true, lan_url: "http://192.168.1.25:3000" });
    fireEvent(window, new Event("focus"));
    await waitFor(() => expect(screen.getByText("Same Wi-Fi / LAN")).toBeVisible());
    expect(screen.getByTestId("room-invite-url")).toHaveTextContent("http://192.168.1.25:3000/join/ABC234");
    expect(screen.getByRole("button", { name: "Copy Invite Link" })).toBeEnabled();
  });

  it("asks guests to contact the host instead of linking to their own local administration", async () => {
    vi.spyOn(publicApi, "getBootstrap").mockResolvedValue(local);
    showLobby(local, "guest");
    expect(screen.queryByRole("link", { name: /Open network settings/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Ask the host to start tunnl.gg/)).toBeVisible();
    await waitFor(() => expect(publicApi.getBootstrap).toHaveBeenCalledOnce());
  });
});
