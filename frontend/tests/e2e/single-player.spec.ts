import { expect, test } from "@playwright/test";

test("a solo match records five rounds and can be followed by a new multiplayer lobby", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.screenshot({ path: "test-results/dashboard.png", fullPage: true });
  await page.getByTestId("start-game-btn").click();
  await page.waitForURL(/\/game\//);
  for (let round = 1; round <= 5; round++) {
    await expect(page.getByTestId("round-indicator")).toContainText(`Round ${round} / 5`);
    await expect(page.getByText("Locating Street View panorama...")).not.toBeVisible();
    if (round === 1) await page.screenshot({ path: "test-results/gameplay.png" });
    await page.getByTestId("demo-guessing-map").click({ position: { x: 120, y: 65 } });
    await page.getByTestId("submit-guess-btn").click();
    if (round < 5) {
      await expect(page.getByTestId("round-results-panel")).toBeVisible();
      if (round === 1) {
        await page.reload();
        await expect(page.getByTestId("round-results-panel")).toBeVisible();
      }
      await page.getByTestId("next-round-btn").click();
    }
  }
  await expect(page.getByTestId("match-finished-screen")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("match-finished-screen")).toBeVisible();
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByText("Quick Play", { exact: true }).first()).toBeVisible();
  await page.getByRole("link", { name: "Play", exact: true }).click();
  await page.getByRole("radio", { name: "With friends", exact: true }).locator("..").click();
  await page.getByTestId("start-game-btn").click();
  await expect(page.getByRole("heading", { name: "Multiplayer Lobby", exact: true })).toBeVisible();
  await expect(page.getByTestId("lobby-start-btn")).toBeVisible();
  expect(errors).toEqual([]);
});
