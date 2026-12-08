# Multiplayer Guide (LAN & Private Online)

## Local Network (LAN) Multiplayer

1. Open the local Administration UI at `http://127.0.0.1:3001`.
2. In **Settings -> Network**, explicitly enable **LAN Access** (binds gameplay listener `:3000` to `0.0.0.0` instead of `127.0.0.1`).
   Restart Roamvane after changing LAN access. In Docker, also publish gameplay as `3000:3000`; keep the admin publication on `127.0.0.1`.
3. Create a room on `:3000` and share the displayed **LAN Invitation URL** (which includes both room code and cryptographic invite token) or QR code.
4. Guests open the URL directly in any modern browser—no installation required.

### Firewall Troubleshooting

- **Windows:** Allow TCP port `3000` inbound on Private networks via Windows Defender Firewall (`New-NetFirewallRule -DisplayName "Roamvane Gameplay" -Direction Inbound -LocalPort 3000 -Protocol TCP -Action Allow`).
- **Linux (UFW):** `sudo ufw allow 3000/tcp`
- **macOS:** Allow incoming connections when prompted by the macOS Application Firewall for Python.

## Private Online Multiplayer

1. Create a room with **With friends**. If the lobby shows **Local only**, its localhost link works only on your computer. Choose **Open network settings** to open local administration at `http://127.0.0.1:3001/settings`.
2. Unlock administration with the credential in `data/admin.token` (Docker: `docker compose exec roamvane cat /app/data/admin.token`). Under **Multiplayer Networking & tunnl.gg**, choose **Start Public Tunnel (tunnl.gg)**. Opening a room does not start a public tunnel automatically.
3. Return to the lobby. Its invitation address refreshes automatically when the tunnel starts, reconnects, or stops. Copy the HTTPS invitation once **Online invite ready** appears.
4. Each player adds the tunnel origin (`https://<subdomain>.tunnl.gg/*`) to their Google Maps key's website referrer restrictions. The in-game key setup guide shows the correct address when opened through the invitation. Browser keys saved on localhost are separate from keys saved on the tunnel origin.
5. Friends open the invitation directly in their browser; they do not need to install Roamvane. Keep the host app running for the whole match. Free tunnels may show a provider confirmation page on the first visit.

You can also configure your own reverse proxy to `localhost:3000`; expose only gameplay and allow its exact hostname. Administration remains local. Random tunnl.gg addresses change when a tunnel is recreated, so update the Maps referrer for the new address.
