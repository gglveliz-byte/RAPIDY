import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { appSettings } from "@db/schema";
import { serviceZoneInput } from "@contracts/serviceZones";
import { adminQuery } from "../middleware";
import { getDb } from "../queries/connection";
import { readServiceZones, ZONE_PREFIX } from "../lib/service-zones";

export const adminZonesProcedures = {
  serviceZones: adminQuery.query(readServiceZones),
  saveServiceZone: adminQuery.input(z.object({ id: z.string().uuid().optional(), zone: serviceZoneInput }))
    .mutation(async ({ input, ctx }) => {
      const db = getDb();
      const id = input.id ?? randomUUID();
      const key = ZONE_PREFIX + id;
      const patch = {
        value: JSON.stringify(input.zone), updatedBy: ctx.admin!.id, updatedAt: new Date(),
      };
      if (input.id) {
        const [row] = await db.update(appSettings).set(patch).where(eq(appSettings.key, key)).returning({ id: appSettings.id });
        if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "El sector ya no existe." });
      } else {
        await db.insert(appSettings).values({ key, ...patch });
      }
      return { id };
    }),
  removeServiceZone: adminQuery.input(z.object({ id: z.string().uuid() })).mutation(async ({ input }) => {
    await getDb().delete(appSettings).where(eq(appSettings.key, ZONE_PREFIX + input.id));
    return { success: true };
  }),
};
