import { expect, test, type Page } from "@playwright/test";
import type { RoomSnapshot } from "../../src/shared/types/game";

async function shortMatch(page: Page) {
  await page.goto("/");
  await page.getByText("More game options", { exact: true }).click();
  await page.getByRole("spinbutton", { name: "Rounds", exact: true }).fill("1");
  await page.getByRole("spinbutton", { name: "Seconds per round", exact: true }).fill("15");
}

async function placePin(page: Page, x = 120, y = 60) {
  const saved = page.waitForResponse((response) => response.url().endsWith("/rounds/guess")
    && response.request().postDataJSON()?.is_final === false);
  await page.getByTestId("demo-guessing-map").click({ position: { x, y } });
  const response = await saved;
  expect(response.ok()).toBe(true);
  expect((await response.json()).round_completed).toBe(false);
  const { lat, lng } = response.request().postDataJSON();
  return { lat, lng };
}

async function snapshot(page: Page): Promise<RoomSnapshot> {
  return page.evaluate(async () => {
    const session = JSON.parse(localStorage.getItem("roamvane_player_session")!).state;
    const id = location.pathname.split("/").at(-1);
    const response = await fetch(`/api/v1/rooms/${id}`, { headers: { Authorization: `Bearer ${session.sessionToken}` } });
    return (await response.json()).room;
  });
}

test("the latest pin survives reload and scores at timeout without pressing Submit", async ({ page }) => {
  await shortMatch(page);
  await page.getByTestId("start-game-btn").click();
  await placePin(page);
  const selected = await placePin(page, 180, 90);
  await expect(page.getByText("Pin counts when time runs out.", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("demo-guessing-map").locator("circle")).toHaveCount(1);
  await expect(page.getByTestId("submit-guess-btn")).toBeEnabled();
  await expect(page.getByTestId("match-finished-screen")).toBeVisible({ timeout: 20_000 });
  const result = (await snapshot(page)).match!.current_round!.result!;
  expect(result.outcomes[0]!.guess_coords).toEqual(selected);
  expect(result.outcomes[0]!.distance_meters).not.toBeNull();
});

test("both friends' pins count at timeout while remaining editable before it", async ({ page, browser }) => {
  await shortMatch(page);
  await page.getByRole("radio", { name: "With friends", exact: true }).locator("..").click();
  await page.getByRole("spinbutton", { name: "Seconds per round", exact: true }).fill("15");
  await page.getByTestId("start-game-btn").click();
  await expect(page.getByRole("heading", { name: "Multiplayer Lobby", exact: true })).toBeVisible();
  const invite = new URL((await page.locator("div.font-mono.break-all").textContent())!.trim());
  const guestContext = await browser.newContext();
  try {
    const guest = await guestContext.newPage();
    await guest.goto(invite.pathname + invite.search);
    await guest.getByRole("button", { name: "Join Room", exact: true }).click();
    await expect(page.getByText("Players (2/20)")).toBeVisible();
    await page.getByTestId("lobby-start-btn").click();
    await guest.waitForURL(/\/game\//);
    const hostPin = await placePin(page);
    const guestPin = await placePin(guest, 180, 90);
    await expect(page.getByTestId("submit-guess-btn")).toBeEnabled();
    await expect(guest.getByTestId("submit-guess-btn")).toBeEnabled();
    const active = await snapshot(page);
    expect(active.match!.status).toBe("ROUND_ACTIVE");
    expect(active.match!.current_round!.submitted_player_ids).toEqual([]);
    expect(active.match!.current_round!.selected_guess).toEqual(hostPin);
    await expect(page.getByTestId("match-finished-screen")).toBeVisible({ timeout: 20_000 });
    await expect(guest.getByTestId("match-finished-screen")).toBeVisible();
    const result = (await snapshot(page)).match!.current_round!.result!;
    expect(result.outcomes.find((outcome) => outcome.player_id === active.host_player_id)!.guess_coords).toEqual(hostPin);
    expect(result.outcomes.find((outcome) => outcome.player_id !== active.host_player_id)!.guess_coords).toEqual(guestPin);
  } finally { await guestContext.close(); }
});

test("practice keeps a placed pin editable until it is manually locked", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("group", { name: "Game pace" }).getByText("Practice", { exact: true }).click();
  await page.getByTestId("start-game-btn").click();
  const selected = await placePin(page);
  const active = await snapshot(page);
  expect(active.match!.status).toBe("ROUND_ACTIVE");
  expect(active.match!.current_round!.deadline_epoch_ms).toBeNull();
  await page.getByTestId("submit-guess-btn").click();
  await expect(page.getByTestId("round-results-panel")).toBeVisible();
  const result = (await snapshot(page)).match!.current_round!.result!;
  expect(result.outcomes[0]!.guess_coords).toEqual(selected);
});
