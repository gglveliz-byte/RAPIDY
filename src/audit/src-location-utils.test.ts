import { afterEach, describe, expect, it, vi } from "vitest";

async function freshLocationUtils(): Promise<typeof import("@/lib/locationUtils")> {
  vi.resetModules();
  return import("@/lib/locationUtils");
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("getAddressFromCoords", () => {
  it("devuelve display_name de Nominatim y consulta las coordenadas recibidas", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      jsonResponse({ display_name: "Av. Amazonas, Quito, Ecuador" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { getAddressFromCoords } = await freshLocationUtils();

    await expect(getAddressFromCoords(-0.1807, -78.4678)).resolves.toBe(
      "Av. Amazonas, Quito, Ecuador",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.pathname.endsWith("/reverse")).toBe(true);
    expect(url.searchParams.get("lat")).toBe("-0.1807");
    expect(url.searchParams.get("lon")).toBe("-78.4678");
    expect(url.searchParams.get("format")).toBe("json");
  });

  it("devuelve coordenadas formateadas si falta display_name", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ error: "sin resultado" })),
    );
    const { getAddressFromCoords } = await freshLocationUtils();

    await expect(getAddressFromCoords(-0.1807, -78.4678)).resolves.toBe(
      "-0.180700, -78.467800",
    );
  });

  it("degrada a coordenadas formateadas ante error de red o JSON inválido", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    const first = await freshLocationUtils();
    await expect(first.getAddressFromCoords(1, 2)).resolves.toBe("1.000000, 2.000000");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("no-json", { status: 200 })),
    );
    const second = await freshLocationUtils();
    await expect(second.getAddressFromCoords(3, 4)).resolves.toBe("3.000000, 4.000000");
  });
});
