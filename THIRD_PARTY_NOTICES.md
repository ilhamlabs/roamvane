# Third-party notices and data attribution

Roamvane original code is MIT-licensed. Third-party software, data and services
retain their own licenses and terms.

## Distributed geographical data

Made with Natural Earth. Contributors include Tom Patterson, Nathaniel Vaughn
Kelso and others. Natural Earth's raster/vector map data is public domain:
https://www.naturalearthdata.com/about/terms-of-use/

The built-in candidate pack is derived solely from the pinned Natural Earth
1:10m populated-places GeoJSON in the upstream natural-earth-vector repository:
https://github.com/nvkelso/natural-earth-vector

Exact source revision, URL, checksum and transformation are recorded in
`backend/app/infrastructure/locations/provenance.json`. The regeneration script
is `scripts/update_locations.py`. No GeoNames extract, Google imagery or Google
coverage database is distributed.

## External services

Google Maps JavaScript API and Street View remain proprietary Google services,
subject to applicable Google Maps Platform terms, billing and attribution rules:
https://cloud.google.com/maps-platform/terms/
https://cloud.google.com/terms/maps-platform/eea/maps-service-terms

Optional tunnl.gg sessions are subject to that provider's terms and limits:
https://tunnl.gg/docs

## Software dependencies

FastAPI, Starlette, Uvicorn, Pydantic, aiosqlite, React, Vite, Tailwind, Zustand,
Zod, Lucide and other dependencies retain their respective licenses. The exact
installed dependency versions are recorded in Python runtime/development lockfiles
and frontend/package-lock.json. Review the license files shipped with each package
when redistributing binaries or images. MIT licensing does not extend to Google's
SDK, imagery or platform content.
