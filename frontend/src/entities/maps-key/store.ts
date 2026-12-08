import { create } from "zustand";

export const MAPS_KEY_STORAGE = "roamvane_maps_api_key";

function readKey(): string {
  try { return localStorage.getItem(MAPS_KEY_STORAGE) ?? ""; }
  catch { return ""; }
}

interface BrowserMapsKeyState {
  apiKey: string;
  saveKey: (key: string) => void;
  forgetKey: () => void;
}

// This store deliberately has no API client, backend sync, or profile persistence.
export const useBrowserMapsKeyStore = create<BrowserMapsKeyState>((set) => ({
  apiKey: readKey(),
  saveKey: (input) => {
    const apiKey = input.trim();
    if (!/^AIza[0-9A-Za-z_-]{20,}$/.test(apiKey)) {
      throw new Error("Paste a Google Maps browser API key starting with AIza.");
    }
    try { localStorage.setItem(MAPS_KEY_STORAGE, apiKey); }
    catch { throw new Error("Browser storage is unavailable. Allow site storage before saving your key."); }
    set({ apiKey });
  },
  forgetKey: () => {
    try { localStorage.removeItem(MAPS_KEY_STORAGE); }
    catch { throw new Error("Couldn’t remove the saved key. Allow site storage and try again."); }
    set({ apiKey: "" });
  },
}));
