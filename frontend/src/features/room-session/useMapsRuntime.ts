import { useEffect, useRef, useState } from "react";
import { useBrowserMapsKeyStore } from "@/entities/maps-key/store";
import { publicApi } from "@/shared/api/client";
import { clientMapsKey } from "@/shared/lib/maps/clientKey";
import type { MapsAdapterBundle } from "@/shared/lib/maps/types";
import type { BootstrapConfig } from "@/shared/types/game";

// Reserve estimates before constructing SDK objects, for hosts and guests alike.
export function useMapsRuntime(adapter: MapsAdapterBundle, config: BootstrapConfig | null,
  token: string | null, onError: (message: string) => void): boolean {
  const [loaded, setLoaded] = useState<{ adapter: MapsAdapterBundle; key: string } | null>(null);
  const pending = useRef<{ adapter: MapsAdapterBundle; key: string; promise: Promise<void> } | null>(null);
  const browserKey = useBrowserMapsKeyStore((state) => state.apiKey);
  const apiKey = clientMapsKey(config, browserKey);
  const configured = config !== null;
  const demoMode = config?.demo_mode;
  const browserKeysOnly = config?.browser_keys_only;
  const sdkKey = demoMode ? "demo" : apiKey;
  useEffect(() => {
    if (!configured || !token) return;
    let active = true;
    if (!pending.current || pending.current.adapter !== adapter || pending.current.key !== sdkKey) {
      const promise = (async () => {
        if (!demoMode) {
          if (!apiKey) throw new Error("Add your Google Maps key in Settings before playing.");
          if (!browserKeysOnly && !browserKey) {
            for (const sku of ["dynamic_maps", "dynamic_street_view"] as const) {
              const reservation = await publicApi.reserveUsage(token, sku);
              if (!reservation.allowed) throw new Error("Maps usage cutoff reached. Review limits in Local Admin.");
            }
          }
        }
        await adapter.loader.load(sdkKey);
      })();
      pending.current = { adapter, key: sdkKey, promise };
    }
    void pending.current.promise.then(() => { if (active) setLoaded({ adapter, key: sdkKey }); }, (err: unknown) => {
      if (active) onError(err instanceof Error ? err.message : "Unable to load Maps.");
    });
    return () => { active = false; };
  }, [adapter, apiKey, browserKey, browserKeysOnly, configured, demoMode, sdkKey, token, onError]);
  return Boolean(token && loaded?.adapter === adapter && loaded.key === sdkKey);
}
