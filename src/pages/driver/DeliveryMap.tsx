import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Navigation, Store, MapPin } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { DEFAULT_MAP_CENTER } from "@/lib/geocoding";
import { isOffRoute, type DriverStop, type Point, type RoadRoute } from "@contracts/driverRoute";

interface Props {
  orderId: number;
  stop: DriverStop | null;
  gps: Point | null;
  gpsError: string | null;
  places: { title: string; point: Point }[];
}

export function DeliveryMap({ orderId, stop, gps, gpsError, places }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const driver = useRef<L.CircleMarker | null>(null);
  const [route, setRoute] = useState<RoadRoute | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const lastAttempt = useRef(0);
  const offRouteCount = useRef(0);
  const lastFix = useRef<Point | null>(null);
  const requestVersion = useRef(0);
  const mountedRef = useRef(false);
  const client = trpc.useUtils().client;
  const [retry, setRetry] = useState(0);
  const lastFitKeyRef = useRef("");
  const stopId = stop?.id;
  const destination = route?.destination ?? stop?.point;

  useEffect(() => {
    if (!container.current) return;
    const instance = L.map(container.current, { zoomControl: false }).setView([DEFAULT_MAP_CENTER.lat, DEFAULT_MAP_CENTER.lng], 13);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(instance);
    map.current = instance;
    mountedRef.current = true;
    const observer = new ResizeObserver(() => instance.invalidateSize());
    observer.observe(container.current);
    return () => {
      mountedRef.current = false;
      observer.disconnect();
      lastAttempt.current = 0;
      lastFix.current = null;
      lastFitKeyRef.current = "";
      instance.remove();
      map.current = null;
      driver.current = null;
    };
  }, []);

  useEffect(() => {
    if (!gps) {
      requestVersion.current++;
      lastAttempt.current = 0;
      lastFix.current = null;
      offRouteCount.current = 0;
      setRoute(null);
      setFailed(false);
      setLoading(false);
      return;
    }
    if (!stopId || loading || failed || gps === lastFix.current) return;
    lastFix.current = gps;
    if (route) {
      offRouteCount.current = isOffRoute(gps, route.path) ? offRouteCount.current + 1 : 0;
      if (offRouteCount.current < 2 || Date.now() - lastAttempt.current < 30000) return;
    }
    lastAttempt.current = Date.now();
    offRouteCount.current = 0;
    const version = ++requestVersion.current;
    setLoading(true);
    client.driver.roadRoute.mutate({ orderId, stopId, origin: gps }).then(result => {
      if (!mountedRef.current || requestVersion.current !== version) return;
      setRoute(result);
      setFailed(!result);
    }).catch(() => {
      if (mountedRef.current && requestVersion.current === version) { setRoute(null); setFailed(true); }
    }).finally(() => {
      if (mountedRef.current && requestVersion.current === version) setLoading(false);
    });
  }, [client, gps, orderId, stopId, route, loading, failed, retry]);

  useEffect(() => {
    if (!map.current) return;
    if (!gps) { driver.current?.remove(); driver.current = null; return; }
    if (driver.current) driver.current.setLatLng(gps);
    else {
      driver.current = L.circleMarker(gps, { radius: 8, color: "white", weight: 3, fillColor: "#1461cf", fillOpacity: 1 })
        .bindTooltip("Tu ubicación").addTo(map.current);
      const bounds = L.latLngBounds([gps]);
      if (destination) bounds.extend(destination);
      map.current.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
    }
  }, [gps, destination]);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const layer = L.layerGroup().addTo(instance);
    const bounds = L.latLngBounds([]);
    const markers = stop ? (destination ? [{ title: stop.title, point: destination }] : []) : places;
    for (const marker of markers) {
      const label = document.createElement("span");
      label.textContent = marker.title;
      L.circleMarker(marker.point, { radius: 10, color: "#fff", weight: 3, fillColor: "#a73c0b", fillOpacity: 1 })
        .bindTooltip(label).addTo(layer);
      bounds.extend(marker.point);
    }
    if (route) {
      L.polyline(route.path, { color: "#fff", weight: 9, interactive: false }).addTo(layer);
      L.polyline(route.path, { color: "#184fb6", weight: 5, opacity: 1, interactive: false }).addTo(layer);
      bounds.extend(L.latLngBounds(route.path));
    }
    if (driver.current) bounds.extend(driver.current.getLatLng());
    const fitKey = JSON.stringify({
      markers: markers.map((marker) => [marker.title, marker.point]),
      destination,
      route: route?.path,
    });
    // No recentrar el mapa en cada refetch de la orden; solo cuando cambia el
    // destino, los comercios o la ruta calculada.
    if (bounds.isValid() && lastFitKeyRef.current !== fitKey) {
      instance.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
      lastFitKeyRef.current = fitKey;
    }
    return () => { layer.remove(); };
  }, [destination, places, route, stop]);

  const navTarget = destination?.join(",") || stop?.address;
  const Icon = stopId === "customer" ? MapPin : Store;
  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#15151A]">
      <div ref={container} aria-label="Mapa de la entrega" className={"relative z-0 bg-zinc-200 " + (stop ? "h-[clamp(14rem,39dvh,24rem)]" : "h-40")} />
      {stop && <div className="space-y-3 p-4">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-brand/15 p-2.5 text-brand-strong dark:text-brand"><Icon size={20} /></span>
          <div className="min-w-0">
            <h2 className="text-base font-bold leading-tight">{stop.title}</h2>
            <p className="mt-1 break-words text-sm text-zinc-600 dark:text-zinc-300">{stop.address}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="status" className="min-w-0 flex-1 text-xs font-medium text-zinc-600 dark:text-zinc-300">
            {gpsError || (!gps ? "Buscando tu ubicación…" : loading ? "Calculando ruta…" : route ?
              <><strong className="text-base text-zinc-950 dark:text-white">{Math.max(1, Math.round(route.seconds / 60))} min</strong>
                {" aprox. · " + (route.meters / 1000).toLocaleString("es", { maximumFractionDigits: 1 }) + " km"}</> :
              "Ruta no disponible.")}
            {failed && gps && <button type="button" className="ml-2 underline" onClick={() => {
              lastFix.current = null; setFailed(false); setRetry(n => n + 1);
            }}>Reintentar</button>}
          </div>
          {navTarget && <a className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-zinc-900 px-4 text-sm font-bold text-white dark:bg-white dark:text-zinc-950"
            href={"https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=" + encodeURIComponent(navTarget)}
            target="_blank" rel="noopener noreferrer"><Navigation size={16} /> Navegar</a>}
        </div>
        {route && <a href="https://www.geoapify.com/" className="text-[10px] text-zinc-500 underline dark:text-zinc-400">Ruta de Geoapify</a>}
      </div>}
    </section>
  );
}
