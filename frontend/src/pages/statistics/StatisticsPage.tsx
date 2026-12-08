import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BarChart3, ChevronDown, Compass, Flag, Target, Trophy, Upload } from "lucide-react";
import { useSessionStore } from "@/entities/session/store";
import { publicApi } from "@/shared/api/client";
import { gameModeLabel } from "@/shared/lib/gameFeedback";
import { PLAY_STYLES } from "@/shared/lib/playStyles";
import type { GameMode } from "@/shared/types/game";
import { Badge, Button, Card, Input, formatDistance } from "@/shared/ui/Primitives";

export default function StatisticsPage() {
  const ensureSession = useSessionStore((s) => s.ensureSession);
  const refreshMaps = useSessionStore((s) => s.refreshMaps);
  const maps = useSessionStore((s) => s.maps);

  const [stats, setStats] = useState<Awaited<ReturnType<typeof publicApi.getStatistics>> | null>(
    null,
  );
  const [mapId, setMapId] = useState("");
  const [mapName, setMapName] = useState("");
  const [attribution, setAttribution] = useState("OpenStreetMap / User dataset");
  const [coordsText, setCoordsText] = useState("48.8566, 2.3522, Paris\n35.6762, 139.6503, Tokyo");
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const token = await ensureSession();
      const data = await publicApi.getStatistics(token);
      setStats(data);
    })().catch((err: unknown) => setError(err instanceof Error ? err.message : "Unable to load statistics."));
  }, [ensureSession]);

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    setImportMsg(null);
    try {
      const token = await ensureSession();
      const coords = coordsText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [latStr, lngStr, label] = line.split(",").map((s) => s.trim());
          return {
            lat: Number(latStr),
            lng: Number(lngStr),
            label: label || "",
          };
        });
      const res = await publicApi.importCustomMap(token, {
        map_id: mapId.trim().toLowerCase(),
        name: mapName.trim(),
        description: "Custom coordinate dataset",
        default_scale_km: 500,
        source_attribution: attribution,
        coordinates: coords,
      });
      await refreshMaps();
      setImportMsg(`Imported '${res.map.name}' (${res.map.candidate_count} locations).`);
    } catch (err) {
      setImportMsg(err instanceof Error ? err.message : "Failed to import custom map.");
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 space-y-6 sm:px-8 sm:py-10">
      <div>
        <p className="eyebrow mb-2">YOUR EXPLORER RECORD</p>
        <h1 className="page-heading flex items-center gap-3"><BarChart3 className="h-7 w-7 text-[var(--accent)]" />Every guess counts.</h1>
        <p className="muted mt-3 text-sm">Your best drops, close calls, and places still waiting to be explored.</p>
      </div>
      {error && <p role="alert" className="text-rose-400">{error}</p>}

      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Card>
            <div className="eyebrow flex items-center gap-2"><Flag className="h-3.5 w-3.5" />Matches Played</div>
            <div className="mt-4 text-xl font-extrabold tracking-tight sm:text-3xl">{stats.summary.matches_played}</div>
          </Card>
          <Card>
            <div className="eyebrow flex items-center gap-2"><Trophy className="h-3.5 w-3.5" />Best Match</div>
            <div className="mt-4 text-xl font-extrabold tracking-tight text-[var(--accent)] sm:text-3xl">
              {stats.summary.best_match_score.toLocaleString()}
            </div>
          </Card>
          <Card>
            <div className="eyebrow flex items-center gap-2"><Target className="h-3.5 w-3.5" />Best Round</div>
            <div className="mt-4 text-xl font-extrabold tracking-tight text-violet-600 dark:text-violet-300 sm:text-3xl">
              {stats.summary.best_round_score.toLocaleString()}
            </div>
          </Card>
          <Card>
            <div className="eyebrow flex items-center gap-2"><Compass className="h-3.5 w-3.5" />Avg Distance</div>
            <div className="mt-4 text-lg font-extrabold tracking-tight sm:text-3xl">
              {formatDistance(stats.summary.average_distance_meters)}
            </div>
          </Card>
        </div>
      )}

      <Card className="space-y-3">
        <h2 className="font-semibold">Recent Matches</h2>
        {!stats ? <p className="muted py-6 text-center text-xs" role="status">{error ? "Refresh to try loading your record again." : "Opening your explorer record…"}</p> : stats.recent_matches.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--line)] px-6 py-10 text-center">
            <Compass className="mx-auto mb-3 h-7 w-7 text-[var(--accent)]" />
            <p className="text-sm font-bold">Your first adventure is waiting.</p>
            <p className="muted mt-2 text-xs">Finish a match and your explorer record starts here.</p>
            <Link to="/" className="mt-5 inline-flex items-center gap-2 rounded-xl bg-acid px-4 py-2.5 text-xs font-bold text-navy-950">Find your first pin<ArrowRight className="h-3.5 w-3.5" /></Link>
          </div>
        ) : (
          <div className="space-y-2">
            {stats.recent_matches.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--raised)] px-4 py-3 text-sm"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <Badge tone="emerald">{gameModeLabel[m.mode as GameMode] ?? m.mode}</Badge>
                  <span className="max-w-48 truncate font-medium">{maps.find((map) => map.id === m.map_id)?.name ?? m.map_id}</span>
                  <span className="muted text-xs">{PLAY_STYLES.find((style) => style.mode === m.movement_mode)?.label ?? m.movement_mode}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold text-[var(--accent)]">
                    {m.total_score.toLocaleString()} pts
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <details className="surface group rounded-2xl p-5">
        <summary className="flex cursor-pointer items-center gap-2 text-sm font-bold list-none">
          <Upload className="h-4 w-4 text-[var(--accent)]" /> Make your own map
          <ChevronDown className="muted ml-auto h-4 w-4 transition-transform group-open:rotate-180" />
        </summary>
        <p className="muted mb-4 mt-4 text-xs leading-relaxed">
          Import independently sourced coordinates (CSV format: <code>lat, lng, label</code>). Never
          import scraped Google Street View data.
        </p>
        <form onSubmit={(e) => void handleImport(e)} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              value={mapId}
              aria-label="Custom map ID"
              onChange={(e) => setMapId(e.target.value)}
              placeholder="slug-id (e.g. alpine-passes)"
              required
            />
            <Input
              value={mapName}
              aria-label="Custom map name"
              onChange={(e) => setMapName(e.target.value)}
              placeholder="Display Name"
              required
            />
            <Input
              value={attribution}
              aria-label="Coordinate source attribution"
              onChange={(e) => setAttribution(e.target.value)}
              placeholder="Source attribution"
            />
          </div>
          <textarea
            value={coordsText}
            aria-label="Map coordinates"
            onChange={(e) => setCoordsText(e.target.value)}
            rows={4}
            className="game-field font-mono text-xs"
          />
          <Button type="submit" variant="secondary">
            Import Custom Map
          </Button>
          {importMsg && <p className="text-xs text-emerald-400">{importMsg}</p>}
        </form>
      </details>
    </div>
  );
}
