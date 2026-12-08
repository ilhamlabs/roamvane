import type { GameMode } from "@/shared/types/game";

export const gameModeLabel: Record<GameMode, string> = {
  CLASSIC: "Classic", QUICK_PLAY: "Quick Play", PRACTICE: "Practice",
  COUNTRY_CHALLENGE: "Country Challenge", CHALLENGE: "Seeded Challenge",
  PRIVATE_CLASSIC: "Private Classic", DUELS: "Duels", TEAM_DUELS: "Team Duels",
  BATTLE_ROYALE: "Battle Royale",
};

export function roundFeedback(score: number, guessed: boolean): { title: string; caption: string } {
  if (!guessed) return { title: "The next pin is yours.", caption: "Time got away. Take a breath and find your next clue." };
  if (score === 5000) return { title: "Right on the money.", caption: "A perfect 5,000. Frame that pin." };
  if (score >= 4500) return { title: "That was a flex.", caption: "Your geography brain showed up." };
  if (score >= 3000) return { title: "A solid little adventure.", caption: "Good clues. Good instincts. Keep them coming." };
  if (score >= 1500) return { title: "Getting warmer.", caption: "Every road sign is a second chance." };
  return { title: "An unexpected detour.", caption: "Even the bold guesses make a good story." };
}
