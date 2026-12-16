import { z } from "zod";

export const deliveryPointSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
});
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const serviceZoneInput = z.object({
  name: z.string().trim().min(2).max(80),
  southWest: deliveryPointSchema,
  northEast: deliveryPointSchema,
  opensAt: time,
  closesAt: time,
  enabled: z.boolean(),
  weatherUntil: z.string().datetime().nullable(),
  weatherReason: z.string().trim().max(160),
}).refine(z => z.southWest.lat < z.northEast.lat && z.southWest.lng < z.northEast.lng, {
  message: "Marca dos esquinas distintas en el mapa.",
}).refine(z => !z.weatherUntil || z.weatherReason.length > 0, {
  message: "Indica el motivo del cierre temporal.",
});
export type DeliveryPoint = z.infer<typeof deliveryPointSchema>;
export type ServiceZone = z.infer<typeof serviceZoneInput> & { id: string };

const clock = new Intl.DateTimeFormat("en-GB", {
  hourCycle: "h23", hour: "2-digit", minute: "2-digit", timeZone: "America/Guayaquil",
});

export function zoneClosure(zones: ServiceZone[], point: DeliveryPoint, now = new Date()) {
  const time = clock.format(now);
  for (const z of zones) {
    if (!z.enabled || point.lat < z.southWest.lat || point.lat > z.northEast.lat ||
      point.lng < z.southWest.lng || point.lng > z.northEast.lng) continue;
    if (z.weatherUntil && Date.parse(z.weatherUntil) > now.getTime()) {
      return { name: z.name, message: "Las entregas están suspendidas temporalmente en este sector." };
    }
    const open = z.opensAt === z.closesAt || (z.opensAt < z.closesAt
      ? time >= z.opensAt && time < z.closesAt
      : time >= z.opensAt || time < z.closesAt);
    if (!open) return { name: z.name, message: `Este sector atiende de ${z.opensAt} a ${z.closesAt} (hora Ecuador continental).` };
  }
  return null;
}
