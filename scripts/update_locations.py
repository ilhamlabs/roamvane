"""Rebuild the small candidate pack from a pinned, public-domain Natural Earth source.

Run only when deliberately refreshing the distributed dataset; gameplay is offline
with respect to this source. No Google data is consulted.
"""

import hashlib
import json
import urllib.request
from pathlib import Path

REVISION = "ca96624a56bd078437bca8184e78163e5039ad19"
SOURCE = (
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/"
    f"{REVISION}/geojson/ne_10m_populated_places.geojson"
)
REGIONS = {
    "europe": "AT CH CZ DE DK ES FI FR GB GR HU IE IS IT NL NO PL PT SE",
    "asia": "AE ID IL IN JP KR MY PH SG TH TR TW",
    "north_america": "CA MX US",
    "south_america": "AR BR CL CO EC PE UY",
    "africa": "BW GH KE LS NG RW SN TN ZA",
    "oceania": "AU NZ",
}


def main() -> None:
    with urllib.request.urlopen(SOURCE, timeout=60) as response:
        raw = response.read()
    features = json.loads(raw)["features"]
    output = []
    for region, codes in REGIONS.items():
        for country in codes.split():
            pool = [f["properties"] for f in features if f["properties"]["ISO_A2"] == country]
            pool.sort(key=lambda p: (-p["POP_MAX"], p["NAME"]))
            urban = [p for p in pool if p["POP_MAX"] >= 100_000][:16]
            regional = [p for p in pool if 10_000 <= p["POP_MAX"] < 100_000][:16]
            for entry in urban + regional:
                output.append({
                    "lat": round(entry["LATITUDE"], 6),
                    "lng": round(entry["LONGITUDE"], 6),
                    "country_code": country, "region": region,
                    "urban_tier": "urban" if entry["POP_MAX"] >= 100_000 else "regional",
                    "label": entry["NAME"],
                })
    directory = Path(__file__).resolve().parents[1] / "backend/app/infrastructure/locations"
    (directory / "dataset.json").write_text(json.dumps(output, indent=2) + "\n", encoding="utf-8")
    provenance = {
        "source": SOURCE, "revision": REVISION,
        "source_sha256": hashlib.sha256(raw).hexdigest(),
        "license": "Public domain",
        "license_url": "https://www.naturalearthdata.com/about/terms-of-use/",
        "attribution": "Made with Natural Earth. Contributors: Tom Patterson, Nathaniel Vaughn Kelso and others.",
        "transformation": "Up to 16 largest cities and 16 regional centres per selected country; rounded to 6 decimals.",
        "candidate_count": len(output),
        "limitations": "Populated-place centres are biased toward towns. Coverage is resolved live; rural roads and uniform land sampling are not provided.",
    }
    (directory / "provenance.json").write_text(json.dumps(provenance, indent=2) + "\n", encoding="utf-8")
    print(f"Generated {len(output)} candidates from pinned Natural Earth data.")


if __name__ == "__main__":
    main()
