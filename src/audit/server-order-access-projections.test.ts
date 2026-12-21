import { describe, expect, it, vi } from "vitest";

vi.mock("../../server/lib/env", () => ({
  env: { appSecret: "audit-test-secret-with-more-than-32-chars-0001", databaseUrl: "", isProduction: false },
}));

import { getViewerName, safeCustomer, safeDriver } from "../../server/lib/order-access";
import type { TrpcContext } from "../../server/context";

const baseContext: TrpcContext = {
  req: new Request("http://127.0.0.1"),
  resHeaders: new Headers(),
};

describe("order-access: proyecciones y nombres de viewer", () => {
  it("resuelve nombres con fallback por rol", () => {
    expect(getViewerName({ ...baseContext, admin: { name: "Ada" } as TrpcContext["admin"] }, "admin")).toBe("Ada");
    expect(getViewerName(baseContext, "admin")).toBe("Administrador");

    const customerCtx = {
      ...baseContext,
      customer: { firstName: "Ana", lastName: "Pérez" } as TrpcContext["customer"],
    };
    expect(getViewerName(customerCtx, "customer")).toBe("Ana Pérez");
    expect(
      getViewerName(
        { ...baseContext, customer: { firstName: "Ana" } as TrpcContext["customer"] },
        "customer",
      ),
    ).toBe("Ana");
    expect(getViewerName(baseContext, "customer")).toBe("Cliente");

    expect(
      getViewerName({ ...baseContext, driver: { name: "Luis" } as TrpcContext["driver"] }, "driver"),
    ).toBe("Luis");
    expect(getViewerName(baseContext, "driver")).toBe("Repartidor");

    expect(
      getViewerName(
        { ...baseContext, merchant: { name: "Tienda X" } as TrpcContext["merchant"] },
        "merchant",
      ),
    ).toBe("Tienda X");
    expect(getViewerName(baseContext, "merchant")).toBe("Comercio");
  });

  it("safeCustomer no filtra tokens, hashes ni versiones de sesión", () => {
    const createdAt = new Date("2026-01-02T03:04:05.000Z");
    const row = {
      id: 7,
      firstName: "Ana",
      lastName: "Pérez",
      phone: "+593991234567",
      address: "Quito",
      createdAt,
      fcmToken: "token-secreto",
      passwordHash: "hash-secreto",
      sessionVersion: 4,
      deletedAt: null,
    };
    const projected = safeCustomer(row);
    expect(projected).toEqual({
      id: 7,
      firstName: "Ana",
      lastName: "Pérez",
      phone: "+593991234567",
      address: "Quito",
      createdAt,
    });
    expect(Object.keys(projected).sort()).toEqual(
      ["address", "createdAt", "firstName", "id", "lastName", "phone"].sort(),
    );
  });

  it("safeDriver normaliza campos opcionales a null y excluye extras", () => {
    const row = {
      id: 12,
      name: "Luis",
      phone: null,
      vehicle: "Moto",
      licensePlate: undefined,
      rating: "4.8",
      currentLat: "-0.18",
      currentLng: undefined,
      fcmToken: "token-secreto",
      passwordHash: "hash-secreto",
    };
    const projected = safeDriver({
      ...row,
      phone: null,
      vehicle: "Moto",
      licensePlate: undefined,
      rating: "4.8",
      currentLat: "-0.18",
      currentLng: undefined,
    });
    expect(projected).toEqual({
      id: 12,
      name: "Luis",
      phone: null,
      vehicle: "Moto",
      licensePlate: null,
      rating: "4.8",
      currentLat: "-0.18",
      currentLng: null,
    });
    expect(projected).not.toHaveProperty("fcmToken");
  });
});
