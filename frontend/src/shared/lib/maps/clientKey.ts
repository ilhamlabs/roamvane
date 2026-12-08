import type { BootstrapConfig } from "@/shared/types/game";

export function clientMapsKey(config: BootstrapConfig | null, browserKey: string): string {
  if (!config) return "";
  return browserKey || (config.browser_keys_only ? "" : config.maps_api_key ?? "");
}
