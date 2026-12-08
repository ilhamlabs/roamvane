import { expect, test } from "@playwright/test";

for (const scenario of [
  { button: "Start Quick Play", country: "japan", style: "360° panorama", movement: "NO_MOVE", multiplayer: false },
  { button: "Play Classic", country: "france", style: "Street View", movement: "MOVING", multiplayer: false },
  { button: "Enter Practice", country: null, style: "Locked view", movement: "NMPZ", multiplayer: false },
  { button: "Create Room", country: "germany", style: "360° panorama", movement: "NO_MOVE", multiplayer: true },
]) {
  test(`${scenario.button} uses the selected geography and play style`, async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("quick-play-btn")).toBeEnabled();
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
    await page.getByRole("button", { name: scenario.button, exact: true }).click();
    const response = await creation;
    expect(response.ok()).toBe(true);
    const { room } = await response.json();
    expect(room.settings.map_id).toBe(scenario.country ?? "world");
    expect(room.settings.movement_mode).toBe(scenario.movement);
    if (scenario.multiplayer) {
      await expect(page.getByRole("heading", { name: "Multiplayer Lobby", exact: true })).toBeVisible();
      await expect(page.getByText("Play style:")).toContainText(scenario.style);
      await page.getByTestId("lobby-start-btn").click();
    }
    await expect(page.getByTestId("play-style-indicator")).toHaveText(scenario.style);
    const moveButton = page.getByRole("button", { name: "Move Forward (Demo)", exact: true });
    if (scenario.movement === "MOVING") await expect(moveButton).toBeVisible();
    else await expect(moveButton).not.toBeVisible();
    if (scenario.button === "Enter Practice") await expect(page.getByText("Untimed", { exact: true })).toBeVisible();
  });
}

test("switching Country Challenge to Worldwide keeps the match settings valid", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("quick-play-btn")).toBeEnabled();
  await page.getByRole("combobox", { name: "Game mode", exact: true }).selectOption("COUNTRY_CHALLENGE");
  await expect(page.getByRole("combobox", { name: "Country", exact: true })).toBeVisible();
  await page.getByText("Worldwide", { exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Game mode", exact: true })).toHaveValue("CLASSIC");
  await expect(page.getByRole("radio", { name: /Worldwide/ })).toBeChecked();
  await page.getByTestId("launch-custom-btn").click();
  await expect(page.getByTestId("round-indicator")).toContainText("Round 1 / 5");
});
