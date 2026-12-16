import superjson from "superjson";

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
  const request = fetch(
    `/api/trpc/customer.checkAuth?input=${encodeURIComponent(JSON.stringify(serialized))}`,
    { method: "GET", credentials: "include" },
  )
    .then((response) => {
      if (!response.ok) throw new Error(`No se pudo verificar la sesión (${response.status})`);
      return response.json();
    })
    .then((data) => {
      if (revision !== generation) return cached?.customer ?? null;
      const deserialized = superjson.deserialize<{ customer: CachedCustomer | null } | undefined>(
        data?.result?.data,
      );
      const customer = deserialized?.customer ?? null;
      cached = { customer, at: Date.now() };
      return customer;
    })
    .catch((error) => {
      if (revision !== generation) return cached?.customer ?? null;
      // No renovar la vigencia de la caché con respuestas fallidas.
      throw error;
    })
    .finally(() => {
      if (inFlight === request) inFlight = null;
    });

  inFlight = request;
  return request;
}

export function invalidateCustomerAuthCache() {
  generation++;
  cached = null;
  inFlight = null;
}

export function primeCustomerAuthCache(customer: CachedCustomer | null) {
  generation++;
  inFlight = null;
  cached = { customer, at: Date.now() };
}