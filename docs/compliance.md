# Provider terms, licensing and review

Documentation reviewed on 2026-12-07. Roamvane is an independent MIT-licensed
project, unaffiliated with Google or GeoGuessr. The MIT license covers original
application code, not provider imagery or services.

## Google Maps

The integration uses the Maps JavaScript API: a browser-direct guessing map,
StreetViewPanorama and StreetViewService. No Places, Geocoding, Directions,
Street View Static API, imagery proxy, scraping or permanent Google coordinate
catalog is required. The host browser resolves independent candidates and sends
transient round metadata to the local game server. All players get the same pano
ID. No panorama metadata, imagery, actual coordinates or guess coordinates are
written to match history; history retains scores and distances.

The host's browser key is visible to gameplay clients. Restrict it to the Maps
JavaScript API and exact approved website referrers, including the admin origin
for validation. SDK authentication errors do not reliably distinguish every
billing/referrer failure through a structured browser API; the wizard provides
guidance and directs users to browser errors and Google Cloud Console.

Google attribution stays within SDK controls. The app supplies public Terms &
Privacy content at `/legal`; installation operators must ensure it meets their
own obligations. The nonce-based script policy follows Google's CSP guidance,
including the SDK's documented eval requirement. Real-provider checks must also
verify that overlays leave attribution legible on desktop and mobile layouts.

The global pricing list reviewed on this date lists monthly free caps of 10,000
Dynamic Maps loads and 5,000 Dynamic Street View loads, with first paid tiers of
USD 7 and USD 14 per 1,000 events respectively. These are the app's initial
estimate assumptions, excluding regional differences, tax, volume tiers and
other applications using the same key. Local reservations count new SDK objects
for every client, including guests; they are not Google's billing records or a
guaranteed cost ceiling. Reloads and unexpected SDK behaviour can differ. Always
use authoritative Cloud quotas, billing records and budget alerts.

Applicable service terms depend on the billing account address, including EEA
terms. Reviewing documentation does not establish that every host-multiplayer
metadata transfer, use or retention purpose is permitted in every region. This
remains a release review item. No blanket legal approval is claimed.

Sources:

- https://developers.google.com/maps/documentation/javascript/overview
- https://developers.google.com/maps/documentation/javascript/streetview
- https://developers.google.com/maps/documentation/javascript/usage-and-billing
- https://developers.google.com/maps/documentation/javascript/policies
- https://developers.google.com/maps/documentation/javascript/content-security-policy
- https://developers.google.com/maps/billing-and-pricing/pricing
- https://developers.google.com/maps/api-security-best-practices
- https://cloud.google.com/maps-platform/terms/maps-service-terms
- https://cloud.google.com/terms/maps-platform/eea/maps-service-terms

## Location data

The distributed pack contains 1,136 independently sourced Natural Earth populated
place centres across 52 selected countries. `provenance.json` records the pinned
upstream revision, source URL, SHA-256, license and transformation. Reproduce it
with `python scripts/update_locations.py`. Natural Earth publishes its map data
as public domain; see https://www.naturalearthdata.com/about/terms-of-use/.
No separate GeoNames extract is distributed.

Sampling chooses a country uniformly, then city vs regional centre according to
ROAMVANE_URBAN_FRACTION (default 0.65) when that tier is available. Candidates do
not repeat until the pack is exhausted. This favours populated places and is
not uniform land-area or rural-road sampling. Live panorama coverage is not
precomputed. User imports must have their own appropriate license and attribution.

## tunnl.gg

The optional adapter follows https://tunnl.gg/docs and
https://tunnl.gg/stable-urls, using argument arrays, `output=json`, and the published
ED25519 host key with StrictHostKeyChecking=yes. Account-free random tunnels are
the default. Stable URLs require the provider's free account and a registered
public key. Provider limits and policies can change. No live tunnel or public
exposure is created by automated tests.
