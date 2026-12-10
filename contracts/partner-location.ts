export type PartnerPoint = { lat: number; lng: number };
export function isPartnerPoint(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

/** Read coordinates the applicant supplies, never fetch or resolve a URL. */
export function readPartnerPoint(raw: string): PartnerPoint | null {
  const value = raw.trim();
  const pair = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/;
  const points = (a: string | undefined, b: string | undefined) => {
    if (a === undefined || b === undefined) return null;
    const lat = Number(a), lng = Number(b);
    return isPartnerPoint(lat, lng) ? { lat, lng } : null;
  };
  const literal = pair.exec(value);
  if (literal) return points(literal[1], literal[2]);
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !["www.google.com", "google.com", "maps.google.com"].includes(url.hostname)
      || url.username || url.password || (url.hostname !== "maps.google.com" && !url.pathname.startsWith("/maps"))) return null;
    const fromQuery = pair.exec(url.searchParams.get("query") ?? url.searchParams.get("q") ?? "");
    if (fromQuery) return points(fromQuery[1], fromQuery[2]);
    const pin = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(decodeURIComponent(url.pathname));
    if (pin) return points(pin[1], pin[2]);
    // @lat,lng identifies a map's camera, not necessarily approval for a specific storefront.
    const center = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),/.exec(url.pathname);
    return points(center?.[1], center?.[2]);
  } catch { return null; }
}
