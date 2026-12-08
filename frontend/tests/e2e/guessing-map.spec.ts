import { expect, test } from "@playwright/test";

for (const screen of [
  { name: "desktop", viewport: { width: 1440, height: 900 }, touch: false },
  { name: "mobile", viewport: { width: 390, height: 844 }, touch: true },
  { name: "landscape", viewport: { width: 844, height: 390 }, touch: true },
]) {
  test.describe(`Guessing map on ${screen.name}`, () => {
    test.use({ viewport: screen.viewport, hasTouch: screen.touch, isMobile: screen.touch });

    test("expands, stays within the screen, and collapses without losing the guess", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto("/");
      await page.getByTestId("start-game-btn").click();
      const map = page.getByTestId("demo-guessing-map");
      const pane = page.getByTestId("guessing-map-pane");
      await expect(map).toBeVisible();
      const mapNode = await map.elementHandle();
      const compact = (await pane.boundingBox())!;

      if (!screen.touch) {
        await pane.hover();
        expect((await pane.boundingBox())!.width).toBe(compact.width);
      }
      // Hover leaves the map stable; only an explicit action changes its size.
      const before = (await pane.boundingBox())!;
      const expand = page.getByRole("button", { name: "Expand map", exact: true });
      if (screen.touch) await expand.tap();
      else await expand.click();
      const minimize = page.getByRole("button", { name: "Minimize map", exact: true });
      await expect(minimize).toHaveAttribute("aria-expanded", "true");
      await expect.poll(async () => {
        const bounds = (await pane.boundingBox())!;
        return bounds.width * bounds.height;
      }).toBeGreaterThan(before.width * before.height * 1.1);
      await page.screenshot({ path: test.info().outputPath("expanded-map.png") });

      if (!screen.touch) {
        await page.mouse.move(20, 100);
        await expect(minimize).toHaveAttribute("aria-expanded", "true");
        // A window resize must also resize the same map and keep controls reachable.
        await page.setViewportSize({ width: 800, height: 500 });
      }
      await expect.poll(async () => {
        const bounds = (await pane.boundingBox())!;
        const viewport = page.viewportSize()!;
        return bounds.x >= 0 && bounds.y >= 56
          && bounds.x + bounds.width <= viewport.width
          && bounds.y + bounds.height <= viewport.height;
      }).toBe(true);

      const beforePin = (await pane.boundingBox())!;
      const target = await map.evaluate((element) => {
        const svg = element as SVGSVGElement;
        const point = new DOMPoint(90, 50).matrixTransform(svg.getScreenCTM()!);
        return { x: point.x, y: point.y };
      });
      if (screen.touch) await page.touchscreen.tap(target.x, target.y);
      else await page.mouse.click(target.x, target.y);
      await expect(page.getByTestId("submit-guess-btn")).toBeEnabled();
      expect(await pane.boundingBox()).toEqual(beforePin);
      const pin = (await map.locator("circle").boundingBox())!;
      // Mouse events round client coordinates to CSS pixels.
      expect(Math.abs(pin.x + pin.width / 2 - target.x)).toBeLessThan(1.5);
      expect(Math.abs(pin.y + pin.height / 2 - target.y)).toBeLessThan(1.5);
      if (screen.touch) await minimize.tap();
      else await page.keyboard.press("Escape");
      await expect(expand).toHaveAttribute("aria-expanded", "false");
      // Collapse must work immediately, even while the pointer is over the pane.
      await expect.poll(async () => (await pane.boundingBox())!.width).toBeCloseTo(compact.width, 0);
      await expect.poll(async () => (await pane.boundingBox())!.height).toBeCloseTo(compact.height, 0);
      await expect(map.locator("circle")).toHaveCount(1);

      await page.getByTestId("submit-guess-btn").click();
      await expect(page.getByTestId("round-results-panel")).toBeVisible();
      expect(await mapNode!.evaluate((element) => element.isConnected)).toBe(true);
      expect(errors).toEqual([]);
    });
  });
}
