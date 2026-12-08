import { MOVEMENT_MODES, type MovementMode } from "@/shared/types/game";

const soloModes = ["QUICK_PLAY", "CLASSIC", "PRACTICE", "COUNTRY_CHALLENGE", "CHALLENGE"] as const;
const roomModes = ["PRIVATE_CLASSIC", "DUELS", "TEAM_DUELS", "BATTLE_ROYALE"] as const;

export interface PlaySetup {
  withFriends: boolean;
  soloMode: typeof soloModes[number];
  roomMode: typeof roomModes[number];
  selectedMap: string;
  movementMode: MovementMode;
  roundCount: number;
  roundDuration: number;
  seed: number;
}

const defaults: PlaySetup = { withFriends: false, soloMode: "QUICK_PLAY", roomMode: "PRIVATE_CLASSIC",
  selectedMap: "world", movementMode: "MOVING", roundCount: 5, roundDuration: 45, seed: 42 };
const storageKey = "roamvane_play_setup";

function choice<T extends string>(value: unknown, values: readonly T[]): value is T {
  return typeof value === "string" && values.includes(value as T);
}

function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function parseSetup(raw: unknown): PlaySetup | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value: Record<string, unknown> = { ...defaults, ...raw };
  if (typeof value.withFriends !== "boolean" || !choice(value.soloMode, soloModes)
    || !choice(value.roomMode, roomModes) || !choice(value.movementMode, MOVEMENT_MODES)
    || typeof value.selectedMap !== "string" || !value.selectedMap.length || value.selectedMap.length > 64
    || !integer(value.roundCount, 1, 20) || !integer(value.roundDuration, 15, 300)
    || !integer(value.seed, 0, 2147483647)) return null;
  return { withFriends: value.withFriends, soloMode: value.soloMode, roomMode: value.roomMode,
    selectedMap: value.selectedMap, movementMode: value.movementMode, roundCount: value.roundCount,
    roundDuration: value.roundDuration, seed: value.seed };
}

export function readPlaySetup(): PlaySetup {
  try { return parseSetup(JSON.parse(localStorage.getItem(storageKey) || "{}")) ?? { ...defaults }; }
  catch { return { ...defaults }; }
}

export function savePlaySetup(setup: PlaySetup): void {
  try {
    const parsed = parseSetup(setup);
    if (parsed) localStorage.setItem(storageKey, JSON.stringify(parsed));
  } catch { /* Playing still works when browser storage is unavailable. */ }
}
