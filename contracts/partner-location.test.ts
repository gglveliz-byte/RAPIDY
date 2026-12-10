import { describe, expect, it } from "vitest";
import { readPartnerPoint } from "./partner-location";

describe("ubicación de locales RAPIDY", () => {
  it("lee el pin que pega la persona", () => {
    expect(readPartnerPoint("-2.15, -79.4")).toEqual({ lat: -2.15, lng: -79.4 });
    expect(readPartnerPoint("https://www.google.com/maps/search/?api=1&query=-2.15,-79.4")).toEqual({ lat: -2.15, lng: -79.4 });
  });
  it("prefiere un marcador de lugar al centro del mapa", () => {
    expect(readPartnerPoint("https://www.google.com/maps/place/Local/@-2,-79,16z/data=!3d-2.15!4d-79.4")).toEqual({ lat: -2.15, lng: -79.4 });
  });
  it("no resuelve enlaces abreviados ni interpreta coordenadas fuera de rango", () => {
    expect(readPartnerPoint("https://maps.app.goo.gl/demo")).toBeNull();
    expect(readPartnerPoint("https://example.invalid/maps/?q=-2,-79")).toBeNull();
    expect(readPartnerPoint("95,-79")).toBeNull();
  });
});
