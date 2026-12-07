import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";

// jsdom has no canvas renderer; browser tests exercise the real demo rendering.
Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
  configurable: true, value: vi.fn(() => null),
});
