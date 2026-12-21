import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { DeliveryLocation } from "@contracts/deliveryLocation";

export function DeliveryPinMap({ selected, onSelect }: { selected?: DeliveryLocation; onSelect: (point: DeliveryLocation) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onSelect);
  useEffect(() => {
    callback.current = onSelect;
  }, [onSelect]);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.CircleMarker | null>(null);
  const initial = useRef(selected);
  useEffect(() => {
    if (!container.current) return;
    const point = initial.current;
    const instance = L.map(container.current, { scrollWheelZoom: false }).setView(
      point ? [point.lat, point.lng] : [-1.65, -78.63], point ? 17 : 7);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(instance);
    instance.on("click", (event: L.LeafletMouseEvent) => {
      if (instance.getZoom() >= 15) callback.current({ lat: event.latlng.lat, lng: event.latlng.wrap().lng });
    });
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
  return (
    <div>
      <div ref={container} role="region" aria-label="Mapa de entrega" className="h-52 w-full rounded-xl isolate" />
      <p className="mt-1 text-xs text-zinc-500">Acerca el mapa y toca el punto exacto de entrega.</p>
    </div>
  );
}
