import { z } from "zod";
import type { DriverStop, Point, RoadRoute } from "@contracts/driverRoute";

const coordinates = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const responseSchema = z.object({
  geometry: z.object({ type: z.literal("MultiLineString"), coordinates: z.array(z.array(coordinates).min(2).max(10000)).length(1) }),
  properties: z.object({ distance: z.number().finite().nonnegative(), time: z.number().finite().nonnegative() }),
});

async function geoapify(path: string, params: Record<string, string>, apiKey: string) {
  const url = new URL(path, "https://api.geoapify.com");
  url.search = new URLSearchParams({ ...params, apiKey }).toString();
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(6000) });
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined);
    return null;
  }
  const json: unknown = await res.json().catch(() => null);
  const body = z.object({ features: z.array(z.unknown()).max(1000) }).safeParse(json);
  return body.success ? body.data.features[0] : null;
}

async function calculate(stop: DriverStop, origin: Point, apiKey: string): Promise<RoadRoute | null> {
  let destination = stop.point;
  if (!destination) {
    if (!stop.address.trim()) return null;
    const data = await geoapify("/v1/geocode/search", {
      text: stop.address, limit: "1", bias: "proximity:" + origin[1] + "," + origin[0],
    }, apiKey);
    const match = z.object({
      geometry: z.object({ coordinates }),
      properties: z.object({ result_type: z.enum(["building", "amenity", "street"]), rank: z.object({ confidence: z.number().min(0.8) }) }),
    }).safeParse(data);
    if (!match.success) return null;
    const [lng, lat] = match.data.geometry.coordinates;
    destination = [lat, lng];
  }
  const data = await geoapify("/v1/routing", { waypoints: origin.join(",") + "|" + destination.join(","), mode: "drive" }, apiKey);
  const result = responseSchema.safeParse(data);
  if (!result.success) return null;
  const { geometry, properties } = result.data;
  return { path: geometry.coordinates[0].map(([x, y]) => [y, x]), meters: properties.distance, seconds: properties.time, destination };
}

const MAX_CACHED_ROUTES = 1000;
const recent = new Map<string, { expires: number; request: Promise<RoadRoute | null> }>();
export function driverRoadRoute(orderId: number, driverId: number, stop: DriverStop, origin: Point, viewerTracking = false) {
  const key = process.env.GEOAPIFY_API_KEY?.trim();
  if (!key) return null;
  const now = Date.now();
  for (const [id, entry] of recent) if (entry.expires <= now) recent.delete(id);
  const id = JSON.stringify([orderId, driverId, stop.id, stop.point, stop.address, viewerTracking ? "customer-tracking" : origin]);
  const previous = recent.get(id);
  if (previous) return previous.request;
  const request = calculate(stop, origin, key).catch(() => null);
  recent.set(id, { expires: now + 30000, request });
  if (recent.size > MAX_CACHED_ROUTES) {
    for (const [entryId, entry] of recent) {
      if (recent.size <= MAX_CACHED_ROUTES) break;
      if (entry.expires <= now || entryId !== id) recent.delete(entryId);
    }
  }
  return request;
}
