import { reportNonFatal } from "@/lib/errors";
import { useEffect, useCallback } from "react"

export type AppRole = "customer" | "admin" | "merchant" | "driver"

const SESSION_KEY = "qs_session"

/**
 * Cada rol guarda su propia caché de UI en una clave distinta.
 * La fuente de verdad sigue siendo la cookie HttpOnly; estas claves solo
 * permiten hidratar la UI y reaccionar a logout entre pestañas.
 */
export const ROLE_STORAGE_KEYS: Record<AppRole, string> = {
  customer: "customer_session",
  merchant: "merchant_user",
  driver: "driver_user",
  admin: "admin_user",
}

export interface SessionInfo {
  role: AppRole
  ts: number
  userId?: number
}

export function safeParse<T>(raw: string | null): T | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

export function getSession(): SessionInfo | null {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(SESSION_KEY)
  } catch {
    return null
  }
  const parsed = safeParse<SessionInfo>(raw)
  if (!parsed || !parsed.role) return null
  return parsed
}

export function setSession(role: AppRole, userId?: number) {
  try {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ role, ts: Date.now(), userId } satisfies SessionInfo),
    )
  } catch (error) {
    reportNonFatal("session sync storage", error);
  }
}

/**
 * Limpia el marcador global solo si pertenece al rol indicado.
 * Sin rol, limpia el marcador completo (solo para logoutAll explícito).
 */
export function clearSession(role?: AppRole) {
  try {
    if (!role) {
      localStorage.removeItem(SESSION_KEY)
      return
    }
    const current = getSession()
    if (!current || current.role === role) {
      localStorage.removeItem(SESSION_KEY)
    }
  } catch (error) {
    reportNonFatal("session sync storage", error);
  }
}

export function getRoleUser<T = Record<string, unknown>>(role: AppRole): T | null {
  try {
    return safeParse<T>(localStorage.getItem(ROLE_STORAGE_KEYS[role]))
  } catch {
    return null
  }
}

export function setRoleUser(role: AppRole, user: unknown) {
  try {
    localStorage.setItem(ROLE_STORAGE_KEYS[role], JSON.stringify(user))
  } catch (error) {
    reportNonFatal("session sync storage", error);
  }
}

export function clearRoleUser(role: AppRole) {
  try {
    localStorage.removeItem(ROLE_STORAGE_KEYS[role])
  } catch (error) {
    reportNonFatal("session sync storage", error);
  }
}

export function dispatchLogout(role: AppRole) {
  window.dispatchEvent(new CustomEvent("rapidy:logout", { detail: { role } }))
}

export function roleForPath(path: string): AppRole | null {
  if (
    path === "/commerce" ||
    path.startsWith("/commerce/orders") ||
    path.startsWith("/commerce/products") ||
    path.startsWith("/commerce/stats") ||
    path.startsWith("/commerce/profile")
  ) {
    return "merchant"
  }
  // La vitrina /commerce/:id es una ruta de cliente, no del panel.
  if (/^\/commerce\/\d+$/.test(path)) return "customer"
  // Cualquier otra ruta /commerce/* es una URL legacy inválida: no debe
  // hacerse pasar por cliente ni cerrar la sesión del negocio.
  if (path === "/commerce" || path.startsWith("/commerce/")) return null
  if (path === "/admin" || path.startsWith("/admin/")) return "admin"
  if (path === "/driver" || path.startsWith("/driver/")) return "driver"
  if (
    path === "/login" ||
    path === "/customer-login" ||
    path === "/register" ||
    path === "/socios" ||
    path === "/" ||
    path === "/legal" ||
    path.startsWith("/legal/") ||
    path === "/terminos" ||
    path === "/terminos-y-condiciones" ||
    path === "/privacidad" ||
    path === "/politica-de-privacidad" ||
    path === "/reembolsos" ||
    path === "/politica-de-reembolso" ||
    path === "/arrepentimiento" ||
    path === "/boton-de-arrepentimiento" ||
    path === "/defensa-del-consumidor" ||
    path === "/eliminar-cuenta" ||
    path === "/descargar" ||
    path === "/descargar-socios"
  ) {
    return null
  }
  return "customer"
}

/**
 * Sincroniza una pestaña con los cambios de su propio rol.
 * No reacciona a cambios de otros roles, para que un login/logout de cliente
 * no expulse a un merchant (y viceversa).
 */
export function useSessionSync(
  role: AppRole,
  onChange: (session: SessionInfo | null) => void,
) {
  const handleStorage = useCallback(
    (event: StorageEvent) => {
      if (event.key === null) {
        onChange(null)
        return
      }
      if (event.key !== ROLE_STORAGE_KEYS[role]) return
      onChange(event.newValue ? { role, ts: Date.now() } : null)
    },
    [role, onChange],
  )

  const handleLogout = useCallback(
    (event: Event) => {
      const detail = (event as CustomEvent<{ role?: AppRole }>).detail
      if (detail?.role && detail.role !== role) return
      onChange(null)
    },
    [role, onChange],
  )

  useEffect(() => {
    window.addEventListener("storage", handleStorage)
    window.addEventListener("rapidy:logout", handleLogout)
    return () => {
      window.removeEventListener("storage", handleStorage)
      window.removeEventListener("rapidy:logout", handleLogout)
    }
  }, [handleStorage, handleLogout])
}