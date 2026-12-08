import { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { ArrowUpRight, BarChart3, Gamepad2, Moon, Settings, Sun } from "lucide-react";
import { useSessionStore } from "@/entities/session/store";
import { CompassLogo } from "@/shared/ui/Primitives";

const HomePage = lazy(() => import("@/pages/home/HomePage"));
const SetupWizardPage = lazy(() => import("@/pages/setup/SetupWizardPage"));
const MapsSetupPage = lazy(() => import("@/pages/maps-setup/MapsSetupPage"));
const LobbyPage = lazy(() => import("@/pages/lobby/LobbyPage"));
const JoinPage = lazy(() => import("@/pages/join/JoinPage"));
const GamePage = lazy(() => import("@/pages/game/GamePage"));
const StatisticsPage = lazy(() => import("@/pages/statistics/StatisticsPage"));
const SettingsPage = lazy(() => import("@/pages/settings/SettingsPage"));
const LegalPage = lazy(() => import("@/pages/legal/LegalPage"));

function AppShell() {
  const initApp = useSessionStore((s) => s.initApp);
  const theme = useSessionStore((s) => s.theme);
  const setTheme = useSessionStore((s) => s.setTheme);
  const listener = useSessionStore((s) => s.listener);
  const error = useSessionStore((s) => s.error);
  const displayName = useSessionStore((s) => s.displayName);
  const location = useLocation();
  const inGame = location.pathname.startsWith("/game/");

  useEffect(() => {
    void initApp();
  }, [initApp]);

  return (
    <div className={`platform-shell min-h-dvh flex flex-col ${location.pathname === "/" && listener !== "admin" ? "home-route" : ""}`}>
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-2 focus:z-50 rounded-lg bg-acid px-4 py-2 text-sm font-bold text-navy-950">Skip to content</a>
      <header className="platform-header h-14 shrink-0 sticky top-0 z-40">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-2 px-4 sm:px-8">
          <Link to="/" className="flex shrink-0 items-center gap-2 font-extrabold tracking-tight text-base sm:text-lg" aria-label="Roamvane home">
            <CompassLogo className="h-8 w-8" />
            <span>roamvane<span className="text-[var(--accent)]">.</span></span>
          </Link>
          <nav aria-label="Main navigation" className="flex items-center gap-1">
            {[
              { to: "/", label: "Play", icon: Gamepad2 },
              { to: "/statistics", label: "Stats", icon: BarChart3 },
              { to: "/settings", label: "Settings", icon: Settings },
            ].map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} end={to === "/"}
                className={({ isActive }) => `platform-nav ${isActive ? "is-active" : ""}`} aria-label={label}>
                <Icon className="h-4 w-4" />
                <span className="hidden sm:inline">{label}</span>
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className="muted rounded-lg p-2 transition-colors hover:bg-[var(--raised)]"
              aria-label="Toggle color theme"
            >
              {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <Link to="/statistics" className="player-avatar hidden h-8 w-8 text-xs sm:flex" aria-label={`${displayName}'s profile`}>
              {displayName.slice(0, 2)}
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className="min-w-0 flex-1" tabIndex={-1}>
        {error && <div role="alert" className="p-4 text-rose-400">{error}</div>}
        <Suspense
          fallback={
            <div className="p-8 text-center text-sm text-slate-400">Loading Roamvane...</div>
          }
        >
          <Routes>
            <Route path="/" element={listener === "admin" ? <Navigate to="/setup" replace /> : <HomePage />} />
            <Route path="/setup" element={listener === "admin" ? <SetupWizardPage /> : <MapsSetupPage />} />
            <Route path="/lobby/:roomId" element={<LobbyPage />} />
            <Route path="/join" element={<JoinPage />} />
            <Route path="/join/:code" element={<JoinPage />} />
            <Route path="/game/:roomId" element={<GamePage />} />
            <Route path="/statistics" element={<StatisticsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/legal" element={<LegalPage />} />
          </Routes>
        </Suspense>
      </main>
      {!inGame && (
        <footer className="platform-footer mt-auto shrink-0" data-testid="platform-footer">
          <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <CompassLogo className="h-6 w-6 opacity-70" />
                <span className="text-xs font-semibold">A big world. One more round.</span>
              </div>
              <div className="flex items-center gap-5 text-xs">
                <span className="font-mono text-[10px]">ROAMVANE / v0.1.0</span>
                <Link to="/legal" className="inline-flex items-center gap-1 transition-colors hover:text-[var(--accent)]">
                  Terms &amp; privacy <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
            <p className="mt-4 text-[10px] leading-relaxed opacity-75">
              Independent &amp; open source · MIT License · Not affiliated with Google LLC or GeoGuessr.
            </p>
          </div>
        </footer>
      )}
    </div>
  );
}

export function App() {
  return <BrowserRouter><AppShell /></BrowserRouter>;
}

export default App;
