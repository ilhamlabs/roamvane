# Troubleshooting

- **Setup wizard keeps appearing:** Ensure `data/roamvane.db` is writable and you saved your Google Maps API key (or enabled Demo Mode) on `http://127.0.0.1:3001`.
- **Admin UI returns 401/403:** Read the local admin credential stored in `data/admin.token` and enter it on `http://127.0.0.1:3001`. Ensure you are accessing `127.0.0.1:3001` or `localhost:3001`, not `:3000`.
- **Street View shows black screen or `RefererNotAllowedMapError`:** Add your exact browser origin (`http://localhost:3000/*`, LAN IP, or `https://<subdomain>.tunnl.gg/*`) to your API key's HTTP referrer restrictions in Google Cloud Console.
- **Guests cannot connect over LAN:** Enable LAN access on `http://127.0.0.1:3001`, restart the server, and allow TCP port `3000` in your OS firewall.
- **`tunnl.gg` fails to start:** Verify `ssh -V` works on your host, outbound TCP port 22 is allowed, and `proxy.tunnl.gg` host key verification succeeds.
