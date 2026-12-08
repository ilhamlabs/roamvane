import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

test("an unconfigured installation completes local setup without a Google key", async ({ page, request }) => {
  const token = readFileSync(path.join(process.env.ROAMVANE_E2E_DATA_DIR!, "admin.token"), "utf8").trim();
  const reset = await request.put("http://127.0.0.1:3001/api/v1/admin/maps/configuration", {
    headers: { "X-Admin-Token": token },
    data: { demo_mode: false, setup_completed: false, clear_key: true },
  });
  expect(reset.ok()).toBe(true);
  await page.goto("/");
  await expect(page.getByText("One stop before your first drop")).toBeVisible();
  await page.goto("http://127.0.0.1:3001/");
  await page.waitForURL(/\/setup$/);
  await page.getByPlaceholder("Paste admin token...").fill(token);
  await page.getByRole("button", { name: "Unlock", exact: true }).click();
  await expect(page.getByRole("button", { name: "Unlock", exact: true })).not.toBeVisible();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel(/Use Demo Mode/).check();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByTestId("finish-setup-btn").click();
  await page.waitForURL("http://127.0.0.1:3000/");
  await expect(page.getByText("Demo Mode", { exact: true })).toBeVisible();
});
