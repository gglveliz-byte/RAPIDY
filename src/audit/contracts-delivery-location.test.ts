import { describe, expect, it } from "vitest";
import { deliveryLocationSchema } from "@contracts/deliveryLocation";

describe("deliveryLocationSchema", () => {
  it("acepta coordenadas válidas en los límites permitidos", () => {
    expect(deliveryLocationSchema.parse({ lat: -90, lng: 180 })).toEqual({ lat: -90, lng: 180 });
    expect(deliveryLocationSchema.parse({ lat: 90, lng: -180 })).toEqual({ lat: 90, lng: -180 });
    expect(deliveryLocationSchema.parse({ lat: -0.1807, lng: -78.4678 })).toEqual({
      lat: -0.1807,
      lng: -78.4678,
    });
  });

  it("rechaza coordenadas fuera de rango", () => {
    expect(deliveryLocationSchema.safeParse({ lat: 90.0001, lng: 0 }).success).toBe(false);
    expect(deliveryLocationSchema.safeParse({ lat: -90.0001, lng: 0 }).success).toBe(false);
    expect(deliveryLocationSchema.safeParse({ lat: 0, lng: 180.0001 }).success).toBe(false);
    expect(deliveryLocationSchema.safeParse({ lat: 0, lng: -180.0001 }).success).toBe(false);
  });

  it("rechaza tipos incorrectos y propiedades extra por ser strict", () => {
    expect(deliveryLocationSchema.safeParse({ lat: "0", lng: 0 }).success).toBe(false);
    expect(deliveryLocationSchema.safeParse({ lat: 0, lng: null }).success).toBe(false);
    expect(deliveryLocationSchema.safeParse({ lat: 0, lng: 0, extra: true }).success).toBe(false);
    expect(deliveryLocationSchema.safeParse(null).success).toBe(false);
  });
});
