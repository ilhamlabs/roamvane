import { expect, test } from "@playwright/test";

test.describe("Roamvane Full-Stack Multiplayer & Isolation E2E", () => {
  test("admin routes are inaccessible on public gameplay URL and 5-round multiplayer match completes", async ({
    browser,
    request,
  }) => {
    // 1. Verify admin routes return 404 on public gameplay port :3000
    const adminProbe = await request.get("/api/v1/admin/configuration");
    expect(adminProbe.status()).toBe(404);

    // 2. Host browser context creates a 5-round Private Classic room
    const hostContext = await browser.newContext();
    const hostPage = await hostContext.newPage();
    await hostPage.goto("/");
    await expect(hostPage.getByRole("heading", { name: /Big world/ })).toBeVisible();
    await expect(hostPage.getByTestId("start-game-btn")).toBeEnabled();
    await hostPage.getByText("Specific country", { exact: true }).click();
    await hostPage.getByRole("combobox", { name: "Country", exact: true }).selectOption("japan");
    await hostPage.getByText("360° panorama", { exact: true }).click();

    await hostPage.getByRole("radio", { name: "With friends", exact: true }).locator("..").click();
    await hostPage.getByTestId("start-game-btn").click();
    await hostPage.waitForURL(/\/lobby\/.+/);
    const inviteText = await hostPage.locator("div.font-mono.break-all").textContent();
    expect(inviteText).toContain("/join/");
    const invitePath = new URL(inviteText!.trim()).pathname + new URL(inviteText!.trim()).search;

    // 3. Guest browser context joins via invitation URL
    const guestContext = await browser.newContext();
    const guestPage = await guestContext.newPage();
    await guestPage.goto(invitePath);
    await guestPage.getByRole("button", { name: "Join Room" }).click();
    await guestPage.waitForURL(/\/lobby\/.+/);

    // Verify both players appear in lobby
    await expect(hostPage.getByText("Players (2/20)")).toBeVisible();

    // 4. Host starts match
    await hostPage.getByTestId("lobby-start-btn").click();
    await hostPage.waitForURL(/\/game\/.+/);
    await guestPage.waitForURL(/\/game\/.+/);

    // 5. Play 5 synchronized rounds
    for (let r = 0; r < 5; r++) {
      await expect(hostPage.getByTestId("round-indicator")).toContainText(`Round ${r + 1} / 5`);
      await expect(guestPage.getByTestId("round-indicator")).toContainText(`Round ${r + 1} / 5`);
      await expect(hostPage.getByTestId("play-style-indicator")).toHaveText("360° panorama");
      await expect(guestPage.getByTestId("play-style-indicator")).toHaveText("360° panorama");
      await expect(hostPage.getByText("Locating Street View panorama...")).not.toBeVisible();
      await expect(guestPage.getByText("Locating Street View panorama...")).not.toBeVisible();

      // Click demo guessing map & submit for both players
      const hostMap = hostPage.getByTestId("demo-guessing-map");
      await hostMap.click();
      await hostPage.getByTestId("submit-guess-btn").click();
      await expect(hostPage.getByTestId("submit-guess-btn")).toBeDisabled();
      if (r === 0) {
        // A full document reload must preserve identity and restore authoritative state.
        await guestPage.reload();
        await expect(guestPage.getByTestId("round-indicator")).toContainText("Round 1 / 5");
      }

      const guestMap = guestPage.getByTestId("demo-guessing-map");
      await guestMap.click();
      await guestPage.getByTestId("submit-guess-btn").click();

      if (r < 4) {
        await expect(hostPage.getByTestId("round-results-panel")).toBeVisible();
        await expect(guestPage.getByTestId("round-results-panel")).toBeVisible();
        await hostPage.getByTestId("next-round-btn").click();
      }
    }

    // 6. Verify match completion screen
    await expect(hostPage.getByTestId("match-finished-screen")).toBeVisible();
    await expect(guestPage.getByTestId("match-finished-screen")).toBeVisible();

    await hostPage.getByTestId("play-again-btn").click();
    await expect(hostPage.getByTestId("round-indicator")).toContainText("Round 1 / 5");
    await expect(guestPage.getByTestId("round-indicator")).toContainText("Round 1 / 5");
    await expect(hostPage.getByTestId("player-score")).toHaveText("0 pts");
    await expect(guestPage.getByTestId("player-score")).toHaveText("0 pts");

    await hostContext.close();
    await guestContext.close();
  });
});
