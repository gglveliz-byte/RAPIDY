/**
 * ==============================================================================
 * ENRUTADOR PRINCIPAL DEL PANEL ADMINISTRATIVO (ADMIN BARREL ROUTER)
 * ==============================================================================
 * Arquitectura modular hexagonal para el panel de administración.
 * Integra los submódulos de dominio (< 300 líneas por módulo) garantizando
 * concurrencia limpia, cero colisiones de agentes y compatibilidad tRPC total:
 * - dashboard-router: Métricas en tiempo real, KPIs y analítica contable
 * - commerces-router: Gestión y auditoría de comercios y credenciales mercantiles
 * - drivers-router: Alta, supervisión, liquidación y control seguro de choferes
 * - orders-router: Desglose contable multi-tienda, actualización y asignación
 * - products-router: Supervisión global y moderación del catálogo
 * - settings-router: Parámetros del sistema y generador de reportes
 * ==============================================================================
 */

import { eq } from "drizzle-orm";
import * as cookie from "cookie";
import { createRouter, publicQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { users } from "@db/schema";
import { verifyAdminRefreshTokenPayload, setAdminCookie } from "./admin-auth";

import { adminDashboardProcedures } from "./admin/dashboard-router";
import { adminCommercesProcedures } from "./admin/commerces-router";
import { adminDriversProcedures } from "./admin/drivers-router";
import { adminOrdersProcedures } from "./admin/orders-router";
import { adminProductsProcedures } from "./admin/products-router";
import { adminSettingsProcedures } from "./admin/settings-router";
import { adminZonesProcedures } from "./admin/zones-router";
import { adminWebPushProcedures } from "./admin/web-push-router";

import { adminWaTemplatesRouter } from "./admin/wa-templates-router";

export const adminRouter = createRouter({
  waTemplates: adminWaTemplatesRouter,
  // Renovación transparente de sesión para administradores
  refresh: publicQuery.mutation(async ({ ctx }) => {
    const cookies = cookie.parse(ctx.req?.headers?.get?.("cookie") || "");
    const refreshToken = cookies["quickgo_admin_refresh"];
    if (!refreshToken) return { success: false, admin: null };

    const payload = await verifyAdminRefreshTokenPayload(refreshToken);
    if (!payload) return { success: false, admin: null };

    const db = getDb();
    const result = await db.select().from(users).where(eq(users.id, payload.userId));
    const admin = result[0];
    if (!admin || admin.role !== "admin") {
      return { success: false, admin: null };
    }
    if ((admin.sessionVersion ?? 0) !== payload.sessionVersion) {
      return { success: false, admin: null };
    }

    const session = await setAdminCookie(
      ctx.resHeaders,
      ctx.req.headers,
      admin.id,
      payload.sessionVersion,
    );
    if (!session) return { success: false, admin: null };
    return {
      success: true,
      admin: { id: admin.id, name: admin.name, email: admin.email, role: admin.role },
    };
  }),

  // Fusión de submódulos de dominio administrativo
  ...adminDashboardProcedures,
  ...adminCommercesProcedures,
  ...adminDriversProcedures,
  ...adminOrdersProcedures,
  ...adminProductsProcedures,
  ...adminSettingsProcedures,
  ...adminZonesProcedures,
  ...adminWebPushProcedures,
});
