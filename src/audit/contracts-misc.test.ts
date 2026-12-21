import { describe, expect, it } from "vitest";
import { Errors } from "@contracts/errors";
import {
  APP_DELETION_EMAIL,
  APP_DELETION_MAILTO,
  PARTNER_WITHDRAWAL_MAILTO,
  PRIVACY_MAILTO,
} from "@contracts/privacy-contacts";

describe("contratos auxiliares", () => {
  it("Errors construye errores de aplicación con status y tag estables", () => {
    expect(Errors.badRequest("dato inválido")).toEqual({
      tag: "app_error",
      status: 400,
      message: "dato inválido",
    });
    expect(Errors.unauthorized("sesión")).toMatchObject({ status: 401, tag: "app_error" });
    expect(Errors.forbidden("permiso")).toMatchObject({ status: 403, tag: "app_error" });
    expect(Errors.notFound("no existe")).toMatchObject({ status: 404, tag: "app_error" });
    expect(Errors.internal("fallo")).toMatchObject({ status: 500, tag: "app_error" });
  });

  it("los contactos de privacidad generan mailto coherentes y con asunto codificado", () => {
    expect(APP_DELETION_EMAIL).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
    expect(APP_DELETION_MAILTO).toBe(
      "mailto:" +
        APP_DELETION_EMAIL +
        "?subject=" +
        encodeURIComponent("RAPIDY – Eliminación de cuenta y datos"),
    );
    expect(PRIVACY_MAILTO).toBe("mailto:" + APP_DELETION_EMAIL);
    expect(PARTNER_WITHDRAWAL_MAILTO).toBe(
      PRIVACY_MAILTO +
        "?subject=" +
        encodeURIComponent("RAPIDY – Privacidad de postulaciones"),
    );
  });
});
