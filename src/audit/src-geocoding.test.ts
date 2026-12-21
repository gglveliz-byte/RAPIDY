import { afterEach, describe, expect, it, vi } from "vitest";

type GeocodeModule = typeof import("@/lib/geocoding");
type FetchMock = ReturnType<
  typeof vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>
>;

async function freshGeocoding(): Promise<GeocodeModule> {
  vi.resetModules();
  return import("@/lib/geocoding");
}

function responseJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function fetchUrl(input: RequestInfo | URL | undefined): URL {
  if (!input) throw new Error("fetch fue llamado sin URL");
  const raw = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  return new URL(raw, "https://rapidy.test");
}

function stubFetch(
  handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
): FetchMock {
  const mock = vi.fn(handler);
  vi.stubGlobal("fetch", mock);
  return mock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("geocoding.ts", () => {
  it("ignora direcciones cortas, señales abortadas y coordenadas inválidas sin tocar la red", async () => {
    const fetchMock = stubFetch(async () => responseJson([]));
    const { geocodeAddress, reverseGeocode } = await freshGeocoding();

    await expect(geocodeAddress("ab")).resolves.toBeNull();
    await expect(geocodeAddress("Av. Amazonas", { signal: AbortSignal.abort() })).resolves.toBeNull();
    await expect(reverseGeocode(91, 0)).resolves.toBe("91.000000, 0.000000");
    await expect(reverseGeocode(0, 0, { signal: AbortSignal.abort() })).resolves.toBe("");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("geocodifica, normaliza espacios/mayúsculas y sirve copias desde caché", async () => {
    const fetchMock = stubFetch(async () =>
      responseJson([{ lat: "-0.1807", lon: "-78.4678", display_name: "Quito" }]),
    );
    const { geocodeAddress } = await freshGeocoding();

    const first = await geocodeAddress("  Av.   Amazonas 123  ");
    expect(first).toEqual({ lat: -0.1807, lng: -78.4678 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = fetchUrl(fetchMock.mock.calls[0]?.[0]);
    expect(url.pathname.endsWith("/search")).toBe(true);
    expect(url.searchParams.get("q")).toBe("Av. Amazonas 123");
    expect(url.searchParams.get("limit")).toBe("1");

    expect(first).toEqual({ lat: -0.1807, lng: -78.4678 });
    const second = await geocodeAddress("AV. AMAZONAS 123");
    expect(second).toEqual({ lat: -0.1807, lng: -78.4678 });
    if (second) second.lat = 99;
    const third = await geocodeAddress("AV. AMAZONAS 123");
    expect(third).toEqual({ lat: -0.1807, lng: -78.4678 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("devuelve null si el proveedor responde error HTTP", async () => {
    const fetchMock = stubFetch(async () => new Response("gateway error", { status: 503 }));
    const { geocodeAddress } = await freshGeocoding();

    await expect(geocodeAddress("Av. Amazonas 123")).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("devuelve null si la respuesta no tiene coordenadas finitas", async () => {
    stubFetch(async () => responseJson([{ lat: "no-numero", lon: "-78.4" }]));
    const { geocodeAddress } = await freshGeocoding();

    await expect(geocodeAddress("Av. Amazonas 123")).resolves.toBeNull();
  });

  it("reverseGeocode usa display_name, cachea y degrada a coordenadas", async () => {
    const fetchMock = stubFetch(async () =>
      responseJson({ display_name: "  Quito, Pichincha, Ecuador  " }),
    );
    const { reverseGeocode } = await freshGeocoding();

    await expect(reverseGeocode(-0.1807, -78.4678)).resolves.toBe(
      "Quito, Pichincha, Ecuador",
    );
    await expect(reverseGeocode(-0.180701, -78.467801)).resolves.toBe(
      "Quito, Pichincha, Ecuador",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = fetchUrl(fetchMock.mock.calls[0]?.[0]);
    expect(url.pathname.endsWith("/reverse")).toBe(true);
    expect(url.searchParams.get("lat")).toBe("-0.1807");
    expect(url.searchParams.get("lon")).toBe("-78.4678");
  });

  it("reverseGeocode degrada a coordenadas ante fallo de red", async () => {
    stubFetch(async () => {
      throw new Error("offline");
    });
    const { reverseGeocode } = await freshGeocoding();

    await expect(reverseGeocode(-0.1807, -78.4678)).resolves.toBe(
      "-0.180700, -78.467800",
    );
  });

  it("aborta la petición al superar timeoutMs y devuelve null", async () => {
    let seenSignal: AbortSignal | undefined;
    const fetchMock = stubFetch(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          seenSignal = init?.signal ?? undefined;
          if (!seenSignal) {
            reject(new Error("fetch sin AbortSignal"));
            return;
          }
          if (seenSignal.aborted) {
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
            return;
          }
          seenSignal.addEventListener(
            "abort",
            () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
            { once: true },
          );
        }),
    );
    const { geocodeAddress } = await freshGeocoding();

    await expect(geocodeAddress("Av. Amazonas 123", { timeoutMs: 10 })).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(seenSignal?.aborted).toBe(true);
  });
});
