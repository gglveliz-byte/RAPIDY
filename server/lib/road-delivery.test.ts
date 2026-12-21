import { afterEach, describe, expect, it, vi } from "vitest";
import { configuredPickup, priceByRoadDistance, routeMeters } from "./road-delivery";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const a = { lat: -0.22, lng: -78.51 };
const b = { lat: -0.23, lng: -78.52 };
const c = { lat: -0.24, lng: -78.53 };

describe("road delivery pricing", () => {
  it("rounds the resulting USD fee once and rejects unset pickup coordinates", () => {
    expect(priceByRoadDistance(2675, 1.25)).toBe(3.34);
    expect(priceByRoadDistance(1001, 0.99)).toBe(0.99);
    expect(configuredPickup(null, "-78.51")).toBeNull();
    expect(configuredPickup("", "-78.51")).toBeNull();
    expect(configuredPickup("-120", "-78.51")).toBeNull();
    expect(configuredPickup("-0.22", "-78.51")).toEqual(a);
  });

  it("requests road distance through the fixed pickup sequence", async () => {
    vi.stubEnv("GOOGLE_ROUTES_API_KEY", "fake");
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ routes: [{ distanceMeters: 2675 }] })));
    vi.stubGlobal("fetch", fetch);
    await expect(routeMeters([a, b], c, 1)).resolves.toBe(2675);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://routes.googleapis.com/directions/v2:computeRoutes");
    expect(init.headers).toMatchObject({ "X-Goog-FieldMask": "routes.distanceMeters" });
    expect(JSON.parse(init.body as string)).toMatchObject({
      travelMode: "DRIVE",
      origin: { location: { latLng: { latitude: a.lat, longitude: a.lng } } },
      intermediates: [{ location: { latLng: { latitude: b.lat, longitude: b.lng } } }],
      destination: { location: { latLng: { latitude: c.lat, longitude: c.lng } } },
    });
  });

  it("does not invent a route when the API is off, fails, or returns no route", async () => {
    vi.stubEnv("GOOGLE_ROUTES_API_KEY", "");
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response("", { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ routes: [] })));
    vi.stubGlobal("fetch", fetch);
    await expect(routeMeters([a], b, 2)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(fetch).not.toHaveBeenCalled();
    vi.stubEnv("GOOGLE_ROUTES_API_KEY", "fake");
    await expect(routeMeters([a], b, 2)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    await expect(routeMeters([a], b, 2)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("bounds provider calls per customer", async () => {
    vi.stubEnv("GOOGLE_ROUTES_API_KEY", "fake");
    const fetch = vi.fn(async () => new Response(JSON.stringify({ routes: [{ distanceMeters: 1 }] })));
    vi.stubGlobal("fetch", fetch);
    for (let i = 0; i < 12; ++i) await routeMeters([a], b, 3);
    await expect(routeMeters([a], b, 3)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(fetch).toHaveBeenCalledTimes(12);
  });

  it("rejects invalid locations and malformed provider responses without leaking details", async () => {
    vi.stubEnv("GOOGLE_ROUTES_API_KEY", "fake");
    const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      new Response(JSON.stringify({ routes: [{ distanceMeters: 2675 }] })));
    vi.stubGlobal("fetch", fetch);
    await expect(routeMeters([{ lat: 91, lng: 0 }], b, 4)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(routeMeters([a], { lat: 0, lng: 181 }, 4)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(routeMeters(Array.from({ length: 27 }, () => a), b, 4)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(fetch).not.toHaveBeenCalled();

    vi.stubGlobal("fetch", vi.fn(async () => new Response("not json", { status: 200 })));
    await expect(routeMeters([a], b, 5)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    await expect(routeMeters([a], b, 5)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("uses a bounded timeout, disables redirects and sends the API key only in the request header", async () => {
    vi.stubEnv("GOOGLE_ROUTES_API_KEY", "fake");
    const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      new Response(JSON.stringify({ routes: [{ distanceMeters: 10 }] })));
    vi.stubGlobal("fetch", fetch);
    await expect(routeMeters([a], b, 6)).resolves.toBe(10);
    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).not.toContain("fake");
    expect(init).toMatchObject({ redirect: "error" });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(init?.headers).toMatchObject({ "X-Goog-Api-Key": "fake" });
  });
});
