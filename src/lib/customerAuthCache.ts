import superjson, { type SuperJSONResult } from "superjson";
import { fetchTextWithTimeout } from "./fetchTimeout";

export interface CachedCustomer {
  id: number;
  firstName: string;
  lastName: string;
  phone: string;
  address: string;
  createdAt?: string;
}

interface AuthCacheEntry {
  customer: CachedCustomer | null;
  at: number;
}

const TTL_MS = 30_000;
let cached: AuthCacheEntry | null = null;
let inFlight: Promise<CachedCustomer | null> | null = null;
let inFlightController: AbortController | null = null;
let generation = 0;

/**
 * Verificación de sesión de cliente compartida.
 * Deduplica llamadas concurrentes (React StrictMode, guard + provider)
 * y evita repetir la petición en navegaciones seguidas.
 */
export async function checkCustomerAuth(force = false): Promise<CachedCustomer | null> {
  const now = Date.now();
  if (!force && cached && now - cached.at < TTL_MS) {
    return cached.customer;
  }
  if (inFlight) return inFlight;

  const serialized = superjson.serialize({});
  const revision = generation;
  const controller = new AbortController();
  const request = fetchTextWithTimeout(
    `/api/trpc/customer.checkAuth?input=${encodeURIComponent(JSON.stringify(serialized))}`,
    { method: "GET", credentials: "include", signal: controller.signal },
    10_000,
  )
    .then(({ response, text }) => {
      if (!response.ok) throw new Error(`No se pudo verificar la sesión (${response.status})`);
      return JSON.parse(text) as { result?: { data?: SuperJSONResult } };
    })
    .then((data) => {
      if (revision !== generation) return cached?.customer ?? null;
      const payload = data?.result?.data;
      const deserialized = payload
        ? superjson.deserialize<{ customer: CachedCustomer | null } | undefined>(payload)
        : undefined;
      const customer = deserialized?.customer;
      if (customer !== null && !Number.isInteger(customer?.id)) throw new Error("Respuesta de sesión inválida");
      if (customer === undefined) throw new Error("Falta el estado de sesión");
      cached = { customer, at: Date.now() };
      return customer;
    })
    .catch((error) => {
      if (revision !== generation) return cached?.customer ?? null;
      // No renovar la vigencia de la caché con respuestas fallidas.
      throw error;
    })
    .finally(() => {
      if (inFlight === request) {
        inFlight = null;
        inFlightController = null;
      }
    });

  inFlight = request;
  inFlightController = controller;
  return request;
}

function abortInFlight() {
  inFlightController?.abort();
  inFlightController = null;
  inFlight = null;
}

export function invalidateCustomerAuthCache() {
  generation++;
  cached = null;
  abortInFlight();
}

export function primeCustomerAuthCache(customer: CachedCustomer | null) {
  generation++;
  abortInFlight();
  cached = { customer, at: Date.now() };
}