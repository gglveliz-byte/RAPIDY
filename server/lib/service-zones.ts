import { TRPCError } from "@trpc/server";
import { asc, like } from "drizzle-orm";
import { appSettings } from "@db/schema";
import { serviceZoneInput, type ServiceZone } from "@contracts/serviceZones";
import { getDb } from "../queries/connection";

export const ZONE_PREFIX = "service-zone:";
export async function readServiceZones(): Promise<ServiceZone[]> {
  const rows = await getDb().select({ key: appSettings.key, value: appSettings.value })
    .from(appSettings).where(like(appSettings.key, ZONE_PREFIX + "%")).orderBy(asc(appSettings.id));
  return parseServiceZones(rows);
}

export function parseServiceZones(rows: Array<{ key: string; value: string | null }>): ServiceZone[] {
  return rows.filter(row => row.key.startsWith(ZONE_PREFIX)).map(row => {
    let value: unknown;
    try { value = JSON.parse(row.value ?? "null"); } catch { value = null; }
    const parsed = serviceZoneInput.safeParse(value);
    if (!parsed.success) {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "No se pudo leer la cobertura de entregas." });
    }
    return { id: row.key.slice(ZONE_PREFIX.length), ...parsed.data };
  });
}
