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
  exclusive: z.boolean().optional(),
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
  let insideExclusive=false;
  for (const z of zones) {
    if (!z.enabled || point.lat < z.southWest.lat || point.lat > z.northEast.lat ||
      point.lng < z.southWest.lng || point.lng > z.northEast.lng) continue;
    if (z.exclusive) insideExclusive=true;
    if (z.weatherUntil && Date.parse(z.weatherUntil) > now.getTime()) {
      return { name: z.name, message: "Las entregas están suspendidas temporalmente en este sector." };
    }
    const open = z.opensAt === z.closesAt || (z.opensAt < z.closesAt
      ? time >= z.opensAt && time < z.closesAt
      : time >= z.opensAt || time < z.closesAt);
    if (!open) return { name: z.name, message: `Este sector atiende de ${z.opensAt} a ${z.closesAt} (hora Ecuador continental).` };
  }
  if (!insideExclusive && zones.some(z=>z.enabled && z.exclusive)) {
    return { name:"Fuera de cobertura", message:"Esta dirección está fuera de los sectores de entrega habilitados." };
  }
  return null;
}

export function dailyHours(hours?: string|null) {
  const match=/^Diario ((?:[01]\d|2[0-3]):[0-5]\d)–((?:[01]\d|2[0-3]):[0-5]\d)$/.exec(hours??"");
  return match ? {start:match[1],end:match[2]} : null;
}
export function storeOpen(store:{isOpen?:string|null;openHours?:string|null},now=new Date()) {
  if(store.isOpen!=="open") return false;
  const hours=dailyHours(store.openHours);
  if(!hours) return true;
  const {start,end}=hours;
  const time=clock.format(now);
  return start===end || (start<end ? time>=start && time<end : time>=start || time<end);
}
