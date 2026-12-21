import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appSettings, commerces, orders, products } from "@db/schema";
import type { TrpcContext } from "./context";
import { getDb } from "./queries/connection";
import { orderRouter } from "./order-router";

vi.mock("./queries/connection", () => ({ getDb: vi.fn() }));
vi.mock("./events", () => ({ emit: vi.fn() }));

const point = { lat: -0.25, lng: -78.54 };
const items = [{ productId: 23, quantity: 2 }];
const orderInput = {
  items,
  deliveryAddress: "Entrega simulada #1",
  customerPhone: "+593987654321",
  paymentMethod: "cash" as const,
  idempotencyKey: "test-quote-key",
};

function setup(
  mode: "fixed" | "road_km",
  customerId = 901,
  restriction = false,
  overrides: { product?: Record<string, unknown>; commerce?: Record<string, unknown>; deliveryFee?: string } = {},
) {
  const fixture = new Map<unknown, unknown[]>([
    [products, [{ id: 23, commerceId: 13, name: "Prueba", unitType: "unit", isAvailable: "yes", adminPaused: false, price: "6", ...overrides.product }]],
    [commerces, [{ id: 13, name: "Comercio ficticio", status: "active", isOpen: "open", lat: "-0.20", lng: "-78.50", commissionRate: "10.00", minOrder: "0.00", ...overrides.commerce }]],
    [appSettings, [
      { key: "delivery_fee", value: overrides.deliveryFee ?? "2.50" },
      { key: "delivery_pricing_mode", value: mode },
      { key: "delivery_rate_per_km", value: "1.50" },
      ...(restriction ? [{key:"service-zone:fixture", value:JSON.stringify({
        name: "Sector de prueba", enabled: true, opensAt:"07:00", closesAt:"17:00",
        southWest:{lat:-1,lng:-79}, northEast:{lat:1,lng:-78},
        weatherUntil:"2099-01-01T00:00:00.000Z", weatherReason:"Prueba",
      })}] : []),
    ]],
    [orders, []],
  ]);
  const transaction = vi.fn();
  vi.mocked(getDb).mockReturnValue({
    select: () => ({
      from: (table: unknown) => ({
        where: () => Object.assign(Promise.resolve(fixture.get(table) ?? []), { limit: async () => fixture.get(table) ?? [] }),
      }),
    }),
    transaction,
  } as unknown as ReturnType<typeof getDb>);
  const caller = orderRouter.createCaller({
    customer: { id: customerId } as TrpcContext["customer"],
    req: new Request("http://localhost"),
    resHeaders: new Headers(),
  });
  return { caller, transaction };
}

beforeEach(() => vi.stubEnv("GOOGLE_ROUTES_API_KEY", "dummy"));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("customer road fee via order procedures", () => {
  it("leaves fixed quotes unchanged and charges nothing before a road pin exists", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const fixed = setup("fixed");
    await expect(fixed.caller.quote({ items })).resolves.toMatchObject({
      subtotal: 12, deliveryFee: 2.5, total: 14.5, requiresDeliveryLocation: false,
    });
    const road = setup("road_km");
    await expect(road.caller.quote({ items })).resolves.toMatchObject({
      subtotal: 12, deliveryFee: null, total: null, requiresDeliveryLocation: true,
    });
    await expect(road.caller.create(orderInput)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(fetch).not.toHaveBeenCalled();
    expect(road.transaction).not.toHaveBeenCalled();
  });

  it("enforces active zones even on fixed price and before the route provider", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const fixed = setup("fixed", 904, true);
    await expect(fixed.caller.quote({ items })).resolves.toMatchObject({
      requiresDeliveryLocation: true,
    });
    await expect(fixed.caller.create(orderInput)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(fixed.caller.create({ ...orderInput, deliveryLocation: point })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(fixed.transaction).not.toHaveBeenCalled();
    const road = setup("road_km", 905, true);
    await expect(road.caller.quote({ items, deliveryLocation: point })).resolves.toMatchObject({
      zoneError: expect.stringContaining("suspendidas"),
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("returns authoritative price and rejects a stale or tampered checkout before writes", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ routes: [{ distanceMeters: 3250 }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ routes: [{ distanceMeters: 4500 }] })));
    vi.stubGlobal("fetch", fetch);
    const { caller, transaction } = setup("road_km", 902);
    await expect(caller.quote({ items, deliveryLocation: point })).resolves.toMatchObject({
      roadMeters: 3250, deliveryFee: 4.88, total: 16.88,
    });
    await expect(caller.create({ ...orderInput, deliveryLocation: point, expectedTotal: 16.88 }))
      .rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(transaction).not.toHaveBeenCalled();
  });

  it("rechaza productos pausados por admin, comisiones inválidas y envío cero", async () => {
    const paused = setup("fixed", 906, false, { product: { adminPaused: true } });
    await expect(paused.caller.quote({ items })).resolves.toMatchObject({
      issues: expect.arrayContaining([expect.stringContaining("agotado")]),
    });
    await expect(paused.caller.create(orderInput)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(paused.transaction).not.toHaveBeenCalled();

    const badRate = setup("fixed", 907, false, { commerce: { commissionRate: "150" } });
    await expect(badRate.caller.quote({ items })).resolves.toMatchObject({
      issues: expect.arrayContaining([expect.stringContaining("comisión")]),
    });
    await expect(badRate.caller.create(orderInput)).rejects.toMatchObject({ code: "BAD_REQUEST" });

    const zeroFee = setup("fixed", 908, false, { deliveryFee: "0" });
    await expect(zeroFee.caller.quote({ items })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });
});
