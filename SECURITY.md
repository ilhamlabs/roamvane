# Security Policy

## Supported Versions

Security updates are applied to the latest `main` branch and current release tag.

## Reporting a Vulnerability

Please **do not** open public GitHub issues for security vulnerabilities. Instead, report them privately via GitHub Security Advisories (or directly to the project maintainers) with:

- A description of the vulnerability and affected component.
- Steps to reproduce or a minimal proof of concept.
- Potential impact (for example, admin listener exposure, command injection, or WebSocket authorization bypass).

## Security Architecture Notes

- **Dual-Listener Isolation:** Gameplay runs on port `3000`; local administration runs on `127.0.0.1:3001` and requires an installation-generated admin token.
- **Google Maps Browser Key:** Because Roamvane uses the browser-side Maps JavaScript API, the API key is delivered to authorized gameplay browsers. Users must apply HTTP referrer and API restrictions in Google Cloud Console.
- **Client-Side Movement Restrictions:** Movement rules (No Move / NMPZ) are enforced via Maps JavaScript SDK options and event guards, which a modified browser client can bypass; Roamvane does not claim tamper-proof client integrity.
