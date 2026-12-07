import { useState } from "react";
import { CheckCircle2, KeyRound, ShieldAlert, Wifi } from "lucide-react";
import { adminApi } from "@/shared/api/client";
import { validateGoogleMapsKeyInBrowser } from "@/shared/lib/maps/googleMapsAdapter";
import { Badge, Button, Card, Input } from "@/shared/ui/Primitives";

export default function SetupWizardPage() {

  const [step, setStep] = useState(1);
  const [adminToken, setAdminToken] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [demoMode, setDemoMode] = useState(false);
  const [networkMode, setNetworkMode] = useState<"single_player" | "lan" | "tunnl_gg">(
    "single_player",
  );
  const [validationMsg, setValidationMsg] = useState<string | null>(null);
  const [validationOk, setValidationOk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function authenticateAdmin() {
    setBusy(true);
    setError(null);
    try {
      await adminApi.createSession(adminToken.trim());
      setAuthenticated(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid admin token.");
    } finally {
      setBusy(false);
    }
  }

  async function validateKey() {
    setBusy(true);
    setError(null);
    setValidationMsg(null);
    try {
      const serverCheck = await adminApi.validateMapsKey(apiKey, adminToken || undefined);
      if (!serverCheck.format_valid) {
        setValidationOk(false);
        setValidationMsg(serverCheck.message);
        return;
      }
      const sdkCheck = await validateGoogleMapsKeyInBrowser(apiKey.trim());
      setValidationOk(sdkCheck.ok);
      setValidationMsg(sdkCheck.message);
    } catch (err) {
      setValidationOk(false);
      setValidationMsg(err instanceof Error ? err.message : "Validation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function finishSetup() {
    setBusy(true);
    setError(null);
    try {
      await adminApi.updateMapsConfiguration(
        {
          maps_api_key: demoMode ? null : apiKey.trim() || null,
          demo_mode: demoMode,
          setup_completed: true,
        },
        adminToken || undefined,
      );
      const network = await adminApi.updateNetwork(
        {
          network_mode: networkMode,
          lan_enabled: networkMode === "lan",
          tunnel_prefer_stable: false,
        },
        adminToken || undefined,
      );
      window.location.assign(`http://127.0.0.1:${network.public_port}/`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save configuration.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Badge tone="emerald">Setup Wizard (Local Admin)</Badge>
          <h1 className="mt-2 text-2xl font-bold">Configure Roamvane</h1>
        </div>
        <span className="text-sm text-slate-400">Step {step} of 4</span>
      </div>

      {!authenticated && (
        <Card className="space-y-3 border-emerald-500/30">
          <h2 className="font-semibold flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-emerald-400" /> Local Admin Authorization
          </h2>
          <p className="text-xs text-slate-400">
            Enter the Local Admin Token stored in{" "}
            <code>data/admin.token</code>) to authorize configuration changes.
          </p>
          <div className="flex gap-2">
            <Input
              type="password"
              value={adminToken}
              onChange={(e) => setAdminToken(e.target.value)}
              placeholder="Paste admin token..."
            />
            <Button disabled={busy || !adminToken} onClick={() => void authenticateAdmin()}>
              Unlock
            </Button>
          </div>
        </Card>
      )}

      {error && (
        <Card className="border-rose-500/50 bg-rose-500/10 text-sm text-rose-300">{error}</Card>
      )}

      {step === 1 && (
        <Card className="space-y-4">
          <h2 className="text-xl font-semibold">1. Welcome to Roamvane (BYOK)</h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Roamvane is 100% free, open-source, and self-hosted on your own machine. Because
            interactive Street View is served directly by Google Maps, you supply your own Google
            Maps JavaScript API key.
          </p>
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 flex gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Google Maps Platform provides monthly free caps (currently 10,000 Dynamic Maps and
              5,000 Dynamic Street View loads/month), after which usage is billed by Google. Always
              set budget alerts in Google Cloud Console.
            </span>
          </div>
          <div className="flex justify-end">
            <Button onClick={() => setStep(2)}>Continue</Button>
          </div>
        </Card>
      )}

      {step === 2 && (
        <Card className="space-y-4">
          <h2 className="text-xl font-semibold">2. Google Maps JavaScript API Setup</h2>
          <ol className="list-decimal list-inside space-y-1.5 text-sm text-slate-300">
            <li>Create a project in Google Cloud Console.</li>
            <li>Enable Billing on the project (required by Google for free-cap access).</li>
            <li>Enable only the <strong>Maps JavaScript API</strong> (no Places/Geocoding/Static APIs needed).</li>
            <li>Create an API key under Credentials.</li>
            <li>Restrict the key to <strong>Maps JavaScript API</strong> only.</li>
            <li>
              Add HTTP referrer restrictions: <code>http://localhost:3000/*</code>,{" "}
              <code>http://127.0.0.1:3000/*</code>, <code>http://127.0.0.1:3001/*</code> for
              validation here, and your exact <code>tunnl.gg</code> domain if used.
            </li>
            <li>Paste the key below, or toggle Demo Mode to try Roamvane offline without a key.</li>
          </ol>

          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={demoMode}
              onChange={(e) => setDemoMode(e.target.checked)}
              className="rounded border-slate-600"
            />
            <span>Use Demo Mode (synthetic horizon &amp; no Google API calls)</span>
          </label>

          {!demoMode && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-400">
                Google Maps Browser API Key
              </label>
              <Input
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="AIzaSy..."
              />
            </div>
          )}

          <div className="flex justify-between">
            <Button variant="secondary" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button onClick={() => setStep(demoMode ? 4 : 3)}>Next</Button>
          </div>
        </Card>
      )}

      {step === 3 && (
        <Card className="space-y-4">
          <h2 className="text-xl font-semibold">3. Validate Google Maps Configuration</h2>
          <p className="text-sm text-slate-400">
            Run a lightweight check against the Maps JavaScript SDK and StreetViewService.
          </p>
          <Button disabled={busy || !apiKey} onClick={() => void validateKey()}>
            Validate Key Now
          </Button>

          {validationMsg && (
            <div
              className={`rounded-lg border p-3 text-sm flex items-center gap-2 ${
                validationOk
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-rose-500/40 bg-rose-500/10 text-rose-300"
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{validationMsg}</span>
            </div>
          )}

          <div className="flex justify-between">
            <Button variant="secondary" onClick={() => setStep(2)}>
              Back
            </Button>
            <Button disabled={!validationOk} onClick={() => setStep(4)}>Continue</Button>
          </div>
        </Card>
      )}

      {step === 4 && (
        <Card className="space-y-4">
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <Wifi className="w-5 h-5 text-emerald-400" /> 4. Multiplayer Networking
          </h2>
          <div className="grid grid-cols-1 gap-2 text-sm">
            {[
              {
                id: "single_player",
                title: "Single Player Only (127.0.0.1)",
                desc: "Safest default. Only your local browser can reach Roamvane.",
              },
              {
                id: "lan",
                title: "LAN Multiplayer (0.0.0.0:3000)",
                desc: "Allow players on your local Wi-Fi/network to join via room invite link.",
              },
              {
                id: "tunnl_gg",
                title: "Private Online via tunnl.gg",
                desc: "Start optional on-demand HTTPS tunnels using your local OpenSSH client.",
              },
            ].map((opt) => (
              <label
                key={opt.id}
                className="flex items-start gap-3 rounded-lg border border-slate-700 p-3 cursor-pointer hover:border-emerald-500/50"
              >
                <input
                  type="radio"
                  name="netmode"
                  checked={networkMode === opt.id}
                  onChange={() =>
                    setNetworkMode(opt.id as "single_player" | "lan" | "tunnl_gg")
                  }
                  className="mt-1"
                />
                <div>
                  <div className="font-medium">{opt.title}</div>
                  <div className="text-xs text-slate-400">{opt.desc}</div>
                </div>
              </label>
            ))}
          </div>

          <div className="flex justify-between">
            <Button variant="secondary" onClick={() => setStep(demoMode ? 2 : 3)}>
              Back
            </Button>
            <Button
              disabled={busy || !authenticated}
              onClick={() => void finishSetup()}
              data-testid="finish-setup-btn"
            >
              Save &amp; Launch Roamvane
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
