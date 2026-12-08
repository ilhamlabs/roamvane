import { Card } from "@/shared/ui/Primitives";

export default function LegalPage() {
  return <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-8">
    <div><p className="eyebrow mb-2">THE DETAILS</p><h1 className="page-heading">Terms &amp; privacy</h1></div>
    <Card className="space-y-4">
      <h2 className="text-xl font-semibold">Using Roamvane</h2>
      <p>Roamvane is an independent, self-hosted game. It is not affiliated with Google or GeoGuessr.
        Original application code is provided under the MIT license, without warranty.</p>
      <p>Google Maps imagery, data and services remain subject to the <a className="text-emerald-500 underline"
        href="https://cloud.google.com/maps-platform/terms/">Google Maps Platform Terms of Service</a>
        {" "}and the service terms applicable to the host’s billing region, including the
        {" "}<a className="text-emerald-500 underline" href="https://cloud.google.com/terms/maps-platform/eea/maps-service-terms">EEA service terms</a>.
        Use of the game incorporates those terms for Google-provided features.</p>
      <p>The host supplies the browser Maps key, controls access and is responsible for Google billing,
        usage limits and any additional policies required for their installation. Free allowances can change.</p>
    </Card>
    <Card className="space-y-4">
      <h2 className="text-xl font-semibold">Your data</h2>
      <p>This installation stores display names, profiles, scores, distances, match times, usage estimates
        and independently supplied custom maps locally. Round panorama identifiers and Google-derived
        coordinates remain in temporary game memory. There is no Roamvane telemetry or central account service.</p>
      <p>Your browser stores a player credential and preferences to preserve your identity. Treat invitation
        URLs as private. The host can export or delete local player data in administration.</p>
      <p>In real gameplay your browser connects directly to Google, which receives network and SDK requests
        under <a className="text-emerald-500 underline" href="https://policies.google.com/privacy">Google’s Privacy Policy</a>.
        This policy incorporates that policy for Google services. Optional public games also route application
        traffic through the host’s selected tunnel provider. Demo mode uses local synthetic visuals.</p>
      <p>Contact the person operating this installation for privacy questions or data removal.</p>
    </Card>
  </div>;
}
