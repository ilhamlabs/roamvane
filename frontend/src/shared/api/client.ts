import type {
  AdminConfiguration,
  BootstrapConfig,
  GameMode,
  MapDescriptor,
  MovementMode,
  RoomSnapshot,
  TunnelStatus,
  UsageSnapshot,
} from "@/shared/types/game";

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = "API_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      "X-Roamvane-Request": "1",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let code = "HTTP_ERROR";
    try {
      const body = (await res.json()) as { error?: { message?: string; code?: string } };
      if (body.error?.message) message = body.error.message;
      if (body.error?.code) code = body.error.code;
    } catch {
      // ignore non-json errors
    }
    throw new ApiError(message, res.status, code);
  }
  return (await res.json()) as T;
}

function authHeader(token: string | null): HeadersInit {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export const publicApi = {
  getBootstrap: () => requestJson<BootstrapConfig>("/api/v1/bootstrap"),
  getProfile: (token: string) => requestJson<{
    display_name: string; preferred_theme: string; preferred_map_id: string;
    preferred_movement: MovementMode; avatar_color: string;
  }>("/api/v1/players/me/profile", { headers: authHeader(token) }),

  updateProfile: (token: string, profile: {
    display_name: string; preferred_theme: string; preferred_map_id: string;
    preferred_movement: MovementMode; avatar_color: string;
  }) => requestJson("/api/v1/players/me/profile", {
    method: "PUT", headers: authHeader(token), body: JSON.stringify(profile),
  }),

  createSession: (displayName: string) =>
    requestJson<{
      session_token: string;
      reconnect_token: string;
      player_id: string;
      display_name: string;
    }>("/api/v1/sessions", {
      method: "POST",
      body: JSON.stringify({ display_name: displayName }),
    }),

  listMaps: () => requestJson<{ maps: MapDescriptor[] }>("/api/v1/maps"),

  importCustomMap: (
    token: string,
    payload: {
      map_id: string;
      name: string;
      description: string;
      default_scale_km: number;
      source_attribution: string;
      coordinates: Array<{ lat: number; lng: number; country_code?: string; label?: string }>;
    },
  ) =>
    requestJson<{ map: MapDescriptor }>("/api/v1/custom-maps", {
      method: "POST",
      headers: authHeader(token),
      body: JSON.stringify(payload),
    }),

  createRoom: (
    token: string,
    payload: {
      mode: GameMode;
      map_id: string;
      round_count: number;
      round_duration_sec: number;
      movement_mode: MovementMode;
      max_players?: number;
      auto_advance?: boolean;
      is_multiplayer: boolean;
      seed?: number | null;
    },
  ) =>
    requestJson<{ room: RoomSnapshot; invite_token: string; ws_url: string }>("/api/v1/rooms", {
      method: "POST",
      headers: authHeader(token),
      body: JSON.stringify(payload),
    }),

  joinRoom: (
    code: string,
    payload: { invite_token: string; display_name: string; team_id?: string | null },
    token?: string | null,
  ) =>
    requestJson<{
      room: RoomSnapshot;
      session_token: string;
      reconnect_token: string;
      player_id: string;
      ws_url: string;
    }>(`/api/v1/rooms/${encodeURIComponent(code)}/join`, {
      method: "POST",
      headers: authHeader(token ?? null),
      body: JSON.stringify(payload),
    }),

  getRoom: (token: string, roomId: string) =>
    requestJson<{ room: RoomSnapshot }>(`/api/v1/rooms/${roomId}`, {
      headers: authHeader(token),
    }),

  leaveRoom: (token: string, roomId: string) =>
    requestJson<{ status: string }>(`/api/v1/rooms/${roomId}/leave`, {
      method: "POST",
      headers: authHeader(token),
    }),

  startMatch: (token: string, roomId: string) =>
    requestJson<{ room: RoomSnapshot }>(`/api/v1/rooms/${roomId}/start`, {
      method: "POST",
      headers: authHeader(token),
    }),

  prepareRound: (
    token: string,
    roomId: string,
    payload: {
      round_id: string;
      pano_id: string;
      actual_lat: number;
      actual_lng: number;
      heading?: number;
      pitch?: number;
    },
  ) =>
    requestJson<{ room: RoomSnapshot }>(`/api/v1/rooms/${roomId}/rounds/prepare`, {
      method: "POST",
      headers: authHeader(token),
      body: JSON.stringify(payload),
    }),

  retryRoundCandidate: (token: string, roomId: string) =>
    requestJson<{ room: RoomSnapshot }>(`/api/v1/rooms/${roomId}/rounds/retry`, {
      method: "POST",
      headers: authHeader(token),
    }),

  saveGuessSelection: (token: string, roomId: string, roundId: string, lat: number, lng: number) =>
    requestJson(`/api/v1/rooms/${roomId}/rounds/guess`, {
      method: "POST",
      headers: authHeader(token),
      body: JSON.stringify({ round_id: roundId, lat, lng, is_final: false }),
      keepalive: true,
    }),

  submitGuess: (token: string, roomId: string, roundId: string, lat: number, lng: number) =>
    requestJson<{ accepted: boolean; round_completed: boolean; room: RoomSnapshot }>(
      `/api/v1/rooms/${roomId}/rounds/guess`,
      {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({ round_id: roundId, lat, lng }),
      },
    ),

  nextRound: (token: string, roomId: string) =>
    requestJson<{ room: RoomSnapshot }>(`/api/v1/rooms/${roomId}/rounds/next`, {
      method: "POST",
      headers: authHeader(token),
    }),

  reserveUsage: (token: string, sku: "dynamic_maps" | "dynamic_street_view", count = 1) =>
    requestJson<{
      allowed: boolean;
      demo_mode: boolean;
      warning_triggered: boolean;
      cutoff_reached: boolean;
      monthly_used: number;
      monthly_cap: number;
    }>("/api/v1/usage/reserve", {
      method: "POST",
      headers: authHeader(token),
      body: JSON.stringify({ sku, count }),
    }),

  getStatistics: (token: string) =>
    requestJson<{
      summary: {
        player_id: string;
        matches_played: number;
        matches_won: number;
        total_rounds: number;
        best_match_score: number;
        best_round_score: number;
        average_distance_meters: number;
      };
      recent_matches: Array<{
        id: string;
        mode: string;
        map_id: string;
        movement_mode: string;
        round_count: number;
        is_multiplayer: number;
        finished_at: string;
        total_score: number;
        final_rank: number;
        is_winner: number;
      }>;
    }>("/api/v1/players/me/statistics", {
      headers: authHeader(token),
    }),
};

function adminHeaders(adminToken?: string): HeadersInit {
  return adminToken ? { "X-Admin-Token": adminToken } : {};
}

export const adminApi = {
  downloadBackup: async (adminToken?: string) => {
    const response = await fetch("/api/v1/admin/backup", {
      method: "POST", headers: { ...adminHeaders(adminToken), "X-Roamvane-Request": "1" },
    });
    if (!response.ok) throw new Error(`Backup failed (${response.status}).`);
    return response.blob();
  },

  restoreBackup: (file: File, adminToken?: string) => {
    const form = new FormData();
    form.append("file", file);
    return requestJson<{ status: string }>("/api/v1/admin/restore", {
      method: "POST", headers: adminHeaders(adminToken), body: form,
    });
  },
  health: () => requestJson<{ status: string; listener: string }>("/api/v1/admin/health"),

  createSession: (adminToken: string) =>
    requestJson<{ authenticated: boolean }>("/api/v1/admin/auth/session", {
      method: "POST",
      body: JSON.stringify({ admin_token: adminToken }),
    }),

  getConfiguration: (adminToken?: string) =>
    requestJson<AdminConfiguration>("/api/v1/admin/configuration", {
      headers: adminHeaders(adminToken),
    }),

  updateMapsConfiguration: (
    payload: {
      maps_api_key?: string | null;
      clear_key?: boolean;
      demo_mode?: boolean;
      street_view_monthly_cap?: number;
      dynamic_maps_monthly_cap?: number;
      warning_threshold_pct?: number;
      cutoff_threshold_pct?: number;
      setup_completed?: boolean;
      retention_days?: number;
    },
    adminToken?: string,
  ) =>
    requestJson<{
      has_api_key: boolean;
      masked_api_key: string | null;
      demo_mode: boolean;
      setup_completed: boolean;
    }>("/api/v1/admin/maps/configuration", {
      method: "PUT",
      headers: adminHeaders(adminToken),
      body: JSON.stringify(payload),
    }),

  validateMapsKey: (mapsApiKey: string, adminToken?: string) =>
    requestJson<{ format_valid: boolean; message: string }>("/api/v1/admin/maps/validate", {
      method: "POST",
      headers: adminHeaders(adminToken),
      body: JSON.stringify({ maps_api_key: mapsApiKey }),
    }),

  updateNetwork: (
    payload: { network_mode: string; lan_enabled: boolean; tunnel_prefer_stable?: boolean },
    adminToken?: string,
  ) =>
    requestJson<{
      network_mode: string;
      lan_enabled: boolean;
      lan_ip: string;
      public_port: number;
      tunnel_prefer_stable: boolean;
    }>("/api/v1/admin/network", {
      method: "PUT",
      headers: adminHeaders(adminToken),
      body: JSON.stringify(payload),
    }),

  startTunnel: (hostApproved: boolean, preferStable?: boolean, adminToken?: string) =>
    requestJson<{ tunnel: TunnelStatus }>("/api/v1/admin/tunnel/start", {
      method: "POST",
      headers: adminHeaders(adminToken),
      body: JSON.stringify({ host_approved: hostApproved, prefer_stable: preferStable }),
    }),

  stopTunnel: (adminToken?: string) =>
    requestJson<{ tunnel: TunnelStatus }>("/api/v1/admin/tunnel/stop", {
      method: "POST",
      headers: adminHeaders(adminToken),
    }),

  getUsage: (adminToken?: string) =>
    requestJson<{ usage: UsageSnapshot; disclaimer: string }>("/api/v1/admin/usage", {
      headers: adminHeaders(adminToken),
    }),

  exportData: (adminToken?: string) =>
    requestJson<Record<string, unknown>>("/api/v1/admin/export", {
      headers: adminHeaders(adminToken),
    }),

  deleteAllData: (adminToken?: string) =>
    requestJson<{ status: string }>("/api/v1/admin/data", {
      method: "DELETE",
      headers: adminHeaders(adminToken),
    }),
};
