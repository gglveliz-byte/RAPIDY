/**
 * @archivo src/hooks/useCustomerSession.tsx
 * @modulo 01-identity-and-auth (Proveedor de Sesión Reactiva de Clientes)
 * @proposito
 *   Gestionar el estado de autenticación y perfil del cliente en el frontend.
 *   Persiste la sesión en localStorage para inicialización inmediata en 0ms
 *   (sin pantallas en blanco ni esperas innecesarias) y sincroniza con el backend
 *   mediante cookies HttpOnly y validación en segundo plano.
 *
 * @resumen_contenido
 *   - `CustomerSessionProvider`: Contexto global de cliente con hidratación instantánea.
 *   - Métodos: `login`, `logout`, `refreshToken`.
 *   - `useCustomerSession`: Hook para consumir la sesión activa.
 *
 * @dependencias_internas
 *   - `checkCustomerAuth`, `invalidateCustomerAuthCache`, `primeCustomerAuthCache`
 *
 * @dependencias_externas
 *   - `react` (`useState`, `useEffect`, `useCallback`, `useRef`, `createContext`, `useContext`)
 *   - `superjson`
 */

import { useState, useEffect, useCallback, useRef, createContext, useContext, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import superjson, { type SuperJSONResult } from "superjson";
import {
  checkCustomerAuth,
  invalidateCustomerAuthCache,
  primeCustomerAuthCache,
} from "@/lib/customerAuthCache";
import { fetchTextWithTimeout, fetchWithTimeout } from "@/lib/fetchTimeout";
import { reportNonFatal } from "@/lib/errors";

export interface CustomerSession {
  id: number;
  firstName: string;
  lastName: string;
  phone: string;
  address: string;
}

const CUSTOMER_STORAGE_KEY = "customer_session";

function isCustomerSession(value: unknown): value is CustomerSession {
  if (!value || typeof value !== "object") return false;
  const customer = value as Record<string, unknown>;
  return (
    typeof customer.id === "number" &&
    Number.isSafeInteger(customer.id) &&
    customer.id > 0 &&
    typeof customer.firstName === "string" &&
    typeof customer.lastName === "string" &&
    typeof customer.phone === "string" &&
    typeof customer.address === "string"
  );
}

function readStoredCustomer(): CustomerSession | null {
  try {
    const raw = localStorage.getItem(CUSTOMER_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (isCustomerSession(parsed)) return parsed;
    localStorage.removeItem(CUSTOMER_STORAGE_KEY);
  } catch {
    try {
      localStorage.removeItem(CUSTOMER_STORAGE_KEY);
    } catch (error) { reportNonFatal("customer localStorage", error); }
  }
  return null;
}

function persistStoredCustomer(customer: CustomerSession | null) {
  try {
    if (customer) localStorage.setItem(CUSTOMER_STORAGE_KEY, JSON.stringify(customer));
    else localStorage.removeItem(CUSTOMER_STORAGE_KEY);
  } catch (error) { reportNonFatal("customer localStorage", error); }
}

const CHAT_DRAFT_PREFIX = "rapidy:chat-draft:";

function clearChatDrafts() {
  try {
    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key?.startsWith(CHAT_DRAFT_PREFIX)) keys.push(key);
    }
    keys.forEach((key) => localStorage.removeItem(key));
  } catch (error) { reportNonFatal("customer chat drafts cleanup", error); }
}

const CustomerSessionContext = createContext<{
  customer: CustomerSession | null;
  login: (customer: CustomerSession) => void;
  logout: () => void;
  isAuthenticated: boolean;
  refreshToken: () => Promise<boolean>;
} | null>(null);

export function CustomerSessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  // Hidratación instantánea desde localStorage para carga en 0ms
  const [customer, setCustomer] = useState<CustomerSession | null>(readStoredCustomer);
  const customerRef = useRef<CustomerSession | null>(customer);
  const refreshAbortRef = useRef<AbortController | null>(null);

  const clearLocalSession = useCallback(() => {
    customerRef.current = null;
    // Desmonta/deshabilita observadores antes de vaciar la caché de queries:
    // si se limpia con el observer aún activo, react-query puede refetch-ear
    // datos privados con la cookie ya revocada y registrar un 401.
    flushSync(() => setCustomer(null));
    invalidateCustomerAuthCache();
    persistStoredCustomer(null);
    clearChatDrafts();
    // Solo el rol cliente reacciona a este evento. Un logout de cliente no
    // debe cerrar la sesión del negocio ni vaciar su caché de React Query.
    window.dispatchEvent(new CustomEvent("rapidy:logout", { detail: { role: "customer" } }));
    void queryClient.cancelQueries();
    queryClient.clear();
  }, [queryClient]);

  // Sincroniza logout/401 de otros componentes y cambios entre pestañas.
  useEffect(() => {
    const onLogout = (event: Event) => {
      const detail = (event as CustomEvent<{ role?: string }>).detail;
      if (detail?.role && detail.role !== "customer") return;
      customerRef.current = null;
      setCustomer(null);
      invalidateCustomerAuthCache();
      persistStoredCustomer(null);
      clearChatDrafts();
      queryClient.clear();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== CUSTOMER_STORAGE_KEY) return;
      if (event.key === null || !event.newValue) {
        customerRef.current = null;
        setCustomer(null);
        invalidateCustomerAuthCache();
        clearChatDrafts();
        queryClient.clear();
        return;
      }
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(event.newValue);
      } catch {
        parsed = null;
      }
      if (isCustomerSession(parsed)) {
        customerRef.current = parsed;
        primeCustomerAuthCache(parsed);
        setCustomer(parsed);
        queryClient.clear();
      } else {
        customerRef.current = null;
        setCustomer(null);
        invalidateCustomerAuthCache();
        clearChatDrafts();
        queryClient.clear();
      }
    };
    window.addEventListener("rapidy:logout", onLogout);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("rapidy:logout", onLogout);
      window.removeEventListener("storage", onStorage);
    };
  }, [queryClient]);

  useEffect(() => () => {
    refreshAbortRef.current?.abort();
    refreshAbortRef.current = null;
  }, []);

  // Verificación en segundo plano sin bloquear la UI (deduplicada y cacheada).
  useEffect(() => {
    let cancelled = false;
    checkCustomerAuth()
      .then((checked) => {
        if (cancelled) return;
        if (checked && isCustomerSession(checked)) {
          customerRef.current = checked;
          setCustomer(checked);
          persistStoredCustomer(checked);
        } else {
          // La cookie es la fuente de verdad: si el backend confirma que no
          // hay sesión, se limpia cualquier caché local obsoleta.
          customerRef.current = null;
          setCustomer(null);
          persistStoredCustomer(null);
          clearChatDrafts();
        }
      })
      .catch(() => { /* fallo de red: no borrar sesión ni carrito */ });
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback((customerData: CustomerSession) => {
    customerRef.current = customerData;
    primeCustomerAuthCache(customerData);
    setCustomer(customerData);
    persistStoredCustomer(customerData);
  }, []);

  const logout = useCallback(async () => {
    // Limpieza local inmediata: no dejar PII ni carrito visibles durante el request.
    clearLocalSession();
    try {
      await fetchWithTimeout("/api/trpc/customer.logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(superjson.serialize({})),
        credentials: "include",
      }, 10_000);
    } catch (error) { reportNonFatal("customer localStorage", error); }
  }, [clearLocalSession]);

  const refreshToken = useCallback(async () => {
    refreshAbortRef.current?.abort();
    const controller = new AbortController();
    refreshAbortRef.current = controller;
    try {
      const { response: res, text } = await fetchTextWithTimeout("/api/trpc/customer.refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(superjson.serialize({})),
        credentials: "include",
        signal: controller.signal,
      }, 15_000);
      if (!res.ok) return false;
      const data: unknown = JSON.parse(text);
      const result = data && typeof data === "object"
        ? (data as { result?: { data?: SuperJSONResult } }).result
        : undefined;
      const deserialized = superjson.deserialize<{ customer?: unknown } | undefined>(
        result?.data as SuperJSONResult,
      );
      if (isCustomerSession(deserialized?.customer)) {
        customerRef.current = deserialized.customer;
        primeCustomerAuthCache(deserialized.customer);
        setCustomer(deserialized.customer);
        persistStoredCustomer(deserialized.customer);
        return true;
      }
      if (deserialized && "customer" in deserialized) {
        clearLocalSession();
      }
    } catch (error) { reportNonFatal("customer session refresh network", error); }
    finally {
      if (refreshAbortRef.current === controller) refreshAbortRef.current = null;
    }
    return false;
  }, [clearLocalSession]);

  // Refresh automático cada 10 minutos (antes de que expire el access token de 15 min)
  useEffect(() => {
    if (!customer) return;
    const interval = setInterval(() => {
      void refreshToken().catch((error) => reportNonFatal("customer session refresh", error));
    }, 10 * 60 * 1000);

    return () => clearInterval(interval);
  }, [customer, refreshToken]);

  return (
    <CustomerSessionContext.Provider value={{ customer, login, logout, isAuthenticated: !!customer, refreshToken }}>
      {children}
    </CustomerSessionContext.Provider>
  );
}

export function useCustomerSession() {
  const ctx = useContext(CustomerSessionContext);
  if (!ctx) throw new Error("useCustomerSession must be used within CustomerSessionProvider");
  return ctx;
}
