import { describe, expect, it } from "vitest";
import { storeOpen, serviceZoneInput, zoneClosure, type ServiceZone } from "@contracts/serviceZones";

const z: ServiceZone = { id: "test", name: "Centro", southWest: { lat: -3, lng: -80 }, northEast: { lat: -2, lng: -79 },
  opensAt: "07:00", closesAt: "17:00", enabled: true, weatherUntil: null, weatherReason: "" };
const location = { lat: -2.5, lng: -79.5 };
const at = (date: string) => new Date(date);
describe("cobertura de pedidos", () => {
  it("cierra a las 17:00 y abre al siguiente día a las 07:00 de Ecuador", () => {
    expect(zoneClosure([z], location, at("2026-12-16T21:59:00Z"))).toBeNull();
    expect(zoneClosure([z], location, at("2026-12-16T22:00:00Z"))?.name).toBe("Centro");
    expect(zoneClosure([z], location, at("2026-12-17T12:00:00Z"))).toBeNull();
  });
  it("respeta horario nocturno", () => {
    const night = { ...z, opensAt: "22:00", closesAt: "03:00" };
    expect(zoneClosure([night], location, at("2026-12-17T07:00:00Z"))).toBeNull();
    expect(zoneClosure([night], location, at("2026-12-17T08:00:00Z"))).not.toBeNull();
  });
  it("bloquea por clima hasta la hora exacta, incluso durante atención", () => {
    const weather = { ...z, weatherUntil: "2026-12-16T18:00:00Z", weatherReason: "Lluvia" };
    expect(zoneClosure([weather], location, at("2026-12-16T17:59:00Z"))?.message).toContain("temporalmente");
    expect(zoneClosure([weather], location, at("2026-12-16T18:00:00Z"))).toBeNull();
  });
  it("no afecta otros sectores ni zonas desactivadas; incluye el borde", () => {
    const closed = at("2026-12-17T03:00:00Z");
    expect(zoneClosure([z], { lat: -4, lng: -79 }, closed)).toBeNull();
    expect(zoneClosure([{ ...z, enabled: false }], location, closed)).toBeNull();
    expect(zoneClosure([z], z.southWest, closed)).not.toBeNull();
  });
  it("solapamiento: cualquier bloqueo prevalece", () => {
    expect(zoneClosure([{ ...z, closesAt: "07:00" }, z], location, at("2026-12-17T03:00:00Z"))).not.toBeNull();
  });
  it("rechaza rectángulos degenerados y cierres sin motivo", () => {
    expect(serviceZoneInput.safeParse({ ...z, northEast: z.southWest }).success).toBe(false);
    expect(serviceZoneInput.safeParse({ ...z, weatherUntil: "2026-12-16T18:00:00Z" }).success).toBe(false);
  });
});

it("limita sectores sin afectar cobertura al desactivar el último",()=>{
  const point={lat:0,lng:0};
  expect(zoneClosure([{...z,exclusive:true}],point)?.name).toBe("Fuera de cobertura");
  expect(zoneClosure([{...z,exclusive:true,enabled:false}],point)).toBeNull();
  expect(zoneClosure([{...z,exclusive:true}],location,at("2026-12-16T13:00:00Z"))).toBeNull();
});
it("turno nocturno, cierre exacto y pausa manual del comercio",()=>{
  const store={isOpen:"open",openHours:"Diario 18:00–02:00"};
  expect(storeOpen(store,at("2026-12-16T23:00:00Z"))).toBe(true);
  expect(storeOpen(store,at("2026-12-17T06:59:00Z"))).toBe(true);
  expect(storeOpen(store,at("2026-12-17T07:00:00Z"))).toBe(false);
  expect(storeOpen({...store,isOpen:"closed"},at("2026-12-17T06:59:00Z"))).toBe(false);
});
