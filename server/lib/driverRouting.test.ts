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
  vi.stubEnv("GEOAPIFY_API_KEY", "   ");
  const never = vi.fn();
  vi.stubGlobal("fetch", never);
  expect(await driverRoadRoute(2, 1, stop, [0, 0])).toBeNull();
  expect(never).not.toHaveBeenCalled();
  vi.stubEnv("GEOAPIFY_API_KEY", "test");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 429 })));
  expect(await driverRoadRoute(2, 1, stop, [0, 0])).toBeNull();
});

it("separa la caché por origen y falla cerrado con respuestas no JSON", async () => {
  vi.stubEnv("GEOAPIFY_API_KEY", " test ");
  const payload = { features: [{
    geometry: { type: "MultiLineString", coordinates: [[[-78, -2], [-78.1, -1.5], [-78, -1]]] },
    properties: { time: 90, distance: 850 },
  }] };
  const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => Response.json(payload));
  vi.stubGlobal("fetch", fetch);
  const first = driverRoadRoute(3, 1, stop, [-2, -78]);
  const second = driverRoadRoute(3, 1, stop, [-2.1, -78.1]);
  expect(second).not.toBe(first);
  await expect(first).resolves.toMatchObject({ meters: 850 });
  await expect(second).resolves.toMatchObject({ meters: 850 });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls[0][1]).toMatchObject({ redirect: "error" });
  expect(fetch.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);

  vi.stubGlobal("fetch", vi.fn(async () => new Response("not json", { status: 200 })));
  expect(await driverRoadRoute(4, 1, stop, [-2, -78])).toBeNull();
});

it("limita recálculos del seguimiento cuando el conductor se mueve, sin compartir entre paradas", async () => {
  vi.stubEnv("GEOAPIFY_API_KEY", "test");
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 429 }));
  vi.stubGlobal("fetch", fetch);
  const first = driverRoadRoute(500, 1, stop, [-2, -78], true);
  expect(driverRoadRoute(500, 1, stop, [-2.1, -78.1], true)).toBe(first);
  expect(driverRoadRoute(500, 1, { ...stop, id: "customer" }, [-2.1, -78.1], true)).not.toBe(first);
  expect(await first).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(2);
});
