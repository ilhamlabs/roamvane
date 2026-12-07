# ADR-0008: Browser-Direct Street View Rendering

- **Status:** Accepted
- **Context:** Proxying Google Street View imagery through a backend violates Google Maps Platform terms and adds unnecessary bandwidth/cost.
- **Decision:** Render Dynamic Maps and Dynamic Street View directly in each player's browser using the official Google Maps JavaScript SDK, with the host browser resolving candidates via `StreetViewService`.
- **Consequences:** Compliant, responsive 360° rendering; requires browser-facing API key with HTTP referrer restrictions.
