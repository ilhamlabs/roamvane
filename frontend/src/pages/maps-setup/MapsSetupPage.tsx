import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Globe2 } from "lucide-react";
import { BrowserMapsKeyCard } from "@/features/browser-maps-key/BrowserMapsKeyCard";

export default function MapsSetupPage() {
  const [params] = useSearchParams();
  let returnTo = "/";
  try {
    const target = new URL(params.get("returnTo") || "/", window.location.origin);
    if (target.origin === window.location.origin && target.pathname !== "/setup") {
      returnTo = `${target.pathname}${target.search}${target.hash}`;
    }
  } catch { /* Invalid return addresses go back to Play. */ }
  return <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-8 sm:py-12">
    <Link to="/" className="muted inline-flex items-center gap-2 text-xs font-semibold"><ArrowLeft className="h-3.5 w-3.5" />Back to play</Link>
    <div>
      <span className="passport-sticker mb-5 inline-flex rounded-xl bg-[#d7c3ff] p-3 text-[#37244e]"><Globe2 className="h-6 w-6" /></span>
      <h1 className="display-type text-4xl sm:text-5xl">Your key.<br /><span className="text-[var(--accent)]">Your world.</span></h1>
      <p className="muted mt-4 text-sm">Bring one Google Maps key to play. Keep it on your device.</p>
    </div>
    <BrowserMapsKeyCard guideOpen onSaved={() => window.location.assign(returnTo)} />
  </div>;
}
