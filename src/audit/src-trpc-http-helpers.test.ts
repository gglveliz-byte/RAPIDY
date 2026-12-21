import { afterEach, describe, expect, it, vi } from "vitest";
import superjson from "superjson";
import { trpcCall, trpcMutate } from "@/hooks/useDeliveryData";

function successfulResponse(data: unknown): Response {
  return new Response(JSON.stringify({ result: { data: superjson.serialize(data) } }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("helpers HTTP tRPC de useDeliveryData", () => {
  it("trpcCall serializa input con superjson, usa GET y deserializa fechas", async () => {
    const expectedDate = new Date("2026-05-01T12:00:00.000Z");
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        successfulResponse({ ok: true, when: expectedDate }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const input = { id: 7, since: expectedDate };
    const result = await trpcCall<{ ok: boolean; when: Date }>("order.getById", input);

    expect(result).toEqual({ ok: true, when: expectedDate });
    expect(result.when).toBeInstanceOf(Date);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [urlArg, init] = fetchMock.mock.calls[0] as [RequestInfo | URL, RequestInit];
    expect(init.method).toBe("GET");
    expect(init.credentials).toBe("include");
    const url = new URL(String(urlArg), "http://localhost");
    expect(url.pathname).toBe("/api/trpc/order.getById");
    const serialized = JSON.parse(url.searchParams.get("input") ?? "null") as unknown;
    expect(superjson.deserialize(serialized as Parameters<typeof superjson.deserialize>[0])).toEqual(
      input,
    );
  });

  it("trpcMutate envía POST con body superjson y devuelve el resultado deserializado", async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        successfulResponse({ id: 9, status: "preparing", at: new Date("2026-01-01T00:00:00.000Z") }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const input = { id: 9, status: "preparing" };
    const result = await trpcMutate<{ id: number; status: string; at: Date }>(
      "order.updateStatus",
      input,
    );

    expect(result.status).toBe("preparing");
    expect(result.at).toBeInstanceOf(Date);
    const [urlArg, init] = fetchMock.mock.calls[0] as [RequestInfo | URL, RequestInit];
    expect(String(urlArg)).toBe("/api/trpc/order.updateStatus");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    const body = JSON.parse(String(init.body)) as Parameters<typeof superjson.deserialize>[0];
    expect(superjson.deserialize(body)).toEqual(input);
  });

  it("propaga mensaje y código de error tRPC en respuestas no OK", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            error: { json: { message: "El pedido ya fue tomado", code: "CONFLICT" } },
          }),
          { status: 409, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await expect(trpcMutate("driver.acceptOrder", { orderId: 1 })).rejects.toMatchObject({
      message: "El pedido ya fue tomado",
      code: "CONFLICT",
    });
  });

  it("reporta HTTP status si la respuesta de error no es JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("bad gateway", { status: 502 })),
    );

    await expect(trpcCall("product.list")).rejects.toThrow("HTTP 502");
  });
});
