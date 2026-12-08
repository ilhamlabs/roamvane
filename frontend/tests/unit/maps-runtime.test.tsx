import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useMapsRuntime } from "@/features/room-session/useMapsRuntime";
import { publicApi } from "@/shared/api/client";
import { createDemoMapsBundle } from "@/shared/lib/maps/demoMapsAdapter";
import type { BootstrapConfig } from "@/shared/types/game";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("reuses Maps readiness on bootstrap refreshes and waits for a changed key or adapter", async () => {
  const adapter = createDemoMapsBundle();
  let finish: () => void = () => {};
  const load = vi.spyOn(adapter.loader, "load").mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
  const reserve = vi.spyOn(publicApi, "reserveUsage").mockResolvedValue({ allowed: true,
    demo_mode: false, warning_triggered: false, cutoff_reached: false, monthly_used: 1, monthly_cap: 100 });
  const config = { demo_mode: false, maps_api_key: "synthetic-key-a" } as BootstrapConfig;
  const error = vi.fn();
  const { result, rerender } = renderHook(({ maps, bootstrap }) => useMapsRuntime(maps, bootstrap, "guest", error), {
    initialProps: { maps: adapter, bootstrap: config },
  });
  await waitFor(() => expect(load).toHaveBeenCalledOnce());
  expect(result.current).toBe(false);
  await act(async () => finish());
  expect(result.current).toBe(true);
  rerender({ maps: adapter, bootstrap: { ...config, tunnel_url: "https://example.test" } });
  expect(result.current).toBe(true);
  expect(load).toHaveBeenCalledOnce();
  expect(reserve).toHaveBeenCalledTimes(2);

  const nextConfig = { ...config, maps_api_key: "synthetic-key-b" };
  rerender({ maps: adapter, bootstrap: nextConfig });
  expect(result.current).toBe(false);
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  await act(async () => finish());
  expect(result.current).toBe(true);

  const nextAdapter = createDemoMapsBundle();
  vi.spyOn(nextAdapter.loader, "load").mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
  rerender({ maps: nextAdapter, bootstrap: nextConfig });
  expect(result.current).toBe(false);
  await waitFor(() => expect(nextAdapter.loader.load).toHaveBeenCalledOnce());
  await act(async () => finish());
  expect(result.current).toBe(true);
  expect(error).not.toHaveBeenCalled();
});
