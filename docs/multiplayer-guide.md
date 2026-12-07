# Multiplayer Guide (LAN & Private Online)

## Local Network (LAN) Multiplayer

1. Open the local Administration UI at `http://127.0.0.1:3001`.
2. In **Settings -> Network**, explicitly enable **LAN Access** (binds gameplay listener `:3000` to `0.0.0.0` instead of `127.0.0.1`).
3. Create a room on `:3000` and share the displayed **LAN Invitation URL** (which includes both room code and cryptographic invite token) or QR code.
4. Guests open the URL directly in any modern browser—no installation required.

### Firewall Troubleshooting

- **Windows:** Allow TCP port `3000` inbound on Private networks via Windows Defender Firewall (`New-NetFirewallRule -DisplayName "Roamvane Gameplay" -Direction Inbound -LocalPort 3000 -Protocol TCP -Action Allow`).
- **Linux (UFW):** `sudo ufw allow 3000/tcp`
- **macOS:** Allow incoming connections when prompted by the macOS Application Firewall for Python.

## Private Online Multiplayer

1. On `http://127.0.0.1:3001`, start a `tunnl.gg` tunnel (or point your own reverse proxy to `localhost:3000`).
2. Add the public HTTPS URL (`https://<subdomain>.tunnl.gg/*`) to your Google Maps API key's HTTP referrer restrictions.
3. Share the generated HTTPS room invitation link with friends.
