import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { DeliveryLocation } from "@contracts/deliveryLocation";

const MIN_PIN_ZOOM = 15;

export function DeliveryPinMap({ selected, initialCenter, onSelect }: {
  selected?: DeliveryLocation;
  initialCenter?: DeliveryLocation;
  onSelect: (point: DeliveryLocation) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onSelect);
  useEffect(() => {
    callback.current = onSelect;
  }, [onSelect]);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.CircleMarker | null>(null);
  const initial = useRef(selected ?? initialCenter);
  const [precise, setPrecise] = useState(Boolean(initial.current));
  useEffect(() => {
    if (!container.current) return;
    const point = initial.current;
    const instance = L.map(container.current, { scrollWheelZoom: false }).setView(
      point ? [point.lat, point.lng] : [-1.65, -78.63], point ? 16 : 7);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(instance);
    instance.on("click", (event: L.LeafletMouseEvent) => {
      if (instance.getZoom() < MIN_PIN_ZOOM) {
        instance.setView(event.latlng, Math.min(MIN_PIN_ZOOM, instance.getZoom() + 3));
        return;
      }
      callback.current({ lat: event.latlng.lat, lng: event.latlng.wrap().lng });
    });
    instance.on("zoomend", () => setPrecise(instance.getZoom() >= MIN_PIN_ZOOM));
    map.current = instance;
    return () => { instance.remove(); map.current = null; marker.current = null; };
  }, []);
  useEffect(() => {
    if (!map.current || !selected) return;
    const coord: L.LatLngTuple = [selected.lat, selected.lng];
    if (marker.current) marker.current.setLatLng(coord);
    else marker.current = L.circleMarker(coord, { radius: 8, color: "#fff", fillColor: "#f97316", fillOpacity: 1 }).addTo(map.current);
    map.current.setView(coord, Math.max(17, map.current.getZoom()));
  }, [selected]);

  const selectCenter = () => {
    const instance = map.current;
    if (!instance) return;
    if (instance.getZoom() < MIN_PIN_ZOOM) {
      instance.zoomIn(Math.min(3, MIN_PIN_ZOOM - instance.getZoom()));
      return;
    }
    const center = instance.getCenter().wrap();
    onSelect({ lat: center.lat, lng: center.lng });
  };
  return (
    <div>
      <div className="relative isolate">
        <div ref={container} role="region" aria-label="Mapa de entrega" className="h-52 w-full rounded-xl isolate" />
        <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 z-[500] -translate-x-1/2 -translate-y-1/2 text-xl font-black text-orange-700 [text-shadow:0_0_3px_white]">+</span>
      </div>
      <p className="mt-1 text-xs text-zinc-500">
        {precise ? "Toca tu dirección o mueve el mapa y marca el centro (+) para calcular el envío." : "Acerca el mapa a tu calle para marcar el punto exacto de entrega."}
      </p>
      <button type="button" onClick={selectCenter} className="mt-2 min-h-10 w-full rounded-xl border border-brand px-3 text-sm font-bold text-brand">
        {precise ? "Marcar el centro del mapa" : "Acercar el mapa"}
      </button>
    </div>
  );
}
