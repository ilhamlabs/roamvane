import { z } from "zod";

export const GameModeSchema = z.enum([
  "CLASSIC",
  "QUICK_PLAY",
  "COUNTRY_CHALLENGE",
  "PRACTICE",
  "PRIVATE_CLASSIC",
  "DUELS",
  "TEAM_DUELS",
  "BATTLE_ROYALE",
  "CHALLENGE",
]);
export type GameMode = z.infer<typeof GameModeSchema>;

export const MovementModeSchema = z.enum(["MOVING", "NO_MOVE", "NMPZ"]);
export type MovementMode = z.infer<typeof MovementModeSchema>;

export const MatchStatusSchema = z.enum([
  "LOBBY",
  "PREPARING_ROUND",
  "COUNTDOWN",
  "ROUND_ACTIVE",
  "ROUND_FINISHED",
  "ROUND_RESULTS",
  "MATCH_FINISHED",
  "CANCELLED",
  "ABANDONED",
]);
export type MatchStatus = z.infer<typeof MatchStatusSchema>;

export interface LatLng {
  lat: number;
  lng: number;
}

export interface MapDescriptor {
  id: string;
  name: string;
  description: string;
  category: string;
  default_scale_km: number;
  candidate_count: number;
  is_custom: boolean;
  source_attribution: string;
}

export interface PlayerInfo {
  id: string;
  display_name: string;
  is_host: boolean;
  is_ready: boolean;
  connected: boolean;
  team_id: string | null;
  health: number;
  eliminated: boolean;
  total_score: number;
}

export interface TeamInfo {
  id: string;
  name: string;
  health: number;
  member_ids: string[];
}

export interface RoundOutcome {
  player_id: string;
  display_name: string;
  guess_coords: LatLng | null;
  distance_meters: number | null;
  score: number;
  team_id: string | null;
  damage_taken: number;
  eliminated_this_round: boolean;
  remaining_health: number | null;
}

export interface RoundResult {
  round_id: string;
  round_index: number;
  actual_coords: LatLng;
  pano_id: string;
  outcomes: RoundOutcome[];
}

export interface RoundSnapshot {
  round_id: string;
  round_index: number;
  pano_id: string | null;
  heading: number;
  pitch: number;
  deadline_epoch_ms: number | null;
  submitted_player_ids: string[];
  is_closed: boolean;
  candidate_coords?: LatLng;
  result?: RoundResult;
}

export interface MatchSnapshot {
  match_id: string;
  status: MatchStatus;
  current_round_index: number;
  current_round: RoundSnapshot | null;
}

export interface RoomSettings {
  mode: GameMode;
  map_id: string;
  round_count: number;
  round_duration_sec: number;
  movement_mode: MovementMode;
  max_players: number;
  auto_advance: boolean;
  score_scale_km: number;
  starting_health: number;
}

export interface RoomSnapshot {
  id: string;
  revision: number;
  code: string;
  invite_token: string;
  host_player_id: string;
  is_multiplayer: boolean;
  settings: RoomSettings;
  players: PlayerInfo[];
  teams: TeamInfo[];
  match: MatchSnapshot | null;
}

export interface MatchStanding {
  rank: number;
  player_id: string;
  display_name: string;
  total_score: number;
  team_id: string | null;
  remaining_health: number | null;
  eliminated: boolean;
}

export interface BootstrapConfig {
  configured: boolean;
  demo_mode: boolean;
  browser_keys_only?: boolean;
  maps_api_key: string | null;
  network_mode: "single_player" | "lan" | "tunnl_gg";
  lan_enabled: boolean;
  lan_url: string | null;
  tunnel_url: string | null;
  admin_port: number;
  game_modes: GameMode[];
  movement_modes: MovementMode[];
}

export interface TunnelStatus {
  state: "STOPPED" | "STARTING" | "RUNNING" | "RECONNECTING" | "ERROR";
  public_url: string | null;
  subdomain: string | null;
  stable: boolean;
  idle_timeout_seconds: number | null;
  max_lifetime_seconds: number | null;
  error_message: string | null;
}

export interface AdminConfiguration {
  has_api_key: boolean;
  masked_api_key: string | null;
  demo_mode: boolean;
  network_mode: "single_player" | "lan" | "tunnl_gg";
  lan_enabled: boolean;
  lan_ip: string;
  public_port: number;
  admin_port: number;
  street_view_monthly_cap: number;
  dynamic_maps_monthly_cap: number;
  warning_threshold_pct: number;
  cutoff_threshold_pct: number;
  retention_days: number;
  setup_completed: boolean;
  tunnel_prefer_stable: boolean;
  ssh_available: boolean;
  tunnel: TunnelStatus;
}

export interface UsageSnapshot {
  usage_month: string;
  session_maps_loads: number;
  session_street_view_loads: number;
  daily_maps_loads: number;
  daily_street_view_loads: number;
  monthly_maps_loads: number;
  monthly_street_view_loads: number;
  maps_monthly_cap: number;
  street_view_monthly_cap: number;
  warning_threshold_pct: number;
  cutoff_threshold_pct: number;
  estimated_cost_usd: number;
}

export const WsMessageSchema = z.object({
  v: z.number().int(),
  type: z.string(),
  msg_id: z.string().optional(),
  room_id: z.string(),
  round_id: z.string().nullable().optional(),
  seq: z.number().int().optional(),
  ts_ms: z.number().optional(),
  payload: z.record(z.string(), z.unknown()),
});
export type WsMessage = z.infer<typeof WsMessageSchema>;
