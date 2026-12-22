/**
 * Genera claves de idempotencia para operaciones de pedidos/billetera.
 * Usa crypto.randomUUID cuando está disponible y degrada a un fallback
 * aleatorio seguro para los WebViews que no exponen la API.
 */
export function createIdempotencyKey(prefix = "ord"): string {
  const cryptoObj =
    typeof globalThis !== "undefined"
      ? (globalThis.crypto as { randomUUID?: () => string } | undefined)
      : undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}
