import { expect, test } from "@playwright/test";

test("a finished solo match shares its score and starts a fresh rematch in one click", async ({ page }) => {
  await page.goto("/");
  await page.getByText("More game options", { exact: true }).click();
  await page.getByRole("spinbutton", { name: "Rounds", exact: true }).fill("1");
  await page.getByTestId("start-game-btn").click();
  await expect(page.getByTestId("round-indicator")).toHaveText("Round 1 / 1");
  await page.getByTestId("demo-guessing-map").click();
  await page.getByTestId("submit-guess-btn").click();
  await expect(page.getByTestId("match-finished-screen")).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: async (text: string) => { (window as Window & { copiedResult?: string }).copiedResult = text; },
    } });
  });
  await page.getByRole("button", { name: "Copy score", exact: true }).click();
  await expect(page.getByRole("button", { name: "Score copied!", exact: true })).toBeVisible();
  const copied = await page.evaluate(() => (window as Window & { copiedResult?: string }).copiedResult);
  expect(copied).toContain("Roamvane:");
  expect(copied).toContain("5,000 points");
  expect(copied).not.toContain("?t=");
  const restart = page.waitForResponse((response) => response.url().endsWith("/start") && response.request().method() === "POST");
  await page.getByTestId("play-again-btn").click();
  expect((await restart).ok()).toBe(true);
  await expect(page.getByTestId("match-finished-screen")).not.toBeVisible();
  await expect(page.getByTestId("round-indicator")).toHaveText("Round 1 / 1");
  await expect(page.getByTestId("player-score")).toHaveText("0 pts");
  await expect(page.getByTestId("submit-guess-btn")).toBeDisabled();
});

test("shuffle selects an available destination and the setup survives reloading", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("start-game-btn")).toBeEnabled();
  await page.getByRole("button", { name: "Surprise me", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Country", exact: true })).toBeVisible();
  const country = await page.getByRole("combobox", { name: "Country", exact: true }).inputValue();
  await page.reload();
  await expect(page.getByRole("combobox", { name: "Country", exact: true })).toHaveValue(country);
});

test("the play action stays on screen while configuring a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const play = page.getByTestId("start-game-btn");
  await expect(play).toBeInViewport();
  await page.getByText("More game options", { exact: true }).click();
  await page.getByRole("textbox", { name: "Explorer name", exact: true }).scrollIntoViewIfNeeded();
  await expect(play).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
