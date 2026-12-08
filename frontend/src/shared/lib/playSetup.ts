import { z } from "zod";
import { MovementModeSchema } from "@/shared/types/game";

const schema = z.object({
  withFriends: z.boolean().default(false),
  soloMode: z.enum(["QUICK_PLAY", "CLASSIC", "PRACTICE", "COUNTRY_CHALLENGE", "CHALLENGE"]).default("QUICK_PLAY"),
  roomMode: z.enum(["PRIVATE_CLASSIC", "DUELS", "TEAM_DUELS", "BATTLE_ROYALE"]).default("PRIVATE_CLASSIC"),
  selectedMap: z.string().min(1).max(64).default("world"),
  movementMode: MovementModeSchema.default("MOVING"),
  roundCount: z.number().int().min(1).max(20).default(5),
  roundDuration: z.number().int().min(15).max(300).default(45),
  seed: z.number().int().min(0).max(2147483647).default(42),
});

export type PlaySetup = z.infer<typeof schema>;
const defaults = schema.parse({});
const storageKey = "roamvane_play_setup";

export function readPlaySetup(): PlaySetup {
  try {
    const result = schema.safeParse(JSON.parse(localStorage.getItem(storageKey) || "{}"));
    return result.success ? result.data : defaults;
  } catch { return defaults; }
}

export function savePlaySetup(setup: PlaySetup): void {
  try {
    const result = schema.safeParse(setup);
    if (result.success) localStorage.setItem(storageKey, JSON.stringify(result.data));
  } catch { /* Playing still works when browser storage is unavailable. */ }
}
