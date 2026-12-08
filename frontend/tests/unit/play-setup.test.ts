import { afterEach, describe, expect, it, vi } from "vitest";
import { readPlaySetup, savePlaySetup } from "@/shared/lib/playSetup";
import { roundFeedback } from "@/shared/lib/gameFeedback";

afterEach(() => { localStorage.removeItem("roamvane_play_setup"); vi.restoreAllMocks(); });

describe("Remembered game setup", () => {
  it("restores the selected company, geography, play style and custom rules", () => {
    const setup = { ...readPlaySetup(), withFriends: true, selectedMap: "japan",
      roomMode: "DUELS" as const, movementMode: "NMPZ" as const, roundCount: 3, roundDuration: 90 };
    savePlaySetup(setup);
    expect(readPlaySetup()).toEqual(setup);
  });

  it("recovers from corrupt or out-of-range stored settings", () => {
    const defaults = readPlaySetup();
    for (const raw of ["not-json", JSON.stringify({ ...defaults, roundCount: -1 }), JSON.stringify({ soloMode: "UNKNOWN" })]) {
      localStorage.setItem("roamvane_play_setup", raw);
      expect(readPlaySetup()).toEqual(defaults);
    }
  });

  it("keeps play available when browser storage is blocked", () => {
    const defaults = readPlaySetup();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Blocked"); });
    expect(() => savePlaySetup(defaults)).not.toThrow();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new DOMException("Blocked"); });
    expect(readPlaySetup()).toEqual(defaults);
  });

  it("fills missing preferences and strips unknown stored fields", () => {
    const defaults = readPlaySetup();
    localStorage.setItem("roamvane_play_setup", JSON.stringify({ selectedMap: "japan", extra: "ignored" }));
    expect(readPlaySetup()).toEqual({ ...defaults, selectedMap: "japan" });
    for (const raw of [null, [], { seed: 1.5 }, { roundDuration: 301 }, { movementMode: "INVALID" }]) {
      localStorage.setItem("roamvane_play_setup", JSON.stringify(raw));
      expect(readPlaySetup()).toEqual(defaults);
    }
  });
});

it("gives timed-out players useful feedback and reserves perfect-score feedback for 5,000", () => {
  expect(roundFeedback(0, false).caption).toMatch(/Time/);
  expect(roundFeedback(0, true).caption).not.toMatch(/Time/);
  expect(roundFeedback(4999, true).caption).not.toMatch(/perfect/);
  expect(roundFeedback(5000, true).caption).toMatch(/perfect 5,000/);
});
