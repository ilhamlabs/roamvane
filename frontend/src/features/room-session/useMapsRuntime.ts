import { useEffect, useRef, useState } from "react";
import { useBrowserMapsKeyStore } from "@/entities/maps-key/store";
import { publicApi } from "@/shared/api/client";
import { clientMapsKey } from "@/shared/lib/maps/clientKey";
import type { MapsAdapterBundle } from "@/shared/lib/maps/types";
import type { BootstrapConfig } from "@/shared/types/game";

// Reserve estimates before constructing SDK objects, for hosts and guests alike.
export function useMapsRuntime(adapter: MapsAdapterBundle, config: BootstrapConfig | null,
  token: string | null, onError: (message: string) => void): boolean {
  const [ready, setReady] = useState(false);
  const pending = useRef<Promise<void> | null>(null);
  const browserKey = useBrowserMapsKeyStore((state) => state.apiKey);
  const apiKey = clientMapsKey(config, browserKey);
  useEffect(() => {
    if (!config || !token) return;
    let active = true;
    pending.current ??= (async () => {
      if (!config.demo_mode) {
        if (!apiKey) throw new Error("Add your Google Maps key in Settings before playing.");
        if (!config.browser_keys_only && !browserKey) {
          for (const sku of ["dynamic_maps", "dynamic_street_view"] as const) {
            const reservation = await publicApi.reserveUsage(token, sku);
            if (!reservation.allowed) throw new Error("Maps usage cutoff reached. Review limits in Local Admin.");
          }
        }
      }
      await adapter.loader.load(config.demo_mode ? "demo" : apiKey);
    })();
    void pending.current.then(() => { if (active) setReady(true); }, (err: unknown) => {
      if (active) onError(err instanceof Error ? err.message : "Unable to load Maps.");
    });
    return () => { active = false; };
  }, [adapter, apiKey, browserKey, config, token, onError]);
  return ready;
}
