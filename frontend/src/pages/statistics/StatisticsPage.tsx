import { useEffect, useState } from "react";
import { BarChart3, Compass, Flag, Target, Trophy, Upload } from "lucide-react";
import { useSessionStore } from "@/entities/session/store";
import { publicApi } from "@/shared/api/client";
import { Badge, Button, Card, Input, formatDistance } from "@/shared/ui/Primitives";

export default function StatisticsPage() {
  const ensureSession = useSessionStore((s) => s.ensureSession);
  const refreshMaps = useSessionStore((s) => s.refreshMaps);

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
            <div className="mt-4 text-3xl font-extrabold tracking-tight">{stats.summary.matches_played}</div>
          </Card>
          <Card>
            <div className="eyebrow flex items-center gap-2"><Trophy className="h-3.5 w-3.5" />Best Match</div>
            <div className="mt-4 text-3xl font-extrabold tracking-tight text-[var(--accent)]">
              {stats.summary.best_match_score.toLocaleString()}
            </div>
          </Card>
          <Card>
            <div className="eyebrow flex items-center gap-2"><Target className="h-3.5 w-3.5" />Best Round</div>
            <div className="mt-4 text-3xl font-extrabold tracking-tight text-violet-600 dark:text-violet-300">
              {stats.summary.best_round_score.toLocaleString()}
            </div>
          </Card>
          <Card>
            <div className="eyebrow flex items-center gap-2"><Compass className="h-3.5 w-3.5" />Avg Distance</div>
            <div className="mt-4 text-3xl font-extrabold tracking-tight">
              {formatDistance(stats.summary.average_distance_meters)}
            </div>
          </Card>
        </div>
      )}

      <Card className="space-y-3">
        <h2 className="font-semibold">Recent Matches</h2>
        {!stats || stats.recent_matches.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--line)] px-6 py-10 text-center">
            <Compass className="mx-auto mb-3 h-7 w-7 text-[var(--accent)]" />
            <p className="text-sm font-bold">Your first adventure is waiting.</p>
            <p className="muted mt-2 text-xs">Finish a match and your explorer record starts here.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {stats.recent_matches.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--raised)] px-4 py-3 text-sm"
              >
                <div className="flex items-center gap-2">
                  <Badge tone="emerald">{m.mode}</Badge>
                  <span className="font-medium">{m.map_id}</span>
                  <span className="text-xs text-slate-400">{m.movement_mode}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold text-emerald-400">
                    {m.total_score.toLocaleString()} pts
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="space-y-4">
        <h2 className="font-semibold flex items-center gap-2">
          <Upload className="w-4 h-4 text-teal-400" /> Import Custom Coordinate Map
        </h2>
        <p className="text-xs text-slate-400">
          Import independently sourced coordinates (CSV format: <code>lat, lng, label</code>). Never
          import scraped Google Street View data.
        </p>
        <form onSubmit={(e) => void handleImport(e)} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              value={mapId}
              onChange={(e) => setMapId(e.target.value)}
              placeholder="slug-id (e.g. alpine-passes)"
              required
            />
            <Input
              value={mapName}
              onChange={(e) => setMapName(e.target.value)}
              placeholder="Display Name"
              required
            />
            <Input
              value={attribution}
              onChange={(e) => setAttribution(e.target.value)}
              placeholder="Source attribution"
            />
          </div>
          <textarea
            value={coordsText}
            onChange={(e) => setCoordsText(e.target.value)}
            rows={4}
            className="game-field font-mono text-xs"
          />
          <Button type="submit" variant="secondary">
            Import Custom Map
          </Button>
          {importMsg && <p className="text-xs text-emerald-400">{importMsg}</p>}
        </form>
      </Card>
    </div>
  );
}
