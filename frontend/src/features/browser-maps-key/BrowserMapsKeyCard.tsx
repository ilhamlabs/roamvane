import { useState } from "react";
import { ArrowRight, Check, Copy, ExternalLink, KeyRound, LoaderCircle, LockKeyhole, Trash2 } from "lucide-react";
import { useBrowserMapsKeyStore } from "@/entities/maps-key/store";
import { validateGoogleMapsKeyInBrowser } from "@/shared/lib/maps/googleMapsAdapter";
import { Badge, Button, Card, Input } from "@/shared/ui/Primitives";

export function BrowserMapsKeyCard({ onSaved, guideOpen = false }: { onSaved?: () => void; guideOpen?: boolean }) {
  const apiKey = useBrowserMapsKeyStore((state) => state.apiKey);
  const saveKey = useBrowserMapsKeyStore((state) => state.saveKey);
  const forgetKey = useBrowserMapsKeyStore((state) => state.forgetKey);
  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [copied, setCopied] = useState(false);
  const referrer = `${window.location.origin}/*`;

  async function testConnection() {
    setError(null);
    setMessage(null);
    setTesting(true);
    try {
      const result = await validateGoogleMapsKeyInBrowser(draft.trim() || apiKey);
      if (result.ok) setMessage("Google Maps and Street View connected successfully.");
      else setError(result.message);
    } finally { setTesting(false); }
  }

  return <Card className="space-y-5" data-testid="browser-key-card">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-extrabold"><KeyRound className="h-5 w-5 text-[var(--accent)]" />Your Google Maps key</h2>
        <p className="muted mt-2 max-w-xl text-xs leading-relaxed">
          Saved only in this browser’s localStorage. Sent directly to Google to load Maps and Street View.
          Never sent to the Roamvane server or shared with other players.
        </p>
      </div>
      <Badge tone={apiKey ? "emerald" : "neutral"}><LockKeyhole className="h-3 w-3" />{apiKey ? "Saved on this browser" : "Browser only"}</Badge>
    </div>

    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      setError(null);
      try {
        saveKey(draft);
        setDraft("");
        // A new document also clears any SDK instance initialized with a previous key.
        if (onSaved) onSaved();
        else window.location.reload();
      } catch (err) { setError(err instanceof Error ? err.message : "Couldn’t save your key."); }
    }}>
      <label className="block space-y-2">
        <span className="eyebrow">{apiKey ? "Replace saved key" : "Google Maps API key"}</span>
        <Input type="password" autoComplete="off" spellCheck={false} value={draft} required
          onChange={(event) => { setDraft(event.target.value); setError(null); setMessage(null); }}
          placeholder={apiKey ? "Paste a new key to replace the saved one" : "AIza…"} />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={testing}>{onSaved ? "Save key & continue" : "Save key"}<ArrowRight className="h-4 w-4" /></Button>
        <Button type="button" variant="secondary" disabled={testing || !(draft.trim() || apiKey)} onClick={() => void testConnection()}>
          {testing && <LoaderCircle className="h-4 w-4 animate-spin" />}Test connection
        </Button>
        {apiKey && <Button type="button" variant="ghost" disabled={testing} onClick={() => {
          try { forgetKey(); window.location.reload(); }
          catch (err) { setError(err instanceof Error ? err.message : "Couldn’t forget your key."); }
        }}><Trash2 className="h-3.5 w-3.5" />Forget key</Button>}
      </div>
    </form>
    {error && <p role="alert" className="rounded-xl bg-rose-500/10 p-3 text-xs leading-relaxed text-rose-700 dark:text-rose-300">{error}</p>}
    {message && <p role="status" className="text-xs text-[var(--accent)]">{message}</p>}

    <details open={guideOpen || undefined} className="rounded-xl border border-[var(--line)] bg-[var(--raised)] p-4">
      <summary className="cursor-pointer text-sm font-bold">Need a key? Quick setup guide</summary>
      <ol className="muted mt-4 list-decimal space-y-3 pl-5 text-xs leading-relaxed">
        <li>Open <a href="https://console.cloud.google.com/" target="_blank" rel="noopener noreferrer" className="font-bold text-[var(--accent)] underline">Google Cloud Console</a>. Create or select a project and enable billing.</li>
        <li>In APIs &amp; Services → Library, enable <strong className="text-[var(--ink)]">Maps JavaScript API</strong>. It includes the interactive Street View used here.</li>
        <li>Go to <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer" className="font-bold text-[var(--accent)] underline">Credentials</a> → Create credentials → API key.</li>
        <li>Edit the key. Choose <strong className="text-[var(--ink)]">Websites</strong> under application restrictions and add this referrer:
          <div className="mt-2 flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-2.5">
            <code className="min-w-0 flex-1 break-all text-[var(--ink)]" data-testid="maps-referrer">{referrer}</code>
            <button type="button" aria-label="Copy website referrer" className="shrink-0 rounded-md p-1.5 hover:text-[var(--accent)]" onClick={() => {
              void navigator.clipboard.writeText(referrer).then(() => setCopied(true), () => setError("Copy the referrer shown above into Google Console."));
            }}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}</button>
          </div>
        </li>
        <li>Under API restrictions, allow only <strong className="text-[var(--ink)]">Maps JavaScript API</strong>. Save, then paste the key above. Changes may take a few minutes.</li>
      </ol>
      <p className="muted mt-4 text-xs leading-relaxed">Google bills your project for Maps and Street View usage. Set quotas and billing alerts in Google Console. Clearing site storage removes your saved key.</p>
      <a href="https://developers.google.com/maps/documentation/javascript/get-api-key" target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent)] underline">Google’s full setup guide<ExternalLink className="h-3 w-3" /></a>
    </details>
  </Card>;
}
