import { TRPCError } from "@trpc/server";
import { deliveryLocationSchema, type DeliveryLocation } from "@contracts/deliveryLocation";

const ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes";

export function configuredPickup(lat: string | null, lng: string | null) {
  if (lat === null || lng === null || !lat.trim() || !lng.trim()) return null;
  const parsed = deliveryLocationSchema.safeParse({ lat: Number(lat), lng: Number(lng) });
  return parsed.success ? parsed.data : null;
}

const attempts = new Map<number, { start: number; count: number }>();
function limit(customerId: number) {
  const now = Date.now();
  for (const [id, window] of attempts) {
    if (now - window.start >= 60_000) attempts.delete(id);
  }
  const window = attempts.get(customerId);
  if ((window?.count ?? 0) >= 12 || (!window && attempts.size >= 2000)) {
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Demasiadas cotizaciones recientes. Intenta en un minuto." });
  }
  attempts.set(customerId, { start: window?.start ?? now, count: (window?.count ?? 0) + 1 });
}

export async function routeMeters(pickups: DeliveryLocation[], destination: DeliveryLocation, customerId: number) {
  const apiKey = process.env.GOOGLE_ROUTES_API_KEY?.trim();
  if (!apiKey) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "El cálculo de rutas no está configurado." });
  if (!pickups.length || pickups.length > 26) throw new TRPCError({ code: "BAD_REQUEST", message: "No podemos cotizar esta cantidad de paradas." });
  limit(customerId);
  const waypoint = ({ lat, lng }: DeliveryLocation) => ({ location: { latLng: { latitude: lat, longitude: lng } } });
  try {
    const response = await fetch(ROUTES_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "routes.distanceMeters" },
      body: JSON.stringify({
        origin: waypoint(pickups[0]),
        destination: waypoint(destination),
        intermediates: pickups.slice(1).map(waypoint),
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_UNAWARE",
      }),
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error("Routes request failed");
    const data = await response.json() as { routes?: Array<{ distanceMeters?: unknown }> };
    const meters = data?.routes?.[0]?.distanceMeters;
    if (typeof meters !== "number" || !Number.isSafeInteger(meters) || meters < 0 || meters > 10_000_000) throw new Error("Invalid route distance");
    return meters as number;
  } catch {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "No pudimos calcular la ruta por calles. Intenta de nuevo antes de pagar.",
    });
  }
}

export function priceByRoadDistance(meters: number, ratePerKm: number) {
  // Convert the configured USD rate to integer cents before rounding the final fee.
  return Math.round(meters * Math.round(ratePerKm * 100) / 1000) / 100;
}
