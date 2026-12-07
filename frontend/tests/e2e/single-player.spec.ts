import { expect, test } from "@playwright/test";

test("a solo match scores five rounds and records local history", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.screenshot({ path: "test-results/dashboard.png", fullPage: true });
  await page.getByTestId("quick-play-btn").click();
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
  await expect(page.getByText("QUICK_PLAY").first()).toBeVisible();
  expect(errors).toEqual([]);
});
