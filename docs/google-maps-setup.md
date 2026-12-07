# Google Maps JavaScript API Setup Guide (BYOK)

Roamvane uses a **Bring Your Own Key (BYOK)** model. You do not need Places API, Geocoding API, Directions API, or Street View Static API—only **Maps JavaScript API**.

## Step-by-Step Setup

1. **Create a Google Cloud Project:** Visit the [Google Cloud Console](https://console.cloud.google.com/) and create a project (e.g., `roamvane-selfhosted`).
2. **Enable Billing:** Attach a billing account to the project. Google Maps Platform requires billing even to use monthly free usage caps (currently 10,000 Dynamic Maps loads/month and 5,000 Dynamic Street View loads/month). Set a budget alert in Google Cloud Billing!
3. **Enable Maps JavaScript API:** Navigate to *APIs & Services -> Library*, search for **Maps JavaScript API**, and click **Enable**.
4. **Create and Restrict an API Key:**
   - Go to *APIs & Services -> Credentials -> Create Credentials -> API key*.
   - Click **Edit API key**:
     - **Application restrictions -> Websites (HTTP referrers):**
       - `http://localhost:3000/*`
       - `http://127.0.0.1:3000/*`
       - `http://127.0.0.1:3001/*` (validation in the admin browser)
       - If using LAN multiplayer, add `http://<your-lan-ip>:3000/*`
       - If using `tunnl.gg` stable URLs, add `https://<your-subdomain>.tunnl.gg/*`
     - **API restrictions -> Restrict key:** Select **Maps JavaScript API** only.
5. **Enter the Key in Roamvane:** Open `http://127.0.0.1:3001`, complete the Setup Wizard, and run **Validate Key**.

## Common Validation Errors

- **InvalidKeyMapError:** Key is mistyped or deleted in Google Cloud.
- **ApiNotActivatedMapError:** Maps JavaScript API is not enabled on that project.
- **BillingNotEnabledMapError:** Billing account is missing or suspended.
- **RefererNotAllowedMapError:** Add the current browser origin (`http://localhost:3000/*` or tunnel URL) to the key's HTTP referrer allowlist.
- **OverQueryLimitMapError:** Daily/monthly quota cap reached in Google Cloud Console.
