import { describe, expect, it } from "vitest";
import { formatPhoneField, parsePhone } from "./phone";
describe("prefijos internacionales de RAPIDY", () => {
  it.each([
    ["0991234567", "+593991234567"], ["+593 0991234567", "+593991234567"],
    ["+34 612 345 678", "+34612345678"], ["0034 612 345 678", "+34612345678"],
    ["34612345678", "+34612345678"], ["+57 (300) 123-4567", "+573001234567"],
    ["0057 3001234567", "+573001234567"], ["573001234567", "+573001234567"],
  ])("conserva un solo prefijo para %s", (input, expected) => {
    expect(parsePhone(input)?.number).toBe(expected);
    expect(formatPhoneField(input, "EC", "+593")).toBe(expected);
  });
  it("usa el país seleccionado para un móvil nacional", () => {
    expect(formatPhoneField("3001234567", "CO", "+57")).toBe("+573001234567");
    expect(formatPhoneField("612345678", "ES", "+34")).toBe("+34612345678");
  });
  it.each(["+593 34612345678", "59334612345678", "+593 3001234567", "5933001234567", "3001234567", "612345678", "+593 34"])(
    "no interpreta %s como un destino válido sin corregir el país", input => {
      expect(parsePhone(input)).toBeUndefined();
    },
  );
});
