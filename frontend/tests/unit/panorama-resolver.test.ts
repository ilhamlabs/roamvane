import { afterEach, expect, it } from "vitest";
import { GooglePanoramaResolver } from "@/shared/lib/maps/googleMapsAdapter";
import type { MovementMode } from "@/shared/types/game";

const previousGoogle = window.google;
afterEach(() => { window.google = previousGoogle; });

it.each<{ mode: MovementMode; links?: { pano?: string }[]; accepted: boolean }>([
  { mode: "MOVING", links: [{ pano: "next-road" }], accepted: true },
  { mode: "MOVING", links: [], accepted: false },
  { mode: "MOVING", accepted: false },
  { mode: "MOVING", links: [{ pano: "starting-pano" }], accepted: false },
  { mode: "MOVING", links: [{}], accepted: false },
  { mode: "NO_MOVE", links: [], accepted: true },
  { mode: "NMPZ", accepted: true },
])("accepts=$accepted for $mode with navigation links $links", async ({ mode, links, accepted }) => {
  const requests: { sources: string[] }[] = [];
  const data = {
    location: { pano: "starting-pano", latLng: { lat: () => 35.6, lng: () => 139.7 } },
    links,
  };
  window.google = { maps: {
    StreetViewService: class {
      getPanorama(request: { sources: string[] }, callback: (data: unknown, status: string) => void) {
        requests.push(request);
        callback(data, "OK");
      }
    },
  } };
  const result = await new GooglePanoramaResolver().resolve({ lat: 35.6, lng: 139.7 }, 5000, mode);
  expect(result).toEqual(accepted ? {
    panoId: "starting-pano", actualCoords: { lat: 35.6, lng: 139.7 }, heading: 0, pitch: 0,
  } : null);
  expect(requests[0]?.sources).toEqual(mode === "MOVING" ? ["google", "outdoor"] : ["outdoor"]);
});
