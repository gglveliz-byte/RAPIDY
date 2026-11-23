import { afterEach, expect, it, vi } from "vitest";
import { driverRoadRoute } from "./driverRouting";
import type { DriverStop } from "@contracts/driverRoute";

const stop: DriverStop = { id: "9", title: "Local", address: "Calle 3", point: [-1, -78] };
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("usa la geometría por calles y comparte consultas simultáneas del tramo", async () => {
  vi.stubEnv("GEOAPIFY_API_KEY", "test");
  const fetch = vi.fn().mockResolvedValue(Response.json({ features: [{
    geometry: { type: "MultiLineString", coordinates: [[[-78, -2], [-78.1, -1.5], [-78, -1]]] },
    properties: { time: 90, distance: 850 },
  }] }));
  vi.stubGlobal("fetch", fetch);
  const route = driverRoadRoute(1, 1, stop, [-2, -78]);
  expect(driverRoadRoute(1, 1, stop, [-2, -78])).toBe(route);
  expect(await route).toMatchObject({ path: [[-2, -78], [-1.5, -78.1], [-1, -78]], meters: 850, seconds: 90 });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("mantiene el destino utilizable sin clave o al agotarse la cuota", async () => {
  vi.stubEnv("GEOAPIFY_API_KEY", "");
  expect(await driverRoadRoute(2, 1, stop, [0, 0])).toBeNull();
  vi.stubEnv("GEOAPIFY_API_KEY", "test");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 429 })));
  expect(await driverRoadRoute(2, 1, stop, [0, 0])).toBeNull();
});
