import { useEffect, useRef, useState, type FormEvent } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Link } from "react-router";
import { MapPinned, Plus } from "lucide-react";
import { toast } from "sonner";
import AdminLayout from "@/components/AdminLayout";
import { trpc } from "@/providers/trpc";
import { serviceZoneInput, type DeliveryPoint, type ServiceZone } from "@contracts/serviceZones";

type ZoneInput = Omit<ServiceZone, "id">;
const blank = (): ZoneInput => ({
  name: "", enabled: false, opensAt: "07:00", closesAt: "17:00",
  southWest: { lat: 0, lng: 0 }, northEast: { lat: 0, lng: 0 },
  weatherUntil: null, weatherReason: "",
});
const field = "w-full rounded-lg border bg-background px-3 py-2 text-base";
const isDefined = ({ southWest: a, northEast: b }: ZoneInput) => a.lat < b.lat && a.lng < b.lng;
const toEcuadorInput = (utc: string | null) =>
  utc ? new Date(Date.parse(utc) - 5 * 60 * 60_000).toISOString().slice(0, 16) : "";

function ZoneMap({ zone, onPick }: { zone: ZoneInput; onPick: (p: DeliveryPoint) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>(null);
  const layers = useRef<L.LayerGroup>(null);
  const onPickRef = useRef(onPick);
  const defined = isDefined(zone);
  const swLat = zone.southWest.lat;
  const swLng = zone.southWest.lng;
  const neLat = zone.northEast.lat;
  const neLng = zone.northEast.lng;

  useEffect(() => { onPickRef.current = onPick; }, [onPick]);
  useEffect(() => {
    if (!el.current) return;
    const instance = L.map(el.current, { scrollWheelZoom: false }).setView([-1.8, -79.2], 8);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>', maxZoom: 19,
    }).addTo(instance);
    instance.on("click", e => onPickRef.current({ lat: e.latlng.lat, lng: e.latlng.lng }));
    const observer = new ResizeObserver(() => instance.invalidateSize({ pan: false }));
    observer.observe(el.current);
    map.current = instance;
    layers.current = L.layerGroup().addTo(instance);
    return () => { observer.disconnect(); instance.remove(); map.current = null; layers.current = null; };
  }, []);
  useEffect(() => {
    layers.current?.clearLayers();
    if (!defined || !layers.current) return;
    const rectangle = L.rectangle([[swLat, swLng], [neLat, neLng]], { color: "#d97706", interactive: false });
    rectangle.addTo(layers.current);
    map.current?.fitBounds(rectangle.getBounds(), { padding: [28, 28], maxZoom: 16 });
  }, [defined, swLat, swLng, neLat, neLng]);
  return <div ref={el} className="relative z-0 h-64 overflow-hidden rounded-xl border" aria-label="Mapa para delimitar el sector" />;
}

export default function ServiceZones() {
  const query = trpc.admin.serviceZones.useQuery();
  const utils = trpc.useUtils();
  const save = trpc.admin.saveServiceZone.useMutation();
  const [draft, setDraft] = useState<ZoneInput | null>(null);
  const [id, setId] = useState<string>();
  const [first, setFirst] = useState<DeliveryPoint | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const update = (v: Partial<ZoneInput>) => setDraft(previous => previous ? { ...previous, ...v } : null);
  const pick = (p: DeliveryPoint) => {
    if (!first) { setFirst(p); return; }
    update({
      southWest: { lat: Math.min(first.lat, p.lat), lng: Math.min(first.lng, p.lng) },
      northEast: { lat: Math.max(first.lat, p.lat), lng: Math.max(first.lng, p.lng) },
    });
    setFirst(null);
  };
  const edit = (zone?: ServiceZone) => {
    setFirst(null);
    setId(zone?.id);
    setDraft(zone ? { ...zone } : blank());
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (save.isPending || !draft) return;
    if (first) { toast.error("Marca la segunda esquina."); return; }
    const result = serviceZoneInput.safeParse(draft);
    if (!result.success) { toast.error(result.error.issues[0].message); return; }
    try {
      await save.mutateAsync({ id, zone: result.data });
      await utils.admin.serviceZones.invalidate();
      toast.success("Sector guardado.");
      setDraft(null);
    } catch (e) { toast.error(e instanceof Error ? e.message : "No se pudo guardar el sector."); }
  };

  return <AdminLayout>
    <main className="mx-auto max-w-5xl space-y-5 p-4">
      <Link to="/admin/settings" className="text-sm underline">Volver a configuración</Link>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold"><MapPinned size={20} /> Sectores y clima</h1>
          <p className="text-sm text-muted-foreground">Ordena la cobertura de pedidos nuevos por dirección de entrega.</p>
        </div>
        <button type="button" onClick={() => edit()} className="flex items-center gap-1 rounded-lg border px-3 py-2 font-semibold">
          <Plus size={16} /> Nuevo sector
        </button>
      </header>

      {query.isPending && <p>Cargando sectores…</p>}
      {query.isError && <p>No se pudieron cargar los sectores. <button onClick={() => void query.refetch()} className="underline">Reintentar</button></p>}
      {query.isSuccess && !query.data.length && <p className="text-sm text-muted-foreground">No hay sectores configurados.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {(query.data ?? []).map(zone => <button key={zone.id} type="button" onClick={() => edit(zone)} className="rounded-xl border p-3 text-left">
          <strong>{zone.name}</strong>
          <span className="block text-sm text-muted-foreground">
            {zone.exclusive && "Exclusivo · "}{zone.enabled ? "Activo" : "Desactivado"} · {zone.opensAt === zone.closesAt ? "24 horas" : `${zone.opensAt}–${zone.closesAt}`}
            {zone.enabled && zone.weatherUntil && Date.parse(zone.weatherUntil) > now ? " · Cierre temporal" : ""}
          </span>
        </button>)}
      </div>

      {draft && <form onSubmit={submit} className="space-y-4 rounded-xl border p-4">
        <h2 className="font-bold">{id ? "Editar sector" : "Nuevo sector"}</h2>
        <label className="block text-sm">Nombre del sector<input required maxLength={80} className={field} value={draft.name} onChange={e => update({name: e.target.value})} /></label>
        <p className="text-sm" aria-live="polite">{first ? "Ahora toca la esquina opuesta." : isDefined(draft) ? "Área marcada. Toca dos esquinas para cambiarla." : "Acércate al sector y toca dos esquinas opuestas."}</p>
        <ZoneMap zone={draft} onPick={pick} />
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">Abre<input required type="time" className={field} value={draft.opensAt} onChange={e => update({opensAt: e.target.value})} /></label>
          <label className="text-sm">Cierra<input required type="time" className={field} value={draft.closesAt} onChange={e => update({closesAt: e.target.value})} /></label>
        </div>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={!!draft.exclusive} onChange={e=>update({exclusive:e.target.checked})} />Limitar la cobertura a este sector y los demás marcados como exclusivos. Fuera de ellos se rechazarán nuevos pedidos mientras haya algún sector exclusivo activo.</label>
        <p className="text-xs text-muted-foreground">Horario diario de Ecuador continental. Si ambas horas coinciden, atiende todo el día.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Cierre temporal hasta (opcional)<input type="datetime-local" className={field} value={toEcuadorInput(draft.weatherUntil)}
            onChange={e => update({weatherUntil: e.target.value ? new Date(e.target.value + "-05:00").toISOString() : null})} /></label>
          <label className="text-sm">Motivo del cierre<input className={field} maxLength={160} required={!!draft.weatherUntil} value={draft.weatherReason} placeholder="Ej. Lluvia fuerte" onChange={e => update({weatherReason: e.target.value})} /></label>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.enabled} onChange={e => update({enabled: e.target.checked})} /> Aplicar restricciones de este sector</label>
        <div className="flex gap-3">
          <button className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground" type="submit" disabled={save.isPending}>{save.isPending ? "Guardando…" : "Guardar sector"}</button>
          <button type="button" className="rounded-lg border px-4 py-2" onClick={() => setDraft(null)}>Cancelar</button>
        </div>
      </form>}
    </main>
  </AdminLayout>;
}
