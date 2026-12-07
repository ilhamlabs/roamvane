import { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Link, Navigate, Route, Routes } from "react-router-dom";
import { BarChart3, Moon, Settings, Sun } from "lucide-react";
import { useSessionStore } from "@/entities/session/store";
import { CompassLogo } from "@/shared/ui/Primitives";

const HomePage = lazy(() => import("@/pages/home/HomePage"));
const SetupWizardPage = lazy(() => import("@/pages/setup/SetupWizardPage"));
const LobbyPage = lazy(() => import("@/pages/lobby/LobbyPage"));
const JoinPage = lazy(() => import("@/pages/join/JoinPage"));
const GamePage = lazy(() => import("@/pages/game/GamePage"));
const StatisticsPage = lazy(() => import("@/pages/statistics/StatisticsPage"));
const SettingsPage = lazy(() => import("@/pages/settings/SettingsPage"));
const LegalPage = lazy(() => import("@/pages/legal/LegalPage"));

export function App() {
  const initApp = useSessionStore((s) => s.initApp);
  const theme = useSessionStore((s) => s.theme);
  const setTheme = useSessionStore((s) => s.setTheme);
  const listener = useSessionStore((s) => s.listener);
  const error = useSessionStore((s) => s.error);

  useEffect(() => {
    void initApp();
  }, [initApp]);

  return (
    <BrowserRouter>
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-navy-950 dark:text-slate-100">
        <header className="h-14 border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-navy-900/90 backdrop-blur px-4 flex items-center justify-between sticky top-0 z-40">
          <Link to="/" className="flex items-center gap-2.5 font-bold tracking-tight text-lg">
            <CompassLogo className="w-7 h-7" />
            <span>Roamvane</span>
          </Link>

          <nav className="flex items-center gap-2">
            <Link to="/legal" className="text-xs text-slate-500 hover:underline">Terms &amp; privacy</Link>
            <Link
              to="/statistics"
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-navy-800"
            >
              <BarChart3 className="w-4 h-4" />
              <span className="hidden sm:inline">Stats</span>
            </Link>
            <Link
              to="/settings"
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-navy-800"
            >
              <Settings className="w-4 h-4" />
              <span className="hidden sm:inline">Settings</span>
            </Link>
            <button
              type="button"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-navy-800"
              aria-label="Toggle color theme"
            >
              {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </nav>
        </header>

        <main className="flex-1">
          {error && <div role="alert" className="p-4 text-rose-400">{error}</div>}
          <Suspense
            fallback={
              <div className="p-8 text-center text-sm text-slate-400">Loading Roamvane...</div>
            }
          >
            <Routes>
              <Route path="/" element={listener === "admin" ? <Navigate to="/setup" replace /> : <HomePage />} />
              <Route path="/setup" element={<SetupWizardPage />} />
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
      </div>
    </BrowserRouter>
  );
}

export default App;
