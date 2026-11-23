import { describe, expect, it } from "vitest";
import { isOffRoute, nextStop } from "./driverRoute";

const order = { status: "driver_assigned", deliveryAddress: "0.1,-78.4", pickedUpCommerceIds: [] as number[] };
const items = [{ id: 3, commerceId: 20 }, { id: 1, commerceId: 10 }, { id: 2, commerceId: 10 }];
const shops = [20, 10].map(id => ({ id, name: "Local " + id, address: "Calle " + id, lat: "0", lng: "-78" }));

describe("parada activa", () => {
  it("sigue el orden de los ítems y omite los comercios recogidos", () => {
    expect(nextStop(order, items, shops)?.id).toBe("10");
    expect(nextStop({ ...order, pickedUpCommerceIds: [10] }, items, shops)?.id).toBe("20");
    expect(nextStop({ ...order, pickedUpCommerceIds: [10, 20] }, items, shops)?.point).toEqual([0.1, -78.4]);
  });
  it("cambia al cliente tras el retiro único y admite pedidos anteriores", () => {
    expect(nextStop(order, [items[0]], shops)?.point).toEqual([0, -78]);
    expect(nextStop({ ...order, status: "picked_up" }, items, shops)?.id).toBe("customer");
    expect(nextStop({ ...order, status: "delivered" }, items, shops)).toBeNull();
  });
  it("mide la distancia a la calle incluso entre vértices", () => {
    expect(isOffRoute([0.0007, 0.01], [[0, 0], [0, 0.02]])).toBe(false);
    expect(isOffRoute([0.0011, 0.01], [[0, 0], [0, 0.02]])).toBe(true);
  });
});
