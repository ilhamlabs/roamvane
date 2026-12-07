# ADR-0009: Bring Your Own Key (BYOK)

- **Status:** Accepted
- **Context:** Roamvane has no centralized SaaS backend or subscription model.
- **Decision:** Users configure their own Google Cloud project and Maps JavaScript API key via the local setup wizard, supported by local usage estimation and warning/cutoff controls.
- **Consequences:** Zero central costs or vendor lock-in; users remain responsible for their own Cloud Console billing and quotas.
