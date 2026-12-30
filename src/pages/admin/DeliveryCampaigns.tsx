import { useEffect, useState } from "react";
import AdminLayout from "@/components/AdminLayout";
import { trpc } from "@/providers/trpc";

const card = "space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-zinc-900";
const field = "mt-1 block w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2.5 dark:border-white/20";
const button = "rounded-xl bg-brand px-4 py-2.5 font-semibold text-zinc-950 disabled:opacity-50";
const timeFormat = new Intl.DateTimeFormat("es-EC", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Guayaquil" });
const moneyFormat = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" });
const toIso = (input: string) => new Date(input + ":00-05:00").toISOString();

export default function DeliveryCampaigns() {
  const [form, setForm] = useState({ name: "", amount: "", starts: "", ends: "", zoneId: "" });
  const [stopping, setStopping] = useState<number>();
  const [now, setNow] = useState(() => Date.now());
  const list = trpc.campaign.list.useQuery();
  const zones = trpc.admin.serviceZones.useQuery();
  const create = trpc.campaign.create.useMutation({
    onSuccess: () => { setForm({ name: "", amount: "", starts: "", ends: "", zoneId: "" }); void list.refetch(); },
  });
  const stop = trpc.campaign.stop.useMutation({ onSuccess: () => { setStopping(undefined); void list.refetch(); } });
  const campaigns = list.data?.campaigns ?? [];
  const enabled = list.data?.walletEnabled === true;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  return <AdminLayout><section className="mx-auto w-full max-w-3xl space-y-4 p-4">
    <header><h1 className="text-2xl font-bold">Incentivos y clima</h1>
      <p className="text-sm text-zinc-600 dark:text-zinc-300">Bonos por entrega completada. Si coinciden campañas, se aplica solo la de mayor valor.</p>
    </header>
    {list.isError && <p role="alert">No se pudieron cargar las campañas. <button onClick={() => void list.refetch()} className="underline">Reintentar</button></p>}
    {list.isSuccess && !enabled && <p className={card} role="status">La billetera está desactivada. No se acreditan bonos mientras esté desactivada.</p>}
    {zones.isError && <p role="alert">No se pudieron cargar los sectores. <button onClick={() => void zones.refetch()} className="underline">Reintentar sectores</button></p>}
    <form className={card} onSubmit={(event) => {
      event.preventDefault();
      if (!enabled || create.isPending || !/^\d+(\.\d{1,2})?$/.test(form.amount)) return;
      let startsAt: string, endsAt: string;
      try { startsAt = toIso(form.starts); endsAt = toIso(form.ends); } catch { return; }
      create.mutate({
        name: form.name, amountCents: Math.round(Number(form.amount) * 100), startsAt, endsAt,
        zoneId: form.zoneId || undefined,
      });
    }}>
      <h2 className="font-semibold">Programar un incentivo</h2>
      <p className="text-sm">Elige un motivo, ajusta el bono y confirma el horario y el sector. La activación por clima es manual.</p>
      <div className="flex flex-wrap gap-2">{["Lluvia","Tormenta","Calor intenso"].map(reason=>
        <button key={reason} type="button" className={button} onClick={()=>{
          const local=(ms:number)=>new Date(ms-5*3600000).toISOString().slice(0,16);
          const now=Date.now();
          setForm({...form,name:"Clima · "+reason,starts:local(now),ends:local(now+7200000)});
        }}>{reason} · 2 h</button>)}</div>
      <label className="block">Nombre<input value={form.name} required minLength={2} maxLength={80} className={field} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">Bono por entrega (USD)<input value={form.amount} type="number" inputMode="decimal" required min="0.01" max="1000" step="0.01" className={field} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label>
        <label className="block">Sector del destino<select value={form.zoneId} className={field} onChange={(e) => setForm({ ...form, zoneId: e.target.value })}>
          <option value="">Todos los sectores</option>
          {zones.data?.map((zone) => <option value={zone.id} key={zone.id}>{zone.name}</option>)}
        </select></label>
        <label className="block min-w-0">Inicio (hora Ecuador)<input type="datetime-local" value={form.starts} required className={field} onChange={(e) => setForm({ ...form, starts: e.target.value })} /></label>
        <label className="block min-w-0">Fin (hora Ecuador)<input type="datetime-local" value={form.ends} required className={field} onChange={(e) => setForm({ ...form, ends: e.target.value })} /></label>
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-300">Solo aplica a entregas completadas a partir de la creación. La zona seleccionada conserva los límites que tenía al programar la campaña.</p>
      <button type="submit" className={button} disabled={!enabled || create.isPending}>Programar campaña</button>
      {create.error && <p role="alert">{create.error.message}</p>}
      {create.isSuccess && <p role="status">Campaña #{create.data.id} guardada.</p>}
    </form>
    {list.isPending && <p role="status">Cargando campañas…</p>}
    {list.isSuccess && !campaigns.length && <p>No hay campañas programadas.</p>}
    {campaigns.map((campaign) => {
      const ended = new Date(campaign.endsAt).getTime() <= now;
      const active = !campaign.stoppedAt && !ended && new Date(campaign.startsAt).getTime() <= now;
      return <article key={campaign.id} className={card + " break-words"}>
        <h2 className="font-semibold">{campaign.name} · {moneyFormat.format(campaign.amountCents / 100)} por entrega</h2>
        <p>{campaign.stoppedAt ? "Detenida" : ended ? "Finalizada" : active ? (enabled ? "Activa" : "Sin billetera activa") : "Programada"} · {campaign.zone?.name ?? "Todos los sectores"}</p>
        <p className="text-sm">{timeFormat.format(new Date(campaign.startsAt))} a {timeFormat.format(new Date(campaign.endsAt))}</p>
        {!campaign.stoppedAt && !ended && (stopping === campaign.id ? <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={button} disabled={stop.isPending} onClick={() => stop.mutate({ id: campaign.id })}>Confirmar detener</button>
          <button type="button" className="underline" onClick={() => { stop.reset(); setStopping(undefined); }}>Volver</button>
          {stop.error && <p role="alert">{stop.error.message}</p>}
        </div> : <button type="button" className="underline" onClick={() => { stop.reset(); setStopping(campaign.id); }}>Detener campaña</button>)}
      </article>;
    })}
  </section></AdminLayout>;
}
