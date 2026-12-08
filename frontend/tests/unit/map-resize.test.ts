import { afterEach, expect, it, vi } from "vitest";
import { observeMapSize } from "@/shared/lib/maps/observeMapSize";

afterEach(() => vi.unstubAllGlobals());

it("batches map size changes into one frame, skips unchanged sizes, and cancels pending work", () => {
  let notify: ResizeObserverCallback = () => {};
  let frame: FrameRequestCallback = () => {};
  const disconnect = vi.fn();
  const observe = vi.fn();
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: ResizeObserverCallback) { notify = callback; }
    observe = observe;
    disconnect = disconnect;
  });
  const request = vi.fn((callback: FrameRequestCallback) => { frame = callback; return 7; });
  const cancel = vi.fn();
  vi.stubGlobal("requestAnimationFrame", request);
  vi.stubGlobal("cancelAnimationFrame", cancel);
  const resize = vi.fn();
  const element = document.createElement("div");
  const stop = observeMapSize(element, resize);
  const size = (width: number, height: number) => notify([
    { contentRect: { width, height } } as ResizeObserverEntry,
  ], {} as ResizeObserver);
  expect(observe).toHaveBeenCalledWith(element);
  size(0, 100);
  expect(request).not.toHaveBeenCalled();
  size(300, 180);
  size(450, 240);
  expect(request).toHaveBeenCalledOnce();
  expect(resize).not.toHaveBeenCalled();
  frame(0);
  expect(resize).toHaveBeenCalledOnce();
  size(450.1, 240.2);
  expect(request).toHaveBeenCalledOnce();
  size(500, 300);
  stop();
  expect(cancel).toHaveBeenCalledWith(7);
  expect(disconnect).toHaveBeenCalledOnce();
  expect(resize).toHaveBeenCalledOnce();
});
