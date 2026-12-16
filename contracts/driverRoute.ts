export type Point = [lat: number, lng: number];
export interface DriverStop {
  id: string;
  title: string;
  address: string;
  point: Point | null;
}

type Coordinate = number | string | null;
export function point(lat: Coordinate, lng: Coordinate): Point | null {
  if (lat == null || lng == null || String(lat).trim() === "" || String(lng).trim() === "") return null;
  const y = Number(lat), x = Number(lng);
  return Number.isFinite(y) && Math.abs(y) <= 90 && Number.isFinite(x) && Math.abs(x) <= 180 ? [y, x] : null;
}

export function nextStop(
  order: { status: string; deliveryAddress: string; deliveryLat?: Coordinate; deliveryLng?: Coordinate; pickedUpCommerceIds: number[] | null },
  items: { id: number; commerceId: number }[],
  shops: { id: number; name: string; address: string; lat: Coordinate; lng: Coordinate }[],
): DriverStop | null {
  if (order.status === "picked_up" || order.status === "on_the_way") return customerStop(order.deliveryAddress, point(order.deliveryLat ?? null, order.deliveryLng ?? null));
  if (!["ready_for_pickup", "driver_assigned"].includes(order.status) || !items.length) return null;
  const pending = [...items].sort((a, b) => a.id - b.id)
    .find(item => !order.pickedUpCommerceIds?.includes(item.commerceId));
  if (!pending) return customerStop(order.deliveryAddress, point(order.deliveryLat ?? null, order.deliveryLng ?? null));
  const shop = shops.find(s => s.id === pending.commerceId);
  return shop ? { id: String(shop.id), title: "Recoger en " + shop.name, address: shop.address, point: point(shop.lat, shop.lng) } : null;
}

function customerStop(address: string, confirmed: Point | null): DriverStop {
  const coords = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(address);
  return { id: "customer", title: "Entregar al cliente", address, point: confirmed ?? (coords ? point(coords[1], coords[2]) : null) };
}

export interface RoadRoute {
  path: Point[];
  meters: number;
  seconds: number;
  destination: Point;
}

// Distancia local en metros al segmento más cercano, midiendo desde el GPS.
export function isOffRoute(origin: Point, path: Point[]): boolean {
  const scaleX = 111320 * Math.cos(origin[0] * Math.PI / 180);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const x = (a[1] - origin[1]) * scaleX, y = (a[0] - origin[0]) * 111320;
    const dx = (b[1] - a[1]) * scaleX, dy = (b[0] - a[0]) * 111320;
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared ? Math.max(0, Math.min(1, -(x * dx + y * dy) / lengthSquared)) : 0;
    if (Math.hypot(x + t * dx, y + t * dy) <= 100) return false;
  }
  return true;
}
