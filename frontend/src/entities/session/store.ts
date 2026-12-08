import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { adminApi, ApiError, publicApi } from "@/shared/api/client";
import type { BootstrapConfig, MapDescriptor } from "@/shared/types/game";

interface SessionState {
  sessionToken: string | null;
  reconnectToken: string | null;
  playerId: string | null;
  displayName: string;
  theme: "dark" | "light";
  bootstrap: BootstrapConfig | null;
  maps: MapDescriptor[];
  loading: boolean;
  listener: "gameplay" | "admin";
  error: string | null;
  setTheme: (theme: "dark" | "light") => void;
  setDisplayName: (name: string) => void;
  setSession: (data: {
    sessionToken: string;
    reconnectToken: string | null;
    playerId: string;
    displayName: string;
  }) => void;
  initApp: () => Promise<void>;
  refreshBootstrap: () => Promise<void>;
  ensureSession: () => Promise<string>;
  refreshMaps: () => Promise<void>;
}

const storedTheme = ((): "dark" | "light" => {
  try {
    return localStorage.getItem("roamvane_theme") === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
})();

const storedName = ((): string => {
  try {
    return localStorage.getItem("roamvane_name") || "Explorer";
  } catch {
    return "Explorer";
  }
})();

function applyThemeClass(theme: "dark" | "light"): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", theme === "dark");
}

applyThemeClass(storedTheme);

let initialization: Promise<void> | null = null;
let sessionInitialization: Promise<string> | null = null;

export const useSessionStore = create<SessionState>()(persist((set, get) => ({
  sessionToken: null,
  reconnectToken: null,
  playerId: null,
  displayName: storedName,
  theme: storedTheme,
  bootstrap: null,
  maps: [],
  loading: false,
  listener: "gameplay",
  error: null,

  setTheme: (theme) => {
    applyThemeClass(theme);
    try {
      localStorage.setItem("roamvane_theme", theme);
    } catch {
      // ignore storage failure
    }
    set({ theme });
  },

  setDisplayName: (displayName) => {
    const cleaned = displayName.trim().slice(0, 32) || "Explorer";
    try {
      localStorage.setItem("roamvane_name", cleaned);
    } catch {
      // ignore
    }
    set({ displayName: cleaned });
  },

  setSession: ({ sessionToken, reconnectToken, playerId, displayName }) =>
    set({ sessionToken, reconnectToken, playerId, displayName }),

  initApp: async () => {
    if (initialization) return initialization;
    initialization = (async () => {
    set({ loading: true });
    try {
      const [bootstrap, mapRes] = await Promise.all([
        publicApi.getBootstrap(),
        publicApi.listMaps(),
      ]);
      set({ bootstrap, maps: mapRes.maps });
    } catch (err) {
      try {
        await adminApi.health();
        set({ listener: "admin" });
      } catch {
        set({ error: err instanceof Error ? err.message : "Unable to connect to Roamvane." });
      }
    } finally {
      set({ loading: false });
    }
    })();
    try { await initialization; } finally { initialization = null; }
  },

  refreshBootstrap: async () => {
    const bootstrap = await publicApi.getBootstrap();
    set({ bootstrap });
  },

  ensureSession: async () => {
    if (sessionInitialization) return sessionInitialization;
    sessionInitialization = (async () => {
    const existing = get().sessionToken;
    if (existing) {
      try {
        const profile = await publicApi.getProfile(existing);
        if (profile.display_name !== get().displayName) {
          await publicApi.updateProfile(existing, { ...profile, display_name: get().displayName });
        }
        return existing;
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error;
      }
    }
    const res = await publicApi.createSession(get().displayName);
    set({
      sessionToken: res.session_token,
      reconnectToken: res.reconnect_token,
      playerId: res.player_id,
      displayName: res.display_name,
    });
    return res.session_token;
    })();
    try { return await sessionInitialization; } finally { sessionInitialization = null; }
  },

  refreshMaps: async () => {
    const mapRes = await publicApi.listMaps();
    set({ maps: mapRes.maps });
  },
}), {
  name: "roamvane_player_session",
  storage: createJSONStorage(() => localStorage),
  partialize: (s) => ({ sessionToken: s.sessionToken, reconnectToken: s.reconnectToken,
    playerId: s.playerId, displayName: s.displayName }),
}));
