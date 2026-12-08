import { expect, test } from "@playwright/test";

for (const scenario of [
  { pace: "Quick Play", country: "japan", style: "360° panorama", movement: "NO_MOVE", mode: "QUICK_PLAY", duration: 45, multiplayer: false },
  { pace: "Classic", country: "france", style: "Street View", movement: "MOVING", mode: "CLASSIC", duration: 120, multiplayer: false },
  { pace: "Practice", country: null, style: "Locked view", movement: "NMPZ", mode: "PRACTICE", duration: 0, multiplayer: false },
  { pace: "With friends", country: "germany", style: "360° panorama", movement: "NO_MOVE", mode: "PRIVATE_CLASSIC", duration: 120, multiplayer: true },
]) {
  test(`${scenario.pace} uses the selected geography and play style`, async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("start-game-btn")).toBeEnabled();
    await page.getByRole("radio", { name: new RegExp(scenario.pace) }).locator("..").click();
    if (scenario.country) {
      await page.getByText("Specific country", { exact: true }).click();
      await page.getByRole("combobox", { name: "Country", exact: true }).selectOption(scenario.country);
    } else {
      await page.getByText("Worldwide", { exact: true }).click();
    }
    await page.getByText(scenario.style, { exact: true }).click();
    await expect(page.getByRole("radio", { name: new RegExp(scenario.style) })).toBeChecked();
    const creation = page.waitForResponse((response) => response.url().endsWith("/api/v1/rooms")
      && response.request().method() === "POST");
    await page.getByTestId("start-game-btn").click();
    const response = await creation;
    expect(response.ok()).toBe(true);
    const { room } = await response.json();
    expect(room.settings).toMatchObject({
      map_id: scenario.country ?? "world",
      movement_mode: scenario.movement,
      mode: scenario.mode,
      round_count: 5,
      round_duration_sec: scenario.duration,
    });
    expect(room.is_multiplayer).toBe(scenario.multiplayer);
    if (scenario.multiplayer) {
      await expect(page.getByRole("heading", { name: "Multiplayer Lobby", exact: true })).toBeVisible();
      await expect(page.getByText("Play style:")).toContainText(scenario.style);
      await page.getByTestId("lobby-start-btn").click();
    }
    await expect(page.getByTestId("play-style-indicator")).toHaveText(scenario.style);
    const moveButton = page.getByRole("button", { name: "Move Forward (Demo)", exact: true });
    if (scenario.movement === "MOVING") await expect(moveButton).toBeVisible();
    else await expect(moveButton).not.toBeVisible();
    if (scenario.mode === "PRACTICE") await expect(page.getByText("Untimed", { exact: true })).toBeVisible();
  });
}

test("switching Country Challenge to Worldwide keeps the match settings valid", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("start-game-btn")).toBeEnabled();
  await expect(page.getByRole("combobox", { name: "Game mode", exact: true })).not.toBeVisible();
  await page.getByText("More game options", { exact: true }).click();
  await page.getByRole("combobox", { name: "Game mode", exact: true }).selectOption("COUNTRY_CHALLENGE");
  await expect(page.getByRole("combobox", { name: "Country", exact: true })).toBeVisible();
  await page.getByText("Worldwide", { exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Game mode", exact: true })).toHaveValue("CLASSIC");
  await expect(page.getByRole("radio", { name: /Worldwide/ })).toBeChecked();
  await page.getByTestId("start-game-btn").click();
  await expect(page.getByTestId("round-indicator")).toContainText("Round 1 / 5");
});

test("custom settings and switching between solo and friends launch the right format", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("start-game-btn")).toBeEnabled();
  await page.getByRole("radio", { name: "With friends", exact: true }).locator("..").click();
  await page.getByText("More game options", { exact: true }).click();
  const mode = page.getByRole("combobox", { name: "Game mode", exact: true });
  await mode.selectOption("DUELS");
  await page.getByRole("radio", { name: "Solo", exact: true }).locator("..").click();
  await expect(mode).toHaveValue("QUICK_PLAY");
  await mode.selectOption("CHALLENGE");
  await page.getByRole("spinbutton", { name: "Rounds", exact: true }).fill("3");
  await page.getByRole("spinbutton", { name: "Seconds per round", exact: true }).fill("90");
  await page.getByRole("spinbutton", { name: "Challenge seed", exact: true }).fill("123");
  const creation = page.waitForRequest((request) => request.url().endsWith("/api/v1/rooms") && request.method() === "POST");
  await page.getByTestId("start-game-btn").click();
  expect((await creation).postDataJSON()).toMatchObject({
    mode: "CHALLENGE", round_count: 3, round_duration_sec: 90, seed: 123, is_multiplayer: false,
  });
  await expect(page.getByTestId("round-indicator")).toContainText("Round 1 / 3");
});

test("a guest can paste a full invite link and gets a useful error for incomplete links", async ({ browser, page }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: "With friends", exact: true }).locator("..").click();
  await page.getByTestId("start-game-btn").click();
  const invitation = await page.locator("div.font-mono.break-all").textContent();
  const guest = await browser.newContext();
  try {
    const guestPage = await guest.newPage();
    await guestPage.goto("/join");
    await guestPage.getByRole("textbox", { name: "Invite link", exact: true }).fill("https://example.com/join/ABC234");
    await guestPage.getByRole("button", { name: "Join Room", exact: true }).click();
    await expect(guestPage.getByRole("alert")).toContainText("invite is incomplete");
    await guestPage.getByRole("textbox", { name: "Invite link", exact: true }).fill(invitation!.trim());
    await guestPage.getByRole("button", { name: "Join Room", exact: true }).click();
    await expect(guestPage.getByRole("heading", { name: "Multiplayer Lobby", exact: true })).toBeVisible();
    await expect(page.getByText("Players (2/20)")).toBeVisible();
  } finally {
    await guest.close();
  }
});
