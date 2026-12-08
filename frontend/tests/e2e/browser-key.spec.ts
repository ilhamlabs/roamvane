import { expect, test, type Page } from "@playwright/test";

const syntheticKey = ["AIza", "BrowserOnlySyntheticKey1234567890"].join("");

async function hostedMode(page: Page) {
  const response = await page.request.get("/api/v1/bootstrap");
  const bootstrap = await response.json();
  await page.route("**/api/v1/bootstrap", (route) => route.fulfill({
    json: { ...bootstrap, configured: true, demo_mode: false, browser_keys_only: true, maps_api_key: null },
  }));
  // Credential isolation checks never send their synthetic key to Google.
  await page.route("https://maps.googleapis.com/**", (route) => route.abort());
}

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: "wait" });
});

test("personal keys survive reload, stay isolated between browsers, and never enter game requests", async ({ page, browser }) => {
  await hostedMode(page);
  const appRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/")) {
      appRequests.push(request.url(), request.postData() ?? "", JSON.stringify(request.headers()));
    }
  });
  page.on("websocket", (socket) => socket.on("framesent", (frame) => appRequests.push(String(frame.payload))));
  await page.goto("/");
  await page.getByTestId("start-game-btn").click();
  await expect(page.getByRole("heading", { name: /Your key/ })).toBeVisible();
  await expect(page.getByTestId("maps-referrer")).toHaveText(`${new URL(page.url()).origin}/*`);
  await expect(page.getByRole("link", { name: "Google Cloud Console", exact: true })).toHaveAttribute("href", "https://console.cloud.google.com/");
  await page.getByLabel("Google Maps API key", { exact: true }).fill(syntheticKey);
  await page.getByRole("button", { name: "Save key & continue", exact: true }).click();
  await expect(page.getByTestId("start-game-btn")).toHaveText(/Let's play/);
  await page.reload();
  expect(await page.evaluate(() => localStorage.getItem("roamvane_maps_api_key"))).toBe(syntheticKey);
  const creation = page.waitForRequest((request) => request.url().endsWith("/api/v1/rooms") && request.method() === "POST");
  await page.getByTestId("start-game-btn").click();
  expect(JSON.stringify((await creation).postDataJSON())).not.toContain(syntheticKey);
  await page.waitForURL(/\/game\//);
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByText("Saved on this browser", { exact: true })).toBeVisible();

  const other = await browser.newContext();
  try {
    const visitor = await other.newPage();
    await hostedMode(visitor);
    await visitor.goto("/");
    await expect(visitor.getByTestId("start-game-btn")).toHaveText(/Add your Maps key/);
    expect(await visitor.evaluate(() => localStorage.getItem("roamvane_maps_api_key"))).toBeNull();
  } finally { await other.close(); }

  await page.getByRole("button", { name: "Forget key", exact: true }).click();
  await expect(page.getByRole("button", { name: "Forget key", exact: true })).not.toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("roamvane_maps_api_key"))).toBeNull();
  expect(appRequests.join("\n")).not.toContain(syntheticKey);
});

test("adding a guest key returns to the original invitation", async ({ page }) => {
  await hostedMode(page);
  await page.goto("/join/ABC234?t=synthetic-invitation");
  await page.getByRole("button", { name: "Add your Maps key to join", exact: true }).click();
  await expect(page).toHaveURL(/\/setup\?returnTo=/);
  await page.getByLabel("Google Maps API key", { exact: true }).fill(syntheticKey);
  await page.getByRole("button", { name: "Save key & continue", exact: true }).click();
  await expect(page).toHaveURL(/\/join\/ABC234\?t=synthetic-invitation$/);
  await expect(page.getByText("Invite ready", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Join Room", exact: true })).toBeVisible();
});

test("adding a host key keeps the selected friends, country and play style setup", async ({ page }) => {
  await hostedMode(page);
  await page.goto("/");
  await page.getByRole("radio", { name: "With friends", exact: true }).locator("..").click();
  await page.getByText("Specific country", { exact: true }).click();
  await page.getByRole("combobox", { name: "Country", exact: true }).selectOption("japan");
  await page.getByText("Locked view", { exact: true }).click();
  await page.getByTestId("start-game-btn").click();
  await page.getByLabel("Google Maps API key", { exact: true }).fill(syntheticKey);
  await page.getByRole("button", { name: "Save key & continue", exact: true }).click();
  await expect(page.getByRole("radio", { name: "With friends", exact: true })).toBeChecked();
  await expect(page.getByRole("combobox", { name: "Country", exact: true })).toHaveValue("japan");
  await expect(page.getByRole("radio", { name: /Locked view/ })).toBeChecked();
  const creation = page.waitForRequest((request) => request.url().endsWith("/api/v1/rooms") && request.method() === "POST");
  await page.getByTestId("start-game-btn").click();
  expect((await creation).postDataJSON()).toMatchObject({ is_multiplayer: true, map_id: "japan", movement_mode: "NMPZ" });
  await expect(page.getByRole("heading", { name: "Multiplayer Lobby", exact: true })).toBeVisible();
});

test("storage failures keep the key unsaved and do not send it to the server", async ({ page }) => {
  await hostedMode(page);
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === "roamvane_maps_api_key") throw new DOMException("Storage unavailable", "QuotaExceededError");
      original.call(this, name, value);
    };
  });
  await page.goto("/setup");
  await page.getByLabel("Google Maps API key", { exact: true }).fill(syntheticKey);
  await page.getByRole("button", { name: "Save key & continue", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Browser storage is unavailable");
  expect(await page.evaluate(() => localStorage.getItem("roamvane_maps_api_key"))).toBeNull();
  await expect(page).toHaveURL(/\/setup$/);
});
