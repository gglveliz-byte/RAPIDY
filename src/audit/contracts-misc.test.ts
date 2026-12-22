import { describe, expect, it } from "vitest";
import { Errors } from "@contracts/errors";
import {
  COMPANY_DOMICILE,
  COMPANY_LEGAL_NAME,
  COMPANY_RUC,
  LEGAL_CONTACT_PHONE,
  LEGAL_CONTACT_PHONE_DISPLAY,
  LEGAL_CONTACT_TEL,
  LEGAL_CONTACT_WHATSAPP,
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

  it("los contactos legales usan solo la identidad corporativa y el teléfono institucional", () => {
    expect(COMPANY_LEGAL_NAME).toBe("NEUROIA S.A.S.");
    expect(COMPANY_RUC).toMatch(/^\d{13}$/);
    expect(COMPANY_DOMICILE).toContain("Quito");
    expect(LEGAL_CONTACT_PHONE).toBe("+593987865420");
    expect(LEGAL_CONTACT_PHONE_DISPLAY).toBe("+593 98 786 5420");
    expect(LEGAL_CONTACT_TEL).toBe("tel:+593987865420");
    expect(LEGAL_CONTACT_WHATSAPP).toBe("https://wa.me/593987865420");
  });
});
