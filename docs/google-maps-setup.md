# Google Maps JavaScript API Setup Guide (BYOK)

Roamvane uses a **Bring Your Own Key (BYOK)** model. You do not need Places API, Geocoding API, Directions API, or Street View Static API—only **Maps JavaScript API**.

## Step-by-Step Setup

1. **Create a Google Cloud Project:** Visit the [Google Cloud Console](https://console.cloud.google.com/) and create a project (e.g., `roamvane-selfhosted`).
2. **Enable Billing:** Attach a billing account to the project. Maps and Street View usage is billed to this project. Check [Google’s current billing information](https://developers.google.com/maps/documentation/javascript/usage-and-billing) and configure quotas and billing alerts in Google Cloud Console.
3. **Enable Maps JavaScript API:** Navigate to *APIs & Services -> Library*, search for **Maps JavaScript API**, and click **Enable**.
4. **Create and Restrict an API Key:**
   - Go to *APIs & Services -> Credentials -> Create Credentials -> API key*.
   - Click **Edit API key**:
     - **Application restrictions -> Websites (HTTP referrers):**
       - For a published app, copy the exact referrer shown in Roamvane’s setup guide, such as `https://your-app.example/*`.
       - `http://localhost:3000/*`
       - `http://127.0.0.1:3000/*`
       - `http://127.0.0.1:3001/*` (validation in the admin browser)
       - If using LAN multiplayer, add `http://<your-lan-ip>:3000/*`
       - If using `tunnl.gg` stable URLs, add `https://<your-subdomain>.tunnl.gg/*`
     - **API restrictions -> Restrict key:** Select **Maps JavaScript API** only.
5. **Enter the Key in Roamvane:** Open the game, choose **Add your Maps key**, or open Settings. Paste the key and choose **Save key & continue**. **Test connection** checks Maps and Street View directly with Google. The key stays in this browser’s localStorage; it is never uploaded to Roamvane or Sovyn. Each player and browser supplies their own key. Use **Forget key** in Settings to remove it.

Docker deployments enable browser-only keys by default. Native public deployments
should set `ROAMVANE_BROWSER_KEYS_ONLY=true`. A native self-hosted installation can
still use the legacy local-admin wizard on port 3001 for a shared host-managed
key when browser-only mode is disabled; that key is stored on the host instead.

## Common Validation Errors

- **InvalidKeyMapError:** Key is mistyped or deleted in Google Cloud.
- **ApiNotActivatedMapError:** Maps JavaScript API is not enabled on that project.
- **BillingNotEnabledMapError:** Billing account is missing or suspended.
- **RefererNotAllowedMapError:** Add the current browser origin (`http://localhost:3000/*` or tunnel URL) to the key's HTTP referrer allowlist.
- **OverQueryLimitMapError:** Daily/monthly quota cap reached in Google Cloud Console.
