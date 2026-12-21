import { describe, expect, it } from "vitest";
import {
  ROLE_STORAGE_KEYS,
  roleForPath,
  safeParse,
} from "@/hooks/useSessionSync";

describe("useSessionSync: utilidades puras", () => {
  it("mapea cada ruta al rol correcto y separa la vitrina /commerce/:id", () => {
    expect(roleForPath("/commerce")).toBe("merchant");
    expect(roleForPath("/commerce/orders")).toBe("merchant");
    expect(roleForPath("/commerce/products")).toBe("merchant");
    expect(roleForPath("/commerce/stats")).toBe("merchant");
    expect(roleForPath("/commerce/profile")).toBe("merchant");
    expect(roleForPath("/commerce/123")).toBe("customer");
    expect(roleForPath("/commerce/abc")).toBeNull();

    expect(roleForPath("/admin")).toBe("admin");
    expect(roleForPath("/admin/orders")).toBe("admin");
    expect(roleForPath("/driver")).toBe("driver");
    expect(roleForPath("/driver/order/5")).toBe("driver");

    // Rutas públicas: un 401 no debe atribuirse a un rol ni cerrar sesiones ajenas.
    expect(roleForPath("/login")).toBeNull();
    expect(roleForPath("/customer-login")).toBeNull();
    expect(roleForPath("/register")).toBeNull();
    expect(roleForPath("/socios")).toBeNull();
    expect(roleForPath("/")).toBeNull();
    expect(roleForPath("/legal")).toBeNull();
    expect(roleForPath("/politica-de-privacidad")).toBeNull();
    expect(roleForPath("/descargar")).toBeNull();

    expect(roleForPath("/home")).toBe("customer");
    expect(roleForPath("/order/5")).toBe("customer");
  });

  it("safeParse devuelve null para datos ausentes o JSON inválido", () => {
    expect(safeParse(null)).toBeNull();
    expect(safeParse("")).toBeNull();
    expect(safeParse("{incompleto")).toBeNull();
    expect(safeParse("no-json")).toBeNull();
    expect(safeParse<{ a: number }>('{"a":1}')).toEqual({ a: 1 });
    expect(safeParse<number>("0")).toBe(0);
  });

  it("cada rol usa una clave de almacenamiento distinta", () => {
    const keys = Object.values(ROLE_STORAGE_KEYS);
    expect(new Set(keys).size).toBe(4);
    expect(ROLE_STORAGE_KEYS).toEqual({
      customer: "customer_session",
      merchant: "merchant_user",
      driver: "driver_user",
      admin: "admin_user",
    });
  });
});
