import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAPS_KEY_STORAGE, useBrowserMapsKeyStore } from "@/entities/maps-key/store";
import { BrowserMapsKeyCard } from "@/features/browser-maps-key/BrowserMapsKeyCard";
import { useMapsRuntime } from "@/features/room-session/useMapsRuntime";
import { renderHook } from "@testing-library/react";
import { clientMapsKey } from "@/shared/lib/maps/clientKey";
import { createDemoMapsBundle } from "@/shared/lib/maps/demoMapsAdapter";
import { publicApi } from "@/shared/api/client";
import type { BootstrapConfig } from "@/shared/types/game";

const key = "AIzaSySyntheticBrowserOnlyTestKey123456789";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem(MAPS_KEY_STORAGE);
  useBrowserMapsKeyStore.setState({ apiKey: "" });
});

describe("browser-only Maps credentials", () => {
  it("saves and removes the key only in this browser", () => {
    useBrowserMapsKeyStore.getState().saveKey(` ${key} `);
    expect(localStorage.getItem(MAPS_KEY_STORAGE)).toBe(key);
    expect(useBrowserMapsKeyStore.getState().apiKey).toBe(key);
    useBrowserMapsKeyStore.getState().forgetKey();
    expect(localStorage.getItem(MAPS_KEY_STORAGE)).toBeNull();
    expect(useBrowserMapsKeyStore.getState().apiKey).toBe("");
  });

  it("reports unavailable localStorage without pretending to save", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Storage blocked"); });
    expect(() => useBrowserMapsKeyStore.getState().saveKey(key)).toThrow("Browser storage is unavailable");
    expect(useBrowserMapsKeyStore.getState().apiKey).toBe("");
  });

  it("never falls back to a host credential in browser-only mode", () => {
    const config = { browser_keys_only: true, maps_api_key: "host-credential" } as BootstrapConfig;
    expect(clientMapsKey(config, "")).toBe("");
    expect(clientMapsKey(config, key)).toBe(key);
  });

  it("saves from the form without a server or Google request", () => {
    const fetch = vi.spyOn(window, "fetch");
    const saved = vi.fn();
    render(<BrowserMapsKeyCard onSaved={saved} guideOpen />);
    fireEvent.change(screen.getByLabelText("Google Maps API key"), { target: { value: key } });
    fireEvent.click(screen.getByRole("button", { name: "Save key & continue" }));
    expect(saved).toHaveBeenCalledOnce();
    expect(localStorage.getItem(MAPS_KEY_STORAGE)).toBe(key);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("uses the personal key directly and skips the host's shared billing counter", async () => {
    act(() => useBrowserMapsKeyStore.getState().saveKey(key));
    const adapter = createDemoMapsBundle();
    const loader = vi.spyOn(adapter.loader, "load");
    const reserve = vi.spyOn(publicApi, "reserveUsage");
    const config = { demo_mode: false, browser_keys_only: true, maps_api_key: null } as BootstrapConfig;
    const error = vi.fn();
    const { result } = renderHook(() => useMapsRuntime(adapter, config, "player-token", error));
    await waitFor(() => expect(result.current).toBe(true));
    expect(loader).toHaveBeenCalledWith(key);
    expect(reserve).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });
});
